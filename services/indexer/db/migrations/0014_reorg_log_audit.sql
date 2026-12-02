-- P7-2 (finding R-01, review R): a reorg_log row is now checked against the checkpoint move it claims to explain
-- (migrations 0001..0013 are applied and stay untouched).
--
-- Before: indexer_writer may INSERT reorg_log (0010) and the canonical-flip audit of 0013 treated TRUE -> FALSE as
-- explained by ANY reorg_log row of the same transaction with a lower ancestor. A writer could invent a row
-- (revision_after = 999) and hide canonical blocks, even the checkpoint block, with no audit row at all.
--
-- A row is BACKED when, at COMMIT, the namespace's sync_state row was written by the SAME transaction (xmin) and holds
-- dataset_revision = revision_after with the checkpoint on the row's ancestor (height and hash), and the old tip lies
-- exactly depth blocks above the ancestor. Only cas_checkpoint() (owner indexer_definer) can write those sync_state
-- columns (0007/0008), so a backed row means a real rewind: the revision moved by one, every client sees it. That is
-- what store.rewind() does in one transaction (reasons 'reorg' and 'head_regressed').
--  * reorg_unexplained  a reorg_log row that is not backed leaves an audit_log row (old_value = the checkpoint at
--    COMMIT, new_value = what the row claims). Audit, not refusal: the row stays (existing tools and tests insert rows on
--    their own), but it can no longer pass unnoticed. Deferred, so the order inside the transaction does not matter and
--    a rolled-back attempt leaves nothing.
--  * canonical_flip     TRUE -> FALSE now counts as explained only by a BACKED reorg_log row of the same transaction
--    (ancestor below the block). An invented row therefore leaves one reorg_unexplained row plus one row per hidden block.
-- No new privilege: indexer_definer already reads sync_state (0008), blocks and reorg_log and inserts audit_log (0013).
-- Limits: "same transaction" is the top-level xid, so rows written inside a SAVEPOINT are audited (false positive, the
-- worker uses none); SET CONSTRAINTS ... IMMEDIATE runs the checks early and can only add rows. A writer that performs a
-- REAL rewind through cas_checkpoint (revision + 1, checkpoint down to the ancestor) is not audited: that is the
-- worker's own power and it is visible as a new dataset_revision. The owner/superuser still bypasses every trigger (0013).

ALTER TABLE audit_log DROP CONSTRAINT audit_log_kind_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_kind_check CHECK (kind IN ('canonical_flip', 'resync_cleared', 'reorg_unexplained'));

CREATE FUNCTION reorg_backed(p_ns bigint, p_rev bigint, p_ancestor_height bigint, p_ancestor_hash hash32, p_old_hash hash32, p_depth bigint)
RETURNS boolean LANGUAGE sql SET search_path = pg_catalog, indexer, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM indexer.sync_state s
                  WHERE s.ns = p_ns AND s.xmin = pg_current_xact_id()::xid AND s.dataset_revision = p_rev
                    AND s.indexed_height = p_ancestor_height AND s.indexed_hash = p_ancestor_hash)
     AND EXISTS (SELECT 1 FROM indexer.blocks b WHERE b.ns = p_ns AND b.hash = p_old_hash AND b.height = p_ancestor_height + p_depth)
$$;
ALTER FUNCTION reorg_backed(bigint, bigint, bigint, hash32, hash32, bigint) OWNER TO indexer_definer;
REVOKE ALL ON FUNCTION reorg_backed(bigint, bigint, bigint, hash32, hash32, bigint) FROM PUBLIC;

CREATE FUNCTION audit_reorg_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE
  cp text;
BEGIN
  IF NOT indexer.reorg_backed(NEW.ns, NEW.revision_after, NEW.ancestor_height, NEW.ancestor_hash, NEW.old_hash, NEW.depth) THEN
    SELECT format('checkpoint rev=%s height=%s', s.dataset_revision, coalesce(s.indexed_height::text, 'none')) INTO cp
      FROM indexer.sync_state s WHERE s.ns = NEW.ns;
    INSERT INTO indexer.audit_log (ns, kind, old_value, new_value)
    VALUES (NEW.ns, 'reorg_unexplained', coalesce(cp, 'checkpoint none'),
            format('reorg_log rev=%s ancestor=%s depth=%s reason=%s', NEW.revision_after, NEW.ancestor_height, NEW.depth, NEW.reason));
  END IF;
  RETURN NULL;
END $$;
ALTER FUNCTION audit_reorg_log() OWNER TO indexer_definer;
REVOKE ALL ON FUNCTION audit_reorg_log() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER reorg_log_backed_audit AFTER INSERT ON reorg_log
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION audit_reorg_log();

-- Same function as 0013 except the TRUE -> FALSE branch, which now requires a BACKED reorg_log row.
CREATE OR REPLACE FUNCTION audit_canonical_flip() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE
  me        xid := pg_current_xact_id()::xid;
  explained boolean;
BEGIN
  IF NEW.canonical THEN
    explained := EXISTS (SELECT 1 FROM indexer.sync_state s WHERE s.ns = NEW.ns AND s.xmin = me AND s.indexed_height >= NEW.height);
  ELSE
    explained := EXISTS (SELECT 1 FROM indexer.reorg_log r WHERE r.ns = NEW.ns AND r.xmin = me AND r.ancestor_height < NEW.height
                           AND indexer.reorg_backed(r.ns, r.revision_after, r.ancestor_height, r.ancestor_hash, r.old_hash, r.depth));
  END IF;
  IF NOT explained THEN
    INSERT INTO indexer.audit_log (ns, kind, height, block_hash, old_value, new_value)
    VALUES (NEW.ns, 'canonical_flip', NEW.height, NEW.hash, OLD.canonical::text, NEW.canonical::text);
  END IF;
  RETURN NULL;
END $$;
