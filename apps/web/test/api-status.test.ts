import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STALE_AFTER_S, describeSync, viewOfFailure, type SyncView } from '../src/lib/indexer/status.ts';
import { parseMeta } from '../src/lib/indexer/schema.ts';
import { metaFixture } from './fixtures/api.ts';

const view = (over: Parameters<typeof metaFixture>[0], elapsedS = 0): SyncView => describeSync(parseMeta(metaFixture(over)), { elapsedS });
const pick = (v: SyncView) => [v.kind, v.tone, v.inSync, v.showData, v.dataFlag];

test('READY with lag 0 is the only in-sync state', () => {
  assert.deepEqual(pick(view({})), ['synced', 'ok', true, true, 'none']);
  assert.equal(view({}).lag, '0');
  assert.equal(view({}).asOfBlock, '120');
});

test('READY without a known zero lag is NOT shown as in sync (lag is never faked as 0)', () => {
  const v = view({ worker: { lagBlocks: null } });
  assert.deepEqual([v.kind, v.inSync, v.lag], ['unknown', false, null]);
  assert.equal(view({ worker: { lagBlocks: '3' } }).inSync, false);
  assert.equal(view({ coverage: 'unavailable' }).showData, false);
  const u = view({ coverage: 'unavailable' }); // READY + lag 0 but the API says coverage is unavailable: not "in sync"
  assert.deepEqual([u.kind, u.inSync, u.showData], ['unknown', false, false]);
});

test('CATCHING_UP: info, data shown, lag shown only when known', () => {
  assert.deepEqual(pick(view({ syncStatus: 'CATCHING_UP', worker: { lagBlocks: '12' } })), ['catching_up', 'info', false, true, 'none']);
  assert.equal(view({ syncStatus: 'CATCHING_UP', worker: { lagBlocks: '12' } }).lag, '12');
  assert.equal(view({ syncStatus: 'CATCHING_UP', worker: { lagBlocks: null } }).lag, null);
});

test('node_behind = "waiting for node" (info, not an error); node_flapping = warning; DEGRADED = data with an outdated flag', () => {
  assert.deepEqual(pick(view({ syncStatus: 'WAITING_FOR_NODE', worker: { errorClass: 'node_behind', lagBlocks: null } })), ['waiting_for_node', 'info', false, true, 'none']);
  assert.equal(view({ syncStatus: 'WAITING_FOR_NODE', worker: { errorClass: 'node_behind', lagBlocks: '5' } }).lag, null, 'node_behind: lag is unknown, whatever the row says');
  assert.deepEqual(pick(view({ syncStatus: 'NODE_UNSTABLE', worker: { errorClass: 'node_flapping' } })), ['node_unstable', 'warn', false, true, 'none']);
  assert.deepEqual(pick(view({ syncStatus: 'DEGRADED' })), ['degraded', 'warn', false, true, 'may_be_outdated']);
});

test('STALE (server flag or a heartbeat older than the threshold) = "not in sync", never green, flagged outdated', () => {
  assert.deepEqual(pick(view({ syncStatus: 'STALE', worker: { stale: true, ageSeconds: 900, lagBlocks: null } })), ['stale', 'warn', false, true, 'may_be_outdated']);
  assert.equal(STALE_AFTER_S, 60);
  assert.equal(view({ worker: { ageSeconds: 60 } }).kind, 'synced'); // at the threshold: still fresh
  assert.equal(view({ worker: { ageSeconds: 61 } }).kind, 'stale'); // over it: not in sync, even if the server said READY
  assert.equal(view({ worker: { ageSeconds: 10 } }, 49).kind, 'synced'); // the age keeps growing after the response arrived
  assert.equal(view({ worker: { ageSeconds: 10 } }, 51).kind, 'stale');
  assert.equal(view({ worker: { stale: true } }).kind, 'stale');
  assert.equal(view({ syncStatus: 'WAITING_FOR_NODE', worker: { ageSeconds: 500, lagBlocks: null } }).kind, 'stale'); // a silent worker beats its last word
  assert.equal(view({}).lag, '0');
  assert.equal(view({ worker: { ageSeconds: 500 } }).lag, null, 'stale: lag unavailable, not 0');
});

test('RESYNC_REQUIRED, BLOCKED_CONFIG, NOT_STARTED: no data shown; resync/blocked are errors', () => {
  assert.deepEqual(pick(view({ syncStatus: 'RESYNC_REQUIRED', coverage: 'unavailable' })), ['resync_required', 'error', false, false, 'hidden']);
  assert.deepEqual(pick(view({ syncStatus: 'BLOCKED_CONFIG', coverage: 'unavailable' })), ['blocked_config', 'error', false, false, 'hidden']);
  assert.deepEqual(pick(view({ syncStatus: 'NOT_STARTED', coverage: 'unavailable' })), ['not_started', 'info', false, false, 'hidden']);
  assert.equal(view({ syncStatus: 'RESYNC_REQUIRED' }).showData, false, 'even if coverage says complete');
  assert.equal(view({ syncStatus: 'BLOCKED_CONFIG' }).showData, false);
  assert.equal(view({ syncStatus: 'RESYNC_REQUIRED', worker: { ageSeconds: 500 }, coverage: 'unavailable' }).kind, 'resync_required'); // age does not hide the resync need
});

test('no meta at all: unknown, error, nothing shown', () => {
  assert.deepEqual(pick(describeSync(null, { elapsedS: 0 })), ['unknown', 'error', false, false, 'hidden']);
});

test('failure -> view: connection lost / timeout, 429, 409, 503 and bad response each get their own state', () => {
  assert.deepEqual(viewOfFailure({ kind: 'network' }), { kind: 'offline', tone: 'error', retry: 'now', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'timeout' }), { kind: 'offline', tone: 'error', retry: 'now', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'rate_limited', retryAfterSec: 7 }), { kind: 'rate_limited', tone: 'warn', retry: 'after', retryAfterSec: 7 });
  assert.deepEqual(viewOfFailure({ kind: 'rate_limited', retryAfterSec: null }), { kind: 'rate_limited', tone: 'warn', retry: 'after', retryAfterSec: 5 });
  assert.deepEqual(viewOfFailure({ kind: 'stale_cursor' }), { kind: 'restart', tone: 'info', retry: 'restart', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'resync_required', meta: null }), { kind: 'resync_required', tone: 'error', retry: 'now', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'not_ready' }), { kind: 'not_ready', tone: 'info', retry: 'now', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'bad_response', reason: 'x' }), { kind: 'bad_response', tone: 'error', retry: 'now', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'request_rejected', code: 'NOT_FOUND', httpStatus: 404, message: 'm' }), { kind: 'rejected', tone: 'error', retry: 'none', retryAfterSec: null });
  assert.deepEqual(viewOfFailure({ kind: 'server_error' }), { kind: 'server_error', tone: 'error', retry: 'now', retryAfterSec: null });
});
