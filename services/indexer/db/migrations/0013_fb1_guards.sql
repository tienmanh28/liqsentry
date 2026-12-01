-- P6 FB-1: defence-in-depth guards from review B1 (migrations 0001..0012 are applied and stay untouched).
--
-- B1-02 cas_checkpoint() now also refuses, each with its own SQLSTATE:
--   LQ004  the same dataset_revision moving the checkpoint DOWN, or to another block at the same height
--          (a move down is a reorg: it must bump the revision, and rewind() writes reorg_log in the same transaction);
--   LQ005  a target block that is stored but NOT canonical (an orphan); a block that is not stored at all is still
--          refused by the foreign key (23503);
--   LQ006  a namespace that is not active (staging or retired).
-- The same block again (same height, same hash, same revision) stays an idempotent TRUE; a stale caller still gets FALSE.
-- Same hardening as 0008: owner indexer_definer (not a superuser), search_path pinned with pg_temp last, EXECUTE for
-- indexer_writer only. The definer now also reads blocks (SELECT, nothing else) for the canonical check.

GRANT SELECT ON blocks TO indexer_definer;

CREATE OR REPLACE FUNCTION cas_checkpoint(p_ns bigint, p_expect_hash hash32, p_expect_rev bigint, p_new_height bigint, p_new_hash hash32, p_new_rev bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE
  cur_height bigint;
  cur_hash   text;
  target     boolean;
BEGIN
  IF p_new_hash IS NULL OR p_new_height IS NULL THEN
    RAISE EXCEPTION 'cas_checkpoint: new height and hash are required' USING ERRCODE = 'check_violation';
  END IF;
  IF p_new_rev NOT IN (p_expect_rev, p_expect_rev + 1) THEN
    RAISE EXCEPTION 'cas_checkpoint: dataset_revision may only stay or grow by 1' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM indexer.namespaces n WHERE n.id = p_ns AND n.status = 'active') THEN
    RAISE EXCEPTION 'cas_checkpoint: namespace % is not active', p_ns USING ERRCODE = 'LQ006';
  END IF;
  -- lock the row we compare against: a concurrent CAS waits here and then sees the moved checkpoint (FALSE)
  SELECT s.indexed_height, s.indexed_hash INTO cur_height, cur_hash
    FROM indexer.sync_state s
   WHERE s.ns = p_ns AND s.indexed_hash IS NOT DISTINCT FROM p_expect_hash AND s.dataset_revision = p_expect_rev
     FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  IF p_new_rev = p_expect_rev AND cur_height IS NOT NULL
     AND (p_new_height < cur_height OR (p_new_height = cur_height AND p_new_hash <> cur_hash)) THEN
    RAISE EXCEPTION 'cas_checkpoint: the checkpoint may not move down (or sideways) without a new dataset_revision'
      USING ERRCODE = 'LQ004';
  END IF;
  SELECT b.canonical INTO target FROM indexer.blocks b WHERE b.ns = p_ns AND b.hash = p_new_hash AND b.height = p_new_height;
  IF FOUND AND NOT target THEN
    RAISE EXCEPTION 'cas_checkpoint: block % at height % is not canonical', p_new_hash, p_new_height USING ERRCODE = 'LQ005';
  END IF;
  UPDATE indexer.sync_state
     SET indexed_height = p_new_height, indexed_hash = p_new_hash, dataset_revision = p_new_rev, updated_at = now()
   WHERE ns = p_ns;
  RETURN TRUE;
END $$;
ALTER FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) OWNER TO indexer_definer;
REVOKE ALL ON FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) TO indexer_writer;

-- B1-03 indexer_writer had INSERT on every column of sync_state (0007), so it could create a row with any checkpoint,
-- revision or status and skip cas_checkpoint(). Smallest change that keeps the worker running: INSERT on the ns column
-- only. A new row then always starts from the column defaults (no checkpoint, revision 0, SYNCING); the worker's
-- INSERT (ns) ... ON CONFLICT (ns) DO NOTHING (store.ts openNamespace) still works. UPDATE stays as in 0007.
REVOKE INSERT ON sync_state FROM indexer_writer;
GRANT INSERT (ns) ON sync_state TO indexer_writer;

-- B1-04 indexer_writer may flip blocks.canonical (0007, for reorgs) and set sync_state.status (0007): it could hide facts
-- from every view, or clear RESYNC_REQUIRED, without a trace. Both now leave a row in audit_log (append-only, written only
-- by the two SECURITY DEFINER trigger functions below; no app role can read, insert or delete it).
--  * canonical_flip  a flip that its OWN transaction does not explain. Explained (= not logged, so the worker's reorg flow
--    is not logged twice): TRUE -> FALSE when the same transaction wrote a reorg_log row of that namespace whose ancestor
--    is below the block (store.rewind); FALSE -> TRUE when the same transaction moved the checkpoint (cas_checkpoint) to
--    or above the block (store.writeBatch reviving a block of a branch that came back). Checked at COMMIT (deferred), so
--    the order inside the transaction does not matter and a rolled-back flip leaves nothing.
--  * resync_cleared  sync_state.status leaving RESYNC_REQUIRED (the worker never does; retire leaves it as it is).
-- Limit: "same transaction" is the row's xmin; a writer that also touches sync_state (UPDATE status) in that transaction
-- passes the FALSE -> TRUE test for a block at or below the checkpoint. That gives it nothing new: it may INSERT such a
-- canonical block outright (0007). Hiding (TRUE -> FALSE) needs a reorg_log row, which is itself the trace.
CREATE TABLE audit_log (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ns         BIGINT NOT NULL REFERENCES namespaces (id),
  kind       TEXT   NOT NULL CHECK (kind IN ('canonical_flip', 'resync_cleared')),
  height     BIGINT,
  block_hash hash32,
  old_value  TEXT   NOT NULL,
  new_value  TEXT   NOT NULL,
  db_user    TEXT   NOT NULL DEFAULT session_user,
  logged_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'canonical_flip') = (height IS NOT NULL AND block_hash IS NOT NULL))
);
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
REVOKE ALL ON audit_log FROM PUBLIC, indexer_writer, api_reader;
GRANT INSERT ON audit_log TO indexer_definer;
GRANT SELECT ON reorg_log TO indexer_definer;

CREATE FUNCTION audit_canonical_flip() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE
  me        xid := pg_current_xact_id()::xid;
  explained boolean;
BEGIN
  IF NEW.canonical THEN
    explained := EXISTS (SELECT 1 FROM indexer.sync_state s WHERE s.ns = NEW.ns AND s.xmin = me AND s.indexed_height >= NEW.height);
  ELSE
    explained := EXISTS (SELECT 1 FROM indexer.reorg_log r WHERE r.ns = NEW.ns AND r.xmin = me AND r.ancestor_height < NEW.height);
  END IF;
  IF NOT explained THEN
    INSERT INTO indexer.audit_log (ns, kind, height, block_hash, old_value, new_value)
    VALUES (NEW.ns, 'canonical_flip', NEW.height, NEW.hash, OLD.canonical::text, NEW.canonical::text);
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER blocks_canonical_audit AFTER UPDATE OF canonical ON blocks
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.canonical IS DISTINCT FROM NEW.canonical)
  EXECUTE FUNCTION audit_canonical_flip();

CREATE FUNCTION audit_resync_cleared() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, indexer, pg_temp AS $$
BEGIN
  INSERT INTO indexer.audit_log (ns, kind, old_value, new_value) VALUES (NEW.ns, 'resync_cleared', OLD.status::text, NEW.status::text);
  RETURN NULL;
END $$;
CREATE TRIGGER sync_state_resync_cleared AFTER UPDATE OF status ON sync_state
  FOR EACH ROW WHEN (OLD.status = 'RESYNC_REQUIRED' AND NEW.status IS DISTINCT FROM 'RESYNC_REQUIRED')
  EXECUTE FUNCTION audit_resync_cleared();

ALTER FUNCTION audit_canonical_flip() OWNER TO indexer_definer;
ALTER FUNCTION audit_resync_cleared() OWNER TO indexer_definer;
REVOKE ALL ON FUNCTION audit_canonical_flip() FROM PUBLIC;
REVOKE ALL ON FUNCTION audit_resync_cleared() FROM PUBLIC;

-- B1-05 LQ002 guarded rows (BEFORE UPDATE/DELETE ... FOR EACH ROW) but not TRUNCATE, which fires no row trigger: the owner
-- (the migration role) could empty a fact table. Every table that has a forbid_mutation() trigger now also has a BEFORE
-- TRUNCATE ... FOR EACH STATEMENT one (the same function: LQ002 '<table> is append-only: TRUNCATE rejected'); with
-- TRUNCATE ... CASCADE the first such table stops the whole statement. The writer and the API roles never had TRUNCATE.
-- Known limit (not fixable inside the database): a superuser or the table owner can still SET session_replication_role =
-- replica, ALTER TABLE ... DISABLE TRIGGER or DROP the trigger. These guards protect against the writer/API roles and
-- against mistakes, NOT against the owner or a superuser; run the migrations with a dedicated owner role and keep the
-- superuser out of day-to-day use.
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT DISTINCT c.relname FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid JOIN pg_proc p ON p.oid = g.tgfoid
     WHERE c.relnamespace = 'indexer'::regnamespace AND p.proname = 'forbid_mutation' AND NOT g.tgisinternal ORDER BY 1
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON indexer.%I FOR EACH STATEMENT EXECUTE FUNCTION indexer.forbid_mutation()', t || '_no_truncate', t);
  END LOOP;
END $$;
