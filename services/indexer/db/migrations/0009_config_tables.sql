-- P6 G3-B: the manifest as stored per namespace. Configuration facts, same discipline as the event facts:
-- append-only (LQ002), duplicate key with the same content is a no-op, with different content LQ001.
-- indexed_contracts: which addresses the worker reads and from which block (+ keccak of the deployed code seen at open).
-- pools: the pools the manifest allows; the worker drops logs of any other pool (poolId filter at ingest).

CREATE TABLE indexed_contracts (
  ns          BIGINT NOT NULL REFERENCES namespaces (id),
  role        TEXT   NOT NULL CHECK (role IN ('pool_manager', 'position_manager', 'mock_oracle')),
  address     addr   NOT NULL,
  start_block BIGINT NOT NULL CHECK (start_block >= 0),
  code_digest hash32 NOT NULL,
  PRIMARY KEY (ns, role, address)
);

CREATE TABLE pools (
  ns           BIGINT  NOT NULL REFERENCES namespaces (id),
  pool_id      hash32  NOT NULL,
  currency0    addr    NOT NULL,
  currency1    addr    NOT NULL,
  fee          uint24  NOT NULL,
  tick_spacing int24   NOT NULL CHECK (tick_spacing > 0),
  hooks        addr    NOT NULL,
  oracle       addr,
  max_dev_bps  INTEGER CHECK (max_dev_bps > 0 AND max_dev_bps <= 10000),
  max_age_s    INTEGER CHECK (max_age_s > 0),
  hooked       BOOLEAN NOT NULL,
  PRIMARY KEY (ns, pool_id),
  -- v4 sorts currencies; hex of equal length compares like the numbers (COLLATE "C" keeps it locale-proof)
  CHECK (currency0 COLLATE "C" < currency1 COLLATE "C"),
  -- a TradeGuard pool has a real hook, an oracle and both limits; any other pool has none of the three limits
  CHECK (hooked = (oracle IS NOT NULL AND max_dev_bps IS NOT NULL AND max_age_s IS NOT NULL)),
  CHECK (hooked OR (oracle IS NULL AND max_dev_bps IS NULL AND max_age_s IS NULL)),
  CHECK (NOT hooked OR hooks <> '0x0000000000000000000000000000000000000000')
);

CREATE FUNCTION guard_pool_duplicate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE existing pools%ROWTYPE;
BEGIN
  SELECT * INTO existing FROM pools WHERE ns = NEW.ns AND pool_id = NEW.pool_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF existing IS NOT DISTINCT FROM NEW THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'conflicting duplicate pool: same (ns, pool_id), different content' USING ERRCODE = 'LQ001';
END $$;

CREATE FUNCTION guard_indexed_contract_duplicate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE existing indexed_contracts%ROWTYPE;
BEGIN
  SELECT * INTO existing FROM indexed_contracts WHERE ns = NEW.ns AND role = NEW.role AND address = NEW.address;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF existing IS NOT DISTINCT FROM NEW THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'conflicting duplicate indexed contract: same (ns, role, address), different content' USING ERRCODE = 'LQ001';
END $$;

CREATE TRIGGER pools_dup BEFORE INSERT ON pools FOR EACH ROW EXECUTE FUNCTION guard_pool_duplicate();
CREATE TRIGGER indexed_contracts_dup BEFORE INSERT ON indexed_contracts FOR EACH ROW EXECUTE FUNCTION guard_indexed_contract_duplicate();
CREATE TRIGGER pools_append_only BEFORE UPDATE OR DELETE ON pools FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER indexed_contracts_append_only BEFORE UPDATE OR DELETE ON indexed_contracts FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE VIEW v_pools WITH (security_barrier = true) AS
SELECT p.ns, p.pool_id, p.currency0, p.currency1, p.fee, p.tick_spacing, p.hooks, p.oracle, p.max_dev_bps, p.max_age_s, p.hooked FROM pools p;
CREATE VIEW v_indexed_contracts WITH (security_barrier = true) AS
SELECT c.ns, c.role, c.address, c.start_block, c.code_digest FROM indexed_contracts c;

GRANT SELECT ON v_pools, v_indexed_contracts TO api_reader;
GRANT SELECT, INSERT ON pools, indexed_contracts TO indexer_writer;
