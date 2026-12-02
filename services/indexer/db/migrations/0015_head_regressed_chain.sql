-- P7-2: reorg_log.reason = 'head_regressed' is for chain 31337 (Anvil evm_revert) only, now at the database level
-- (migrations 0001..0014 are applied and stay untouched).
--
-- Until now only the worker enforced it (src/ingest/worker.ts: cfg.chainId === ANVIL_CHAIN_ID before a head_regressed
-- rewind). On a public chain (Sepolia 11155111) a node that is merely behind must never turn into a rewind, so a
-- head_regressed row in a namespace of any other chain is a bug or a forged row: it is refused with LQ007, for every role
-- (owner included, until a superuser disables triggers), and the whole transaction (store.rewind) rolls back with it.
-- Smallest guard: one BEFORE INSERT row trigger. A CHECK cannot read namespaces.chain_id; the chain id of a namespace never
-- changes (guard_namespace_update, 0010), and reorg_log rows are never updated (LQ002, 0010), so INSERT is the only path.
-- Invoker rights (every role that may insert reorg_log may read namespaces), search_path pinned like every guard (0008).

CREATE FUNCTION guard_reorg_reason_chain() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE
  chain bigint;
BEGIN
  IF NEW.reason = 'head_regressed' THEN
    SELECT n.chain_id INTO chain FROM indexer.namespaces n WHERE n.id = NEW.ns;
    IF chain IS DISTINCT FROM 31337 THEN
      RAISE EXCEPTION 'reorg_log: reason head_regressed is for chain 31337 (Anvil) only; namespace % is chain %', NEW.ns, chain
        USING ERRCODE = 'LQ007';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION guard_reorg_reason_chain() FROM PUBLIC;
CREATE TRIGGER reorg_log_reason_chain BEFORE INSERT ON reorg_log FOR EACH ROW EXECUTE FUNCTION guard_reorg_reason_chain();
