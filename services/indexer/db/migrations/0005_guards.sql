-- Integrity guards that hold for EVERY writer (including future code and manual sessions):
--  * LQ001: same key + different content is rejected (never overwritten); same content is a silent no-op;
--  * LQ002: facts are append-only (no UPDATE/DELETE); a block only ever changes its canonical flag;
--  * cas_checkpoint(): the only way to move indexed_height/indexed_hash/dataset_revision.
-- BEFORE INSERT triggers fire before ON CONFLICT handling, so "ON CONFLICT DO UPDATE" cannot overwrite either.

CREATE FUNCTION guard_log_key_duplicate() RETURNS trigger
LANGUAGE plpgsql SET search_path = indexer, pg_catalog AS $$
DECLARE existing jsonb;
BEGIN
  EXECUTE format('SELECT to_jsonb(t) FROM %I.%I t WHERE t.ns = $1 AND t.block_hash = $2 AND t.log_index = $3', TG_TABLE_SCHEMA, TG_TABLE_NAME)
    INTO existing USING NEW.ns, NEW.block_hash, NEW.log_index;
  IF existing IS NULL THEN RETURN NEW; END IF;
  IF existing = to_jsonb(NEW) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'conflicting duplicate in %: same (ns, block_hash, log_index), different content', TG_TABLE_NAME USING ERRCODE = 'LQ001';
END $$;

CREATE FUNCTION guard_block_duplicate() RETURNS trigger
LANGUAGE plpgsql SET search_path = indexer, pg_catalog AS $$
DECLARE existing blocks%ROWTYPE;
BEGIN
  SELECT * INTO existing FROM blocks WHERE ns = NEW.ns AND hash = NEW.hash;
  IF NOT FOUND THEN RETURN NEW; END IF;
  -- canonical is state, not content: a replay never flips it (only an explicit UPDATE does)
  IF (existing.height, existing.parent_hash, existing.block_time) = (NEW.height, NEW.parent_hash, NEW.block_time) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'conflicting duplicate block: same (ns, hash), different height/parent/time' USING ERRCODE = 'LQ001';
END $$;

CREATE FUNCTION guard_tx_meta_duplicate() RETURNS trigger
LANGUAGE plpgsql SET search_path = indexer, pg_catalog AS $$
DECLARE existing tx_meta%ROWTYPE;
BEGIN
  SELECT * INTO existing FROM tx_meta WHERE ns = NEW.ns AND tx_hash = NEW.tx_hash;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF (existing.from_addr, existing.to_addr) IS NOT DISTINCT FROM (NEW.from_addr, NEW.to_addr) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'conflicting duplicate tx_meta: same (ns, tx_hash), different from/to' USING ERRCODE = 'LQ001';
END $$;

CREATE FUNCTION forbid_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = indexer, pg_catalog AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % rejected', TG_TABLE_NAME, TG_OP USING ERRCODE = 'LQ002';
END $$;

CREATE FUNCTION guard_block_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = indexer, pg_catalog AS $$
BEGIN
  IF (OLD.ns, OLD.hash, OLD.height, OLD.parent_hash, OLD.block_time) IS DISTINCT FROM (NEW.ns, NEW.hash, NEW.height, NEW.parent_hash, NEW.block_time) THEN
    RAISE EXCEPTION 'blocks: only the canonical flag may change' USING ERRCODE = 'LQ002';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['raw_logs', 'pool_inits', 'swaps', 'liquidity_changes', 'donations', 'position_mirrors', 'nft_transfers', 'oracle_rounds'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION guard_log_key_duplicate()', t || '_dup', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['raw_logs', 'pool_inits', 'swaps', 'liquidity_changes', 'donations', 'position_mirrors', 'nft_transfers', 'oracle_rounds', 'tx_meta'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION forbid_mutation()', t || '_append_only', t);
  END LOOP;
END $$;

CREATE TRIGGER blocks_dup BEFORE INSERT ON blocks FOR EACH ROW EXECUTE FUNCTION guard_block_duplicate();
CREATE TRIGGER blocks_update BEFORE UPDATE ON blocks FOR EACH ROW EXECUTE FUNCTION guard_block_update();
CREATE TRIGGER blocks_no_delete BEFORE DELETE ON blocks FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER tx_meta_dup BEFORE INSERT ON tx_meta FOR EACH ROW EXECUTE FUNCTION guard_tx_meta_duplicate();

-- Compare-and-set of the checkpoint. Returns FALSE (and changes nothing) when the caller's view of
-- the checkpoint (expected hash, expected revision) is stale; the caller must roll back its batch.
-- The revision may stay (normal advance) or grow by exactly 1 (reorg / resync).
CREATE FUNCTION cas_checkpoint(p_ns bigint, p_expect_hash hash32, p_expect_rev bigint, p_new_height bigint, p_new_hash hash32, p_new_rev bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = indexer, pg_catalog AS $$
BEGIN
  IF p_new_hash IS NULL OR p_new_height IS NULL THEN
    RAISE EXCEPTION 'cas_checkpoint: new height and hash are required' USING ERRCODE = 'check_violation';
  END IF;
  IF p_new_rev NOT IN (p_expect_rev, p_expect_rev + 1) THEN
    RAISE EXCEPTION 'cas_checkpoint: dataset_revision may only stay or grow by 1' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sync_state
     SET indexed_height = p_new_height, indexed_hash = p_new_hash, dataset_revision = p_new_rev, updated_at = now()
   WHERE ns = p_ns AND indexed_hash IS NOT DISTINCT FROM p_expect_hash AND dataset_revision = p_expect_rev;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION cas_checkpoint(bigint, hash32, bigint, bigint, hash32, bigint) FROM PUBLIC;
