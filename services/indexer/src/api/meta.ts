/**
 * What the worker's row (sync_state) means for a client. The headline `syncStatus` is conservative: READY only when lag is KNOWN
 * and zero. A worker that stopped writing is STALE whatever its last word was (the UI shows "not in sync"; lag is never faked as 0).
 * `node_behind` means the node is below our checkpoint: its head is the node's LOW head, so lag is unknown (null), never negative.
 * LIM-16: any DEGRADED / BLOCKED_CONFIG / RESYNC_REQUIRED / non-canonical state also gives lag null plus `lagUnknownReason`.
 */
import type { Meta } from './errors.ts';

export type SyncRow = {
  ns: number;
  chainId: string;
  status: string;
  indexedHeight: string | null;
  indexedHash: string | null;
  indexedIsCanonical: boolean | null;
  datasetRevision: string;
  observedHead: string | null;
  observedHeadHash: string | null;
  lastErrorClass: string | null;
  updatedAt: string;
  ageSeconds: number;
};
export type SyncStatus = 'READY' | 'CATCHING_UP' | 'WAITING_FOR_NODE' | 'NODE_UNSTABLE' | 'DEGRADED' | 'STALE' | 'BLOCKED_CONFIG' | 'RESYNC_REQUIRED' | 'NOT_STARTED';
/**
 * LIM-16: why lag is unknown (null). observed_head is trusted only while the worker is healthy (SYNCING), fresh and on a canonical
 * checkpoint; otherwise it may be the head frozen when the worker failed, and "lag 0" would be a false "not behind".
 */
export type LagUnknownReason =
  | 'not_started' | 'resync_required' | 'blocked_config' | 'index_not_canonical' | 'worker_stale' | 'node_behind' | 'worker_degraded'
  | 'no_observed_head' | 'head_below_index';
export type Classified = {
  syncStatus: SyncStatus; stale: boolean; lagBlocks: string | null; lagUnknownReason: LagUnknownReason | null; target: string | null; serving: boolean;
};

function untrustedHead(r: SyncRow, indexed: bigint | null, stale: boolean): LagUnknownReason | null {
  if (indexed === null) return 'not_started';
  if (r.status === 'RESYNC_REQUIRED') return 'resync_required';
  if (r.status === 'BLOCKED_CONFIG') return 'blocked_config';
  if (r.indexedIsCanonical === false) return 'index_not_canonical';
  if (stale) return 'worker_stale';
  if (r.lastErrorClass === 'node_behind') return 'node_behind';
  if (r.status === 'DEGRADED') return 'worker_degraded';
  if (r.observedHead === null) return 'no_observed_head';
  return null;
}
export type ClassifyOptions = { confirmations: bigint; staleAfterS: number };

export function classifySync(r: SyncRow, o: ClassifyOptions): Classified {
  const stale = r.ageSeconds > o.staleAfterS;
  const indexed = r.indexedHeight === null ? null : BigInt(r.indexedHeight);
  const behind = r.lastErrorClass === 'node_behind';
  const distrust = untrustedHead(r, indexed, stale);
  const observed = distrust !== null || r.observedHead === null ? null : BigInt(r.observedHead);
  const target = observed === null ? null : observed > o.confirmations ? observed - o.confirmations : 0n;
  const lag = target === null || indexed === null || target < indexed ? null : target - indexed;
  const lagUnknownReason = lag !== null ? null : distrust ?? 'head_below_index';
  const serving = r.status !== 'RESYNC_REQUIRED' && indexed !== null && r.indexedIsCanonical !== false;
  let syncStatus: SyncStatus;
  if (r.status === 'RESYNC_REQUIRED') syncStatus = 'RESYNC_REQUIRED';
  else if (r.status === 'BLOCKED_CONFIG') syncStatus = 'BLOCKED_CONFIG';
  else if (indexed === null) syncStatus = 'NOT_STARTED';
  else if (r.indexedIsCanonical === false) syncStatus = 'DEGRADED';
  else if (stale) syncStatus = 'STALE';
  else if (r.status === 'DEGRADED') syncStatus = behind ? 'WAITING_FOR_NODE' : r.lastErrorClass === 'node_flapping' ? 'NODE_UNSTABLE' : 'DEGRADED';
  else syncStatus = lag === 0n ? 'READY' : 'CATCHING_UP';
  return { syncStatus, stale, lagBlocks: lag === null ? null : lag.toString(), lagUnknownReason, target: target === null ? null : target.toString(), serving };
}

/** a short, stable public name of the deployment: the first 8 hex of the manifest digest */
export const deploymentIdOf = (manifestDigest: string): string => `d-${manifestDigest.slice(2, 10).toLowerCase()}`;

export type MetaInput = { row: SyncRow; cls: Classified; deploymentId: string; confirmations: bigint; generatedAt: Date; methodology: Record<string, unknown> };
const block = (n: string | null, hash: string | null): { number: string; hash: string | null } | null => (n === null ? null : { number: n, hash });

export function buildMeta(i: MetaInput): Meta {
  const { row: r, cls } = i;
  const through = block(r.indexedHeight, r.indexedHash);
  return {
    apiVersion: '1', chainId: r.chainId, deploymentId: i.deploymentId, datasetRevision: r.datasetRevision, namespace: String(r.ns),
    asOf: through, indexedThrough: through, observedHead: block(r.observedHead, r.observedHeadHash),
    syncStatus: cls.syncStatus,
    worker: { status: r.status, errorClass: r.lastErrorClass, updatedAt: r.updatedAt, ageSeconds: r.ageSeconds, stale: cls.stale, lagBlocks: cls.lagBlocks, lagUnknownReason: cls.lagUnknownReason },
    coverage: cls.serving ? 'completeThroughAsOf' : 'unavailable',
    confirmationPolicy: { depth: i.confirmations.toString(), meaning: 'indexing-delay' }, consensusFinality: 'unknown', source: 'canonical-indexer',
    generatedAt: i.generatedAt.toISOString(), methodology: i.methodology,
  };
}

/** the meta of an error response when no snapshot could be read */
export const bareMeta = (syncStatus: string): Meta => ({ apiVersion: '1', syncStatus });
