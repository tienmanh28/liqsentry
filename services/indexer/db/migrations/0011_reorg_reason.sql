-- P6 G4-FIX (R-01): why a reorg_log row exists.
--  * 'reorg'          the node's chain really differs from ours (another hash at a height we stored);
--  * 'head_regressed' chain 31337 only (Anvil evm_revert): the node's head stayed below our checkpoint, with the very same
--                     blocks below it, for several polls in a row. A node that is merely slow never writes a row.
ALTER TABLE reorg_log
  ADD COLUMN reason TEXT NOT NULL DEFAULT 'reorg' CHECK (reason IN ('reorg', 'head_regressed'));

CREATE OR REPLACE VIEW v_reorg_log WITH (security_barrier = true) AS
SELECT r.ns, r.revision_after, r.old_hash, r.new_hash, r.ancestor_height, r.ancestor_hash, r.depth, r.logged_at, r.reason
  FROM reorg_log r JOIN namespaces n ON n.id = r.ns AND n.status = 'active';
