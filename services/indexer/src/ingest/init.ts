/**
 * Operator step "initialise the namespace" (P7-5): make sure the live namespace of the chain exists for exactly this deployment,
 * WITHOUT reading any block. Idempotent: a second run finds the namespace it opened and changes nothing. Safe: if another
 * deployment is already live on the chain (namespace_conflict), a stored configuration differs (config_conflict) or the namespace
 * is not active, it refuses with a ConfigError; it never retires anything (that stays the explicit retire-namespace step).
 *
 * Same sequence as the first worker pass (verifyChain: chain id, start block hash, code at the contracts; then openNamespace under
 * the per-chain advisory lock), so what this accepts is what the worker accepts. Its value is early and loud: a wrong block hash,
 * a wrong chain or a database that cannot be written stops the start-up (or the Owner's check before deploying) instead of a worker
 * that keeps answering BLOCKED_CONFIG while the service looks alive.
 *
 * Fast path (P7-6a A5): a worker that is still catching up keeps the chain lock almost all the time (it sleeps 0 ms between passes),
 * so an init that always asks for the lock can starve. When the namespace of exactly this deployment already exists, is active and
 * everything stored for it equals what this run would store, a READ ONLY, one-snapshot transaction answers "ready" without the lock
 * and without writing. Anything else (no namespace, other hash or digest, retired only, not active, a stored contract or pool that is
 * missing or differs, no sync row, any error) takes the locked path unchanged, which is also what creates, repairs and refuses.
 */
import type { Client } from 'pg';
import type { IndexerConfig } from './config.ts';
import { ConfigError, verifyChain } from './config.ts';
import { RpcError, type RpcClient } from './rpc.ts';
import { openNamespace, readCheckpoint, tryLock, unlock } from './store.ts';

export class InitError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'InitError';
    this.code = code;
  }
}

export type InitResult = { ns: number; created: boolean; status: string; indexedHeight: bigint | null; head: bigint };

/** Exported for the tests: the fast path must run in this (read-only, single snapshot) transaction. */
export const FAST_PATH_BEGIN = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';

const norm = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** What the locked path would store for this deployment: `role|address` -> `start_block|code_digest`. */
function expectedContracts(cfg: IndexerConfig, codeDigests: Record<string, string>): Map<string, string> {
  const list: [string, string][] = [['pool_manager', cfg.poolManager], ['position_manager', cfg.positionManager], ...cfg.oracles.map((o): [string, string] => ['mock_oracle', o])];
  return new Map(list.map(([role, address]) => [`${role}|${address}`, `${cfg.deploymentBlock.toString()}|${String(codeDigests[address])}`]));
}

/** Ready without the lock, or null = "not sure, take the locked path". Never writes (READ ONLY), never throws. */
async function readyWithoutLock(db: Client, cfg: IndexerConfig, codeDigests: Record<string, string>, head: bigint): Promise<InitResult | null> {
  try {
    await db.query(FAST_PATH_BEGIN);
  } catch {
    return null;
  }
  try {
    const found = await db.query<{ id: string; status: string }>(
      "SELECT id::text AS id, status FROM indexer.namespaces WHERE chain_id = $1 AND deployment_block_hash = $2 AND manifest_digest = $3 AND status <> 'retired'",
      [cfg.chainId, cfg.deploymentBlockHash, cfg.manifestDigest],
    );
    const row = found.rows[0];
    if (found.rows.length !== 1 || row === undefined || row.status !== 'active') return null;
    const ns = Number(row.id);

    const storedContracts = new Map((await db.query<{ role: string; address: string; sb: string; code_digest: string }>(
      'SELECT role, address, start_block::text AS sb, code_digest FROM indexer.indexed_contracts WHERE ns = $1', [ns],
    )).rows.map((r) => [`${r.role}|${r.address}`, `${r.sb}|${r.code_digest}`]));
    for (const [key, value] of expectedContracts(cfg, codeDigests)) if (storedContracts.get(key) !== value) return null;

    const tuple = (a: unknown[]): string => JSON.stringify(a.map(norm));
    const storedPools = new Map((await db.query<Record<string, unknown>>(
      'SELECT pool_id, currency0, currency1, fee, tick_spacing, hooks, oracle, max_dev_bps, max_age_s, hooked FROM indexer.pools WHERE ns = $1', [ns],
    )).rows.map((r) => [String(r['pool_id']), tuple([r['pool_id'], r['currency0'], r['currency1'], r['fee'], r['tick_spacing'], r['hooks'], r['oracle'], r['max_dev_bps'], r['max_age_s'], r['hooked']])]));
    for (const p of cfg.pools) {
      if (storedPools.get(p.poolId) !== tuple([p.poolId, p.currency0, p.currency1, p.fee, p.tickSpacing, p.hooks, p.oracle, p.maxDeviationBps, p.maxAgeSeconds, p.hooked])) return null;
    }

    const cp = await readCheckpoint(db, ns);
    return { ns, created: false, status: cp.status, indexedHeight: cp.height, head };
  } catch {
    return null;
  } finally {
    await db.query('ROLLBACK').catch(() => undefined);
  }
}

export async function initNamespace(db: Client, rpc: RpcClient, cfg: IndexerConfig): Promise<InitResult> {
  const { head, codeDigests } = await verifyChain(rpc, cfg);
  const fast = await readyWithoutLock(db, cfg, codeDigests, head);
  if (fast !== null) return fast;
  if (!(await tryLock(db, cfg.chainId))) throw new InitError('lock_held', 'a worker pass holds the chain lock; try again in a moment');
  try {
    const before = await db.query(
      "SELECT 1 FROM indexer.namespaces WHERE chain_id = $1 AND deployment_block_hash = $2 AND manifest_digest = $3 AND status <> 'retired'",
      [cfg.chainId, cfg.deploymentBlockHash, cfg.manifestDigest],
    );
    const ns = await openNamespace(db, cfg, codeDigests);
    const cp = await readCheckpoint(db, ns);
    return { ns, created: before.rowCount === 0, status: cp.status, indexedHeight: cp.height, head };
  } finally {
    await unlock(db, cfg.chainId).catch(() => undefined);
  }
}

/**
 * initNamespace on the first node that can answer (P7-E1). Only "this node cannot answer" moves on to the next one: an RpcError, or a
 * FALLBACK node that no longer has the deployment block (pruned). Every other refusal (wrong chain, wrong hash, no code, another
 * deployment, lock held, database error) is about us, not about the node, and is thrown at once. All nodes failed: the first error.
 */
export async function initNamespaceOnAny(db: Client, rpcs: readonly RpcClient[], cfg: IndexerConfig): Promise<InitResult & { rpcNode: number }> {
  let first: unknown;
  for (const [i, rpc] of rpcs.entries()) {
    try {
      return { ...(await initNamespace(db, rpc, cfg)), rpcNode: i };
    } catch (e) {
      const cannotAnswer = e instanceof RpcError || (i > 0 && e instanceof ConfigError && e.code === 'deployment_block_missing');
      if (!cannotAnswer) throw e;
      first ??= e;
    }
  }
  throw first;
}
