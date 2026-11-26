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
