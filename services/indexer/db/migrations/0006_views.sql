-- Read model = VIEWs over append-only facts, restricted to CANONICAL blocks. Application code reads
-- ONLY these views (api_reader has no privilege on the base tables). Views run with the owner's
-- rights (security_invoker off) and are security_barrier so reader-supplied predicates cannot
-- see rows the view filters out. Aggregates (positions, volume, activity) are added on top in G5.

-- canonical blocks
CREATE VIEW v_blocks WITH (security_barrier = true) AS
SELECT b.ns, b.hash, b.height, b.parent_hash, b.block_time
  FROM blocks b WHERE b.canonical;

-- raw logs of canonical blocks
CREATE VIEW v_logs WITH (security_barrier = true) AS
SELECT l.ns, l.block_hash, l.log_index, l.height, b.block_time, l.tx_hash, l.tx_index, l.emitter, l.topics, l.data, l.decoded_kind
  FROM raw_logs l JOIN blocks b ON b.ns = l.ns AND b.hash = l.block_hash AND b.canonical;

-- tx metadata that is referenced by at least one canonical log
CREATE VIEW v_tx_meta WITH (security_barrier = true) AS
SELECT t.ns, t.tx_hash, t.from_addr, t.to_addr
  FROM tx_meta t
 WHERE EXISTS (SELECT 1 FROM raw_logs l JOIN blocks b ON b.ns = l.ns AND b.hash = l.block_hash AND b.canonical
                WHERE l.ns = t.ns AND l.tx_hash = t.tx_hash);

CREATE VIEW v_namespaces WITH (security_barrier = true) AS
SELECT n.id AS ns, n.chain_id, n.deployment_block, n.deployment_block_hash, n.manifest_digest, n.status
  FROM namespaces n;

-- worker state + checkpoint; indexed_is_canonical = FALSE means the checkpoint block was orphaned
CREATE VIEW v_sync_state WITH (security_barrier = true) AS
SELECT s.ns, n.chain_id, s.status, s.indexed_height, s.indexed_hash, b.canonical AS indexed_is_canonical,
       s.dataset_revision, s.observed_head, s.observed_head_hash, s.last_error_class, s.updated_at
  FROM sync_state s
  JOIN namespaces n ON n.id = s.ns
  LEFT JOIN blocks b ON b.ns = s.ns AND b.hash = s.indexed_hash;

CREATE VIEW v_pool_inits WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.currency0, f.currency1, f.fee, f.tick_spacing, f.hooks, f.sqrt_price_x96, f.tick
  FROM pool_inits f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;

CREATE VIEW v_swaps WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS event_sender, f.amount0, f.amount1, f.sqrt_price_x96, f.liquidity, f.tick, f.fee
  FROM swaps f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;

CREATE VIEW v_liquidity_changes WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS event_sender, f.tick_lower, f.tick_upper, f.liquidity_delta, f.salt
  FROM liquidity_changes f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;

CREATE VIEW v_donations WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS event_sender, f.amount0, f.amount1
  FROM donations f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;

CREATE VIEW v_position_mirrors WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS locker, f.tick_lower, f.tick_upper, f.liquidity_delta, f.salt
  FROM position_mirrors f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;

CREATE VIEW v_nft_transfers WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.from_addr, f.to_addr, f.token_id
  FROM nft_transfers f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;

CREATE VIEW v_oracle_rounds WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.answer, f.decimals, f.updated_at
  FROM oracle_rounds f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical;
