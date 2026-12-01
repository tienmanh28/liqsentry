-- P6 G4: reorg audit log, retiring a namespace, and "the read model shows the ACTIVE namespace only".
--  * namespaces: retired is terminal and records when/why; identity and history are immutable; the identity
--    uniqueness now covers LIVE namespaces only, so a retired identity can be opened again (resync / Anvil reset);
--  * reorg_log: one append-only row per dataset_revision bump caused by a reorg;
--  * retire_namespace(): the ONLY way to retire (SECURITY DEFINER, EXECUTE for indexer_writer only; NO row is deleted);
--  * every view hides retired and staging namespaces.

ALTER TABLE namespaces
  ADD COLUMN retired_at    TIMESTAMPTZ,
  ADD COLUMN retire_reason TEXT,
  ADD CONSTRAINT namespaces_retire_shape CHECK (
    (status = 'retired') = (retired_at IS NOT NULL)
    AND (status = 'retired') = (retire_reason IS NOT NULL)
    AND (retire_reason IS NULL OR retire_reason ~ '^[a-z0-9_]{1,64}$'));

ALTER TABLE namespaces DROP CONSTRAINT namespaces_chain_id_deployment_block_hash_manifest_digest_key;
CREATE UNIQUE INDEX namespaces_identity_live ON namespaces (chain_id, deployment_block_hash, manifest_digest) WHERE status <> 'retired';

CREATE FUNCTION guard_namespace_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, indexer, pg_temp AS $$
BEGIN
  IF (OLD.id, OLD.chain_id, OLD.deployment_block, OLD.deployment_block_hash, OLD.manifest_digest, OLD.created_at)
     IS DISTINCT FROM (NEW.id, NEW.chain_id, NEW.deployment_block, NEW.deployment_block_hash, NEW.manifest_digest, NEW.created_at) THEN
    RAISE EXCEPTION 'namespaces: identity is immutable' USING ERRCODE = 'LQ002';
  END IF;
  IF OLD.status = 'retired' AND (OLD.status, OLD.retired_at, OLD.retire_reason) IS DISTINCT FROM (NEW.status, NEW.retired_at, NEW.retire_reason) THEN
    RAISE EXCEPTION 'namespaces: retired is terminal' USING ERRCODE = 'LQ002';
  END IF;
  IF OLD.status = 'active' AND NEW.status = 'staging' THEN
    RAISE EXCEPTION 'namespaces: active cannot go back to staging' USING ERRCODE = 'LQ002';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER namespaces_update BEFORE UPDATE ON namespaces FOR EACH ROW EXECUTE FUNCTION guard_namespace_update();
CREATE TRIGGER namespaces_no_delete BEFORE DELETE ON namespaces FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- One row per reorg that moved the checkpoint (and therefore dataset_revision). new_hash is the tip the node
-- reported when the reorg was seen (NULL when it is unknown, e.g. the chain got shorter); it is not stored yet at that point.
CREATE TABLE reorg_log (
  ns              BIGINT NOT NULL REFERENCES namespaces (id),
  revision_after  BIGINT NOT NULL CHECK (revision_after >= 1),
  old_hash        hash32 NOT NULL,
  new_hash        hash32,
  ancestor_height BIGINT NOT NULL CHECK (ancestor_height >= 0),
  ancestor_hash   hash32 NOT NULL,
  depth           BIGINT NOT NULL CHECK (depth >= 1),
  logged_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (ns, revision_after),
  FOREIGN KEY (ns, old_hash) REFERENCES blocks (ns, hash),
  FOREIGN KEY (ns, ancestor_hash, ancestor_height) REFERENCES blocks (ns, hash, height)
);
CREATE TRIGGER reorg_log_append_only BEFORE UPDATE OR DELETE ON reorg_log FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Views: only the ACTIVE namespace (the join on namespaces is the new part; columns are unchanged).
CREATE OR REPLACE VIEW v_blocks WITH (security_barrier = true) AS
SELECT b.ns, b.hash, b.height, b.parent_hash, b.block_time
  FROM blocks b JOIN namespaces n ON n.id = b.ns AND n.status = 'active' WHERE b.canonical;

CREATE OR REPLACE VIEW v_logs WITH (security_barrier = true) AS
SELECT l.ns, l.block_hash, l.log_index, l.height, b.block_time, l.tx_hash, l.tx_index, l.emitter, l.topics, l.data, l.decoded_kind
  FROM raw_logs l JOIN blocks b ON b.ns = l.ns AND b.hash = l.block_hash AND b.canonical
  JOIN namespaces n ON n.id = l.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_tx_meta WITH (security_barrier = true) AS
SELECT t.ns, t.tx_hash, t.from_addr, t.to_addr
  FROM tx_meta t JOIN namespaces n ON n.id = t.ns AND n.status = 'active'
 WHERE EXISTS (SELECT 1 FROM raw_logs l JOIN blocks b ON b.ns = l.ns AND b.hash = l.block_hash AND b.canonical
                WHERE l.ns = t.ns AND l.tx_hash = t.tx_hash);

CREATE OR REPLACE VIEW v_namespaces WITH (security_barrier = true) AS
SELECT n.id AS ns, n.chain_id, n.deployment_block, n.deployment_block_hash, n.manifest_digest, n.status
  FROM namespaces n WHERE n.status = 'active';

CREATE OR REPLACE VIEW v_sync_state WITH (security_barrier = true) AS
SELECT s.ns, n.chain_id, s.status, s.indexed_height, s.indexed_hash, b.canonical AS indexed_is_canonical,
       s.dataset_revision, s.observed_head, s.observed_head_hash, s.last_error_class, s.updated_at
  FROM sync_state s
  JOIN namespaces n ON n.id = s.ns AND n.status = 'active'
  LEFT JOIN blocks b ON b.ns = s.ns AND b.hash = s.indexed_hash;

CREATE OR REPLACE VIEW v_pool_inits WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.currency0, f.currency1, f.fee, f.tick_spacing, f.hooks, f.sqrt_price_x96, f.tick
  FROM pool_inits f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_swaps WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS event_sender, f.amount0, f.amount1, f.sqrt_price_x96, f.liquidity, f.tick, f.fee
  FROM swaps f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_liquidity_changes WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS event_sender, f.tick_lower, f.tick_upper, f.liquidity_delta, f.salt
  FROM liquidity_changes f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_donations WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS event_sender, f.amount0, f.amount1
  FROM donations f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_position_mirrors WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.pool_id, f.sender AS locker, f.tick_lower, f.tick_upper, f.liquidity_delta, f.salt
  FROM position_mirrors f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_nft_transfers WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.from_addr, f.to_addr, f.token_id
  FROM nft_transfers f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_oracle_rounds WITH (security_barrier = true) AS
SELECT f.ns, f.block_hash, f.log_index, f.height, f.tx_index, b.block_time, l.tx_hash, l.emitter,
       f.answer, f.decimals, f.updated_at
  FROM oracle_rounds f
  JOIN raw_logs l ON l.ns = f.ns AND l.block_hash = f.block_hash AND l.log_index = f.log_index
  JOIN blocks b ON b.ns = f.ns AND b.hash = f.block_hash AND b.canonical
  JOIN namespaces n ON n.id = f.ns AND n.status = 'active';

CREATE OR REPLACE VIEW v_pools WITH (security_barrier = true) AS
SELECT p.ns, p.pool_id, p.currency0, p.currency1, p.fee, p.tick_spacing, p.hooks, p.oracle, p.max_dev_bps, p.max_age_s, p.hooked
  FROM pools p JOIN namespaces n ON n.id = p.ns AND n.status = 'active';
CREATE OR REPLACE VIEW v_indexed_contracts WITH (security_barrier = true) AS
SELECT c.ns, c.role, c.address, c.start_block, c.code_digest
  FROM indexed_contracts c JOIN namespaces n ON n.id = c.ns AND n.status = 'active';

CREATE VIEW v_reorg_log WITH (security_barrier = true) AS
SELECT r.ns, r.revision_after, r.old_hash, r.new_hash, r.ancestor_height, r.ancestor_hash, r.depth, r.logged_at
  FROM reorg_log r JOIN namespaces n ON n.id = r.ns AND n.status = 'active';

GRANT SELECT ON v_reorg_log TO api_reader;
GRANT SELECT, INSERT ON reorg_log TO indexer_writer;

-- retire_namespace(): same hardening as cas_checkpoint (0008): own role with the minimum rights, fixed search_path
-- with pg_temp last, EXECUTE for indexer_writer only. It changes status/retired_at/retire_reason and nothing else.
GRANT SELECT ON namespaces TO indexer_definer;
GRANT UPDATE (status, retired_at, retire_reason) ON namespaces TO indexer_definer;

CREATE FUNCTION retire_namespace(p_ns bigint, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, indexer, pg_temp AS $$
BEGIN
  UPDATE indexer.namespaces SET status = 'retired', retired_at = now(), retire_reason = p_reason
   WHERE id = p_ns AND status <> 'retired';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'retire_namespace: namespace % does not exist or is already retired', p_ns USING ERRCODE = 'LQ003';
  END IF;
END $$;
ALTER FUNCTION retire_namespace(bigint, text) OWNER TO indexer_definer;
REVOKE ALL ON FUNCTION retire_namespace(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION retire_namespace(bigint, text) TO indexer_writer;

ALTER FUNCTION guard_namespace_update() SET search_path = pg_catalog, indexer, pg_temp;
