-- SECURITY DEFINER audit (P6 G3-A). 0005 created cas_checkpoint() SECURITY DEFINER owned by whoever ran the
-- migrations (a superuser in dev) with search_path = indexer, pg_catalog. Two weaknesses:
--  * pg_temp is searched FIRST for relations unless it is named explicitly, so a caller could create a temp
--    table called sync_state and make the function update that look-alike (and still return TRUE);
--  * the owner is the migration/superuser role, so the function runs with far more rights than it needs.
-- Fix: pin search_path = pg_catalog, indexer, pg_temp on EVERY function of the schema, and make
-- cas_checkpoint() owned by a dedicated NOLOGIN role that can only touch the checkpoint columns.
-- Run these migrations as a role that may ALTER FUNCTION ... OWNER TO indexer_definer (a superuser, or a member of it).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indexer_definer') THEN
    CREATE ROLE indexer_definer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
  END IF;
END $$;

REVOKE ALL ON SCHEMA indexer FROM indexer_definer;
GRANT USAGE ON SCHEMA indexer TO indexer_definer;
-- SELECT is needed because the UPDATE's WHERE clause reads indexed_hash and dataset_revision
GRANT SELECT ON sync_state TO indexer_definer;
GRANT UPDATE (indexed_height, indexed_hash, dataset_revision, updated_at) ON sync_state TO indexer_definer;

ALTER FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) OWNER TO indexer_definer;
REVOKE ALL ON FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) TO indexer_writer;

ALTER FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) SET search_path = pg_catalog, indexer, pg_temp;
ALTER FUNCTION guard_log_key_duplicate() SET search_path = pg_catalog, indexer, pg_temp;
ALTER FUNCTION guard_block_duplicate()   SET search_path = pg_catalog, indexer, pg_temp;
ALTER FUNCTION guard_tx_meta_duplicate() SET search_path = pg_catalog, indexer, pg_temp;
ALTER FUNCTION forbid_mutation()         SET search_path = pg_catalog, indexer, pg_temp;
ALTER FUNCTION guard_block_update()      SET search_path = pg_catalog, indexer, pg_temp;
