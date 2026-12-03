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
 */
import type { Client } from 'pg';
import type { IndexerConfig } from './config.ts';
import { verifyChain } from './config.ts';
import type { RpcClient } from './rpc.ts';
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

export async function initNamespace(db: Client, rpc: RpcClient, cfg: IndexerConfig): Promise<InitResult> {
  const { head, codeDigests } = await verifyChain(rpc, cfg);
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
