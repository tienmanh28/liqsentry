/**
 * What the sync meta and the failures of the indexer API mean for the screen. Pure functions (no React, no clock): the caller passes
 * how many seconds passed since the response arrived. Rules (Master Spec FE-AC, PLAN G7):
 *  - "in sync" only when the worker says READY AND lag is known and 0 AND the heartbeat is fresh; unknown lag is "unavailable", never 0;
 *  - a heartbeat older than STALE_AFTER_S is "not in sync" whatever the worker last said;
 *  - node_behind (WAITING_FOR_NODE) is "waiting for the node" (info), not a data error; node_flapping (NODE_UNSTABLE) is a warning;
 *  - DEGRADED: data is shown with an "may be outdated" flag and the lag is unknown (LIM-16), like NODE_UNSTABLE; RESYNC_REQUIRED / BLOCKED_CONFIG / NOT_STARTED: no data is shown.
 */
import type { Failure } from './client.ts';
import type { Meta } from './schema.ts';

export const STALE_AFTER_S = 60;
export const DEFAULT_RETRY_AFTER_S = 5;

export type SyncKind = 'synced' | 'catching_up' | 'waiting_for_node' | 'node_unstable' | 'degraded' | 'stale' | 'blocked_config' | 'resync_required' | 'not_started' | 'unknown';
export type Tone = 'ok' | 'info' | 'warn' | 'error';
export type SyncView = {
  kind: SyncKind;
  tone: Tone;
  inSync: boolean;
  showData: boolean;
  dataFlag: 'none' | 'may_be_outdated' | 'hidden';
  /** blocks behind the target; null = unknown (shown as "unavailable") */
  lag: string | null;
  ageSeconds: number | null;
  asOfBlock: string | null;
};

const NONE: SyncView = { kind: 'unknown', tone: 'error', inSync: false, showData: false, dataFlag: 'hidden', lag: null, ageSeconds: null, asOfBlock: null };

export function describeSync(meta: Meta | null, o: { elapsedS: number; staleAfterS?: number }): SyncView {
  if (meta === null) return NONE;
  const w = meta.worker;
  const age = w.ageSeconds + Math.max(0, o.elapsedS);
  const base = { ageSeconds: age, asOfBlock: meta.asOf?.number ?? null };
  const hidden = (kind: SyncKind, tone: Tone): SyncView => ({ ...base, kind, tone, inSync: false, showData: false, dataFlag: 'hidden', lag: null });
  const showData = meta.coverage === 'completeThroughAsOf';
  const shown = (kind: SyncKind, tone: Tone, lag: string | null, flag: 'none' | 'may_be_outdated', inSync = false): SyncView =>
    ({ ...base, kind, tone, inSync, showData, dataFlag: showData ? flag : 'hidden', lag });
  switch (meta.syncStatus) {
    case 'RESYNC_REQUIRED': return hidden('resync_required', 'error');
    case 'BLOCKED_CONFIG': return hidden('blocked_config', 'error');
    case 'NOT_STARTED': return hidden('not_started', 'info');
    default: break;
  }
  if (w.stale || meta.syncStatus === 'STALE' || age > (o.staleAfterS ?? STALE_AFTER_S)) return shown('stale', 'warn', null, 'may_be_outdated');
  switch (meta.syncStatus) {
    case 'WAITING_FOR_NODE': return shown('waiting_for_node', 'info', null, 'none');
    // LIM-16: the worker's head is not trustworthy in these states, so the lag is unknown whatever number an older API still sends
    case 'NODE_UNSTABLE': return shown('node_unstable', 'warn', null, 'none');
    case 'DEGRADED': return shown('degraded', 'warn', null, 'may_be_outdated');
    case 'CATCHING_UP': return shown('catching_up', 'info', w.lagBlocks, 'none');
    case 'READY': return w.lagBlocks === '0' && showData ? shown('synced', 'ok', '0', 'none', true) : shown('unknown', 'warn', w.lagBlocks, 'may_be_outdated');
    default: return NONE;
  }
}

export type FailureKind = 'offline' | 'rate_limited' | 'restart' | 'resync_required' | 'not_ready' | 'bad_response' | 'rejected' | 'server_error';
export type FailureView = { kind: FailureKind; tone: Tone; retry: 'now' | 'after' | 'restart' | 'none'; retryAfterSec: number | null };
const fv = (kind: FailureKind, tone: Tone, retry: FailureView['retry'], retryAfterSec: number | null = null): FailureView => ({ kind, tone, retry, retryAfterSec });

export function viewOfFailure(f: Failure): FailureView {
  switch (f.kind) {
    case 'network':
    case 'timeout': return fv('offline', 'error', 'now');
    case 'rate_limited': return fv('rate_limited', 'warn', 'after', f.retryAfterSec ?? DEFAULT_RETRY_AFTER_S);
    case 'stale_cursor': return fv('restart', 'info', 'restart');
    case 'resync_required': return fv('resync_required', 'error', 'now');
    case 'not_ready': return fv('not_ready', 'info', 'now');
    case 'bad_response': return fv('bad_response', 'error', 'now');
    case 'request_rejected': return fv('rejected', 'error', 'none');
    case 'server_error': return fv('server_error', 'error', 'now');
  }
}
