-- Two application roles (NOLOGIN here; the operator sets LOGIN + password out of band, tests do it at runtime).
--   indexer_writer: append facts, flip blocks.canonical, update status columns, move the checkpoint only
--                   through cas_checkpoint(); no DELETE, no UPDATE of facts, no DDL.
--   api_reader:     SELECT on the v_* views only; nothing on base tables, no writes, no functions.
-- Tables get NO default privileges: a table added later is invisible to both roles until a migration grants it.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indexer_writer') THEN CREATE ROLE indexer_writer NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'api_reader') THEN CREATE ROLE api_reader NOLOGIN; END IF;
END $$;

REVOKE ALL ON SCHEMA indexer FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA indexer FROM PUBLIC;
GRANT USAGE ON SCHEMA indexer TO indexer_writer, api_reader;

GRANT SELECT ON v_blocks, v_logs, v_tx_meta, v_namespaces, v_sync_state,
                v_pool_inits, v_swaps, v_liquidity_changes, v_donations, v_position_mirrors, v_nft_transfers, v_oracle_rounds
  TO api_reader;

GRANT SELECT, INSERT ON namespaces, blocks, raw_logs, tx_meta, sync_state,
                        pool_inits, swaps, liquidity_changes, donations, position_mirrors, nft_transfers, oracle_rounds
  TO indexer_writer;
GRANT UPDATE (canonical) ON blocks TO indexer_writer;
GRANT UPDATE (status, observed_head, observed_head_hash, last_error_class, updated_at) ON sync_state TO indexer_writer;
GRANT EXECUTE ON FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) TO indexer_writer;
