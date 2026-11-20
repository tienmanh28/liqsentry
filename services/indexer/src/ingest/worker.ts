/**
 * Forward-only ingest. ONE runOnce = one pass from the stored checkpoint to the node's head, in batches of at most
 * `maxRange` blocks, each batch committed atomically by the store. Safe-stop rules (G3; repair is G4):
 *  - another worker holds the chain lock         -> LOCK_HELD, nothing touched;
 *  - config / manifest does not match the node   -> BLOCKED_CONFIG, nothing written;
 *  - RPC lost (after the client's retries), a malformed or self-contradicting answer, an undecodable log
 *                                                -> DEGRADED, checkpoint stays where it was;
 *  - the node's chain no longer extends what we stored (parentHash / tip hash mismatch, head behind us), or the
 *    database refuses a conflicting duplicate     -> RESYNC_REQUIRED, nothing repaired, later runs refuse to continue.
 */
import type { Client } from 'pg';
import { checkLink } from '../sync/chain-link.ts';
import { fetchHeader, fetchHeaders, fetchLogs, fetchTxMeta, IntegrityError } from './chain-fetch.ts';
import { ConfigError, verifyChain, type IndexerConfig } from './config.ts';
import { DecodeError, decodeLogs } from './decode.ts';
import { RpcError, type RpcClient } from './rpc.ts';
import { StoreConflict, knownTokenIds, openNamespace, readCheckpoint, setStatus, tryLock, unlock, writeBatch } from './store.ts';

export type RunStatus = 'SYNCING' | 'DEGRADED' | 'RESYNC_REQUIRED' | 'BLOCKED_CONFIG' | 'LOCK_HELD';
export type RunResult = {
  status: RunStatus;
  errorClass?: string;
  message?: string;
  /** reached the node's head in this run (false when stopped by maxBatches or by a failure) */
  caughtUp: boolean;
  ns: number | null;
  indexedHeight: bigint | null;
  indexedHash: string | null;
  batches: number;
  logsKept: number;
  logsDropped: number;
};
export type RunOptions = { cfg: IndexerConfig; rpc: RpcClient; db: Client; maxRange?: number; maxBatches?: number };

export async function runOnce(o: RunOptions): Promise<RunResult> {
  const res: RunResult = { status: 'SYNCING', caughtUp: false, ns: null, indexedHeight: null, indexedHash: null, batches: 0, logsKept: 0, logsDropped: 0 };
  if (!(await tryLock(o.db, o.cfg.chainId))) return { ...res, status: 'LOCK_HELD' };
  try {
    return await pass(o, res);
  } catch (e) {
    return await fail(o, res, e);
  } finally {
    await unlock(o.db, o.cfg.chainId).catch(() => undefined);
  }
}

async function pass(o: RunOptions, res: RunResult): Promise<RunResult> {
  const { cfg, rpc, db } = o;
  const maxRange = BigInt(o.maxRange ?? 500);
  const { head, codeDigests } = await verifyChain(rpc, cfg);
  const ns = await openNamespace(db, cfg, codeDigests);
  res.ns = ns;
  const start = await readCheckpoint(db, ns);
  res.indexedHeight = start.height;
  res.indexedHash = start.hash;
  if (start.status === 'RESYNC_REQUIRED') return { ...res, status: 'RESYNC_REQUIRED', errorClass: 'resync_pending', message: 'a previous run asked for a resync; repair is not part of this worker' };

  for (;;) {
    const cp = await readCheckpoint(db, ns);
    const from = cp.height === null ? cfg.deploymentBlock : cp.height + 1n;
    // The stored tip must still be on the node's chain, even when there is nothing new to read.
    if (cp.height !== null && cp.hash !== null) {
      const tip = await fetchHeader(rpc, cp.height);
      const v = checkLink({ number: cp.height, hash: cp.hash, parentHash: '' }, tip);
      if (v.kind !== 'linked') {
        const why = v.kind === 'head-behind' ? 'head_behind' : 'tip_hash_changed';
        return await stop(o, res, 'RESYNC_REQUIRED', why, `stored tip ${cp.height} is no longer on the node's chain (${why}); a resync is required`, head);
      }
    }
    if (from > head) return { ...res, caughtUp: true };
    if (o.maxBatches !== undefined && res.batches >= o.maxBatches) return res;
    const to = from + maxRange - 1n > head ? head : from + maxRange - 1n;

    const headers = await fetchHeaders(rpc, from, to);
    const first = headers[0];
    if (first === undefined) throw new IntegrityError('header_missing', `no headers for ${from}..${to}`);
    if (cp.hash !== null && first.parentHash !== cp.hash) return await stop(o, res, 'RESYNC_REQUIRED', 'parent_hash_mismatch', `block ${first.number} does not extend the stored tip ${cp.hash}`, head);
    if (cp.hash === null && first.hash !== cfg.deploymentBlockHash) return await stop(o, res, 'RESYNC_REQUIRED', 'deployment_hash_changed', 'deployment block hash changed under us', head);
    for (let i = 1; i < headers.length; i++) {
      const [prev, cur] = [headers[i - 1], headers[i]];
      if (prev === undefined || cur === undefined || cur.parentHash !== prev.hash) return await stop(o, res, 'RESYNC_REQUIRED', 'parent_hash_mismatch', `block ${cur?.number} does not extend block ${prev?.number}`, head);
    }

    const logs = await fetchLogs(rpc, cfg, headers);
    const ids = logs.flatMap((l) => (l.topics.length === 4 && String(l.address).toLowerCase() === cfg.positionManager ? [BigInt(l.topics[3] as string)] : []));
    const { kept, dropped } = decodeLogs(logs, cfg, await knownTokenIds(db, ns, ids));
    const txMeta = await fetchTxMeta(rpc, kept.map((d) => d.log.txHash));
    const last = headers[headers.length - 1] as (typeof headers)[number];
    await writeBatch(db, ns, {
      blocks: headers.map((h) => ({ hash: h.hash, height: h.number, parentHash: h.parentHash, time: h.time })),
      decoded: kept, txMeta, expectHash: cp.hash, expectRevision: cp.revision, observedHead: head, observedHeadHash: last.number === head ? last.hash : null,
    });
    res.batches++;
    res.logsKept += kept.length;
    res.logsDropped += dropped;
    res.indexedHeight = last.number;
    res.indexedHash = last.hash;
  }
}

async function stop(o: RunOptions, res: RunResult, status: RunStatus, errorClass: string, message: string, head?: bigint): Promise<RunResult> {
  if (res.ns !== null) await setStatus(o.db, res.ns, status, errorClass, head);
  return { ...res, status, errorClass, message };
}

/** Failure mapping. The checkpoint is never touched here. CasLost and anything unexpected are rethrown (no class). */
async function fail(o: RunOptions, res: RunResult, e: unknown): Promise<RunResult> {
  const msg = (e as Error).message;
  if (e instanceof ConfigError) return { ...res, status: 'BLOCKED_CONFIG', errorClass: e.code, message: msg };
  if (e instanceof StoreConflict) return await stop(o, res, 'RESYNC_REQUIRED', 'lq001_conflict', msg);
  const errorClass = e instanceof RpcError ? (e.kind === 'unavailable' ? 'rpc_unavailable' : 'rpc_error') : e instanceof IntegrityError ? e.errorClass : e instanceof DecodeError ? 'decode_error' : undefined;
  if (errorClass === undefined) throw e;
  if (res.ns !== null) await setStatus(o.db, res.ns, 'DEGRADED', errorClass);
  return { ...res, status: 'DEGRADED', errorClass, message: msg };
}
