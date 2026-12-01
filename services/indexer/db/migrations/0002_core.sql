-- Core tables: namespace (identity of one deployment/session), blocks, raw logs, tx metadata,
-- and the worker state with the checkpoint. Facts are append-only; a reorg flips blocks.canonical.

CREATE TABLE namespaces (
  id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chain_id              BIGINT  NOT NULL CHECK (chain_id > 0),
  deployment_block      BIGINT  NOT NULL CHECK (deployment_block >= 0),
  deployment_block_hash hash32  NOT NULL,
  manifest_digest       hash32  NOT NULL,
  status                TEXT    NOT NULL DEFAULT 'staging' CHECK (status IN ('active', 'staging', 'retired')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chain_id, deployment_block_hash, manifest_digest)
);
-- one serving namespace per chain id: an Anvil reset must open a NEW namespace, never reuse the cursor
CREATE UNIQUE INDEX namespaces_one_active_per_chain ON namespaces (chain_id) WHERE status = 'active';

CREATE TABLE blocks (
  ns          BIGINT  NOT NULL REFERENCES namespaces (id),
  hash        hash32  NOT NULL,
  height      BIGINT  NOT NULL CHECK (height >= 0),
  parent_hash hash32  NOT NULL,
  block_time  BIGINT  NOT NULL CHECK (block_time >= 0),
  canonical   BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (ns, hash),
  UNIQUE (ns, hash, height)
);
-- at most one canonical block per height; orphans (canonical = FALSE) may share a height
CREATE UNIQUE INDEX blocks_one_canonical_per_height ON blocks (ns, height) WHERE canonical;

CREATE TABLE raw_logs (
  ns           BIGINT  NOT NULL,
  block_hash   hash32  NOT NULL,
  log_index    INTEGER NOT NULL CHECK (log_index >= 0),
  height       BIGINT  NOT NULL,
  tx_hash      hash32  NOT NULL,
  tx_index     INTEGER NOT NULL CHECK (tx_index >= 0),
  emitter      addr    NOT NULL,
  topics       hash32[] NOT NULL CHECK (array_ndims(topics) = 1 AND cardinality(topics) BETWEEN 1 AND 4),
  data         hexdata NOT NULL,
  decoded_kind TEXT    NOT NULL CHECK (decoded_kind IN ('initialize', 'swap', 'modify_liquidity', 'donate', 'transfer', 'modify_position', 'round_set')),
  -- identity of an occurrence: (namespace, blockHash, logIndex); the same tx in another block is another occurrence
  PRIMARY KEY (ns, block_hash, log_index),
  -- target of every fact table's foreign key: ties height, tx_index and event kind to the log
  UNIQUE (ns, block_hash, log_index, height, tx_index, decoded_kind),
  FOREIGN KEY (ns, block_hash, height) REFERENCES blocks (ns, hash, height)
);

CREATE TABLE tx_meta (
  ns        BIGINT NOT NULL REFERENCES namespaces (id),
  tx_hash   hash32 NOT NULL,
  from_addr addr   NOT NULL,
  to_addr   addr,
  PRIMARY KEY (ns, tx_hash)
);

-- Worker state and checkpoint of one namespace. indexed_* and dataset_revision move ONLY through
-- cas_checkpoint() (0005); status/observed_* are plain columns.
CREATE TABLE sync_state (
  ns                 BIGINT PRIMARY KEY REFERENCES namespaces (id),
  status             TEXT   NOT NULL DEFAULT 'SYNCING' CHECK (status IN ('SYNCING', 'DEGRADED', 'RESYNC_REQUIRED', 'BLOCKED_CONFIG')),
  indexed_height     BIGINT CHECK (indexed_height >= 0),
  indexed_hash       hash32,
  dataset_revision   BIGINT NOT NULL DEFAULT 0 CHECK (dataset_revision >= 0),
  observed_head      BIGINT CHECK (observed_head >= 0),
  observed_head_hash hash32,
  last_error_class   TEXT   CHECK (last_error_class ~ '^[a-z0-9_]{1,64}$'),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((indexed_height IS NULL) = (indexed_hash IS NULL)),
  FOREIGN KEY (ns, indexed_hash, indexed_height) REFERENCES blocks (ns, hash, height)
);
