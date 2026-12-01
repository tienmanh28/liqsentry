/**
 * Operator step "retire the namespace": the old data is kept (nothing is deleted; the event tables stay append-only),
 * the old namespace is marked retired, a NEW one for the current manifest is opened and the next pass reads the
 * chain from the deployment block again. Used after RESYNC_REQUIRED (a reorg deeper than the window) and after
 * namespace_conflict (the Anvil node was reset: another deployment, same chain id). Views show the live namespace only.
 *
 * A namespace that is doing fine is not retired by accident (G4-FIX): without `evenIfHealthy` the call is refused
 * (RetireError 'not_needed') unless some live namespace is RESYNC_REQUIRED or belongs to another deployment than the
 * manifest (namespace_conflict). SYNCING and DEGRADED count as healthy: DEGRADED heals itself, retiring would only throw
 * away the progress. The answer comes from the database, not from a worker process.
 *
 * Runs as indexer_writer (the only role with EXECUTE on retire_namespace) and under the per-chain lock, so no pass
 * writes while the namespaces change. Retire and open are two transactions: if the process dies in between, the chain
 * simply has no live namespace and the next worker pass opens a fresh one - never a half-retired state.
 */
import type { Client } from 'pg';
import type { IndexerConfig } from './config.ts';
import { openNamespace, tryLock, unlock } from './store.ts';

export const REASON = /^[a-z0-9_]{1,64}$/;
export class RetireError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'RetireError';
    this.code = code;
  }
}

export type Retired = { retired: number[]; opened: number };

export type RetireOptions = { evenIfHealthy?: boolean };

export async function retireAndReopen(db: Client, cfg: IndexerConfig, codeDigests: Record<string, string>, reason: string, opts: RetireOptions = {}): Promise<Retired> {
  if (!REASON.test(reason)) throw new RetireError('bad_reason', 'reason must be 1-64 characters of a-z, 0-9, _');
  if (!(await tryLock(db, cfg.chainId))) throw new RetireError('lock_held', 'a worker pass holds the chain lock; try again in a moment');
  try {
    const rows = (await db.query<{ id: string; status: string | null; same: boolean }>(
      `SELECT n.id, s.status, (n.deployment_block_hash = $2 AND n.manifest_digest = $3) AS same
         FROM indexer.namespaces n LEFT JOIN indexer.sync_state s ON s.ns = n.id WHERE n.chain_id = $1 AND n.status <> 'retired' ORDER BY n.id`,
      [cfg.chainId, cfg.deploymentBlockHash, cfg.manifestDigest],
    )).rows;
    const live = rows.map((r) => Number(r.id));
    const needed = rows.some((r) => r.status === 'RESYNC_REQUIRED' || !r.same);
    if (rows.length > 0 && !needed && opts.evenIfHealthy !== true) {
      throw new RetireError('not_needed', `the live namespace is healthy (${rows.map((r) => r.status ?? 'no sync state').join(', ')}): nothing to retire; pass --even-if-healthy to retire it anyway`);
    }
    for (const id of live) await db.query('SELECT indexer.retire_namespace($1, $2)', [id, reason]);
    return { retired: live, opened: await openNamespace(db, cfg, codeDigests) };
  } finally {
    await unlock(db, cfg.chainId).catch(() => undefined);
  }
}
