/**
 * P6 G4-A1: the worker loop, with a fake pass (no node, no database). What matters: it repeats on a cycle, waits the
 * right time after each kind of result, stops at once on a signal (also while sleeping or while a pass runs), can be
 * limited to N passes, and never swallows an unexpected error.
 */
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import { abortableSleep, runLoop } from '../../src/ingest/loop.ts';
import type { RunResult, RunStatus } from '../../src/ingest/worker.ts';

const res = (status: RunStatus, caughtUp: boolean, extra: Partial<RunResult> = {}): RunResult =>
  ({ status, caughtUp, ns: 1, indexedHeight: 5n, indexedHash: '0x', batches: 0, logsKept: 0, logsDropped: 0, reorgs: 0, ...extra });
const OK = () => res('SYNCING', true);

/** A scripted pass: the n-th call returns script[n] (the last one repeats). */
function script(items: (RunResult | Error | ((s: AbortSignal) => Promise<RunResult>))[]) {
  const calls: number[] = [];
  const run = async (s: AbortSignal) => {
    const it = items[Math.min(calls.length, items.length - 1)] as (typeof items)[number];
    calls.push(calls.length);
    if (it instanceof Error) throw it;
    return typeof it === 'function' ? it(s) : it;
  };
  return { run, calls };
}
const sleeps = () => { const waited: number[] = []; return { waited, sleep: async (ms: number) => { waited.push(ms); } }; };

test('maxIterations = N: exactly N passes, then it stops (reason max_iterations), no wait after the last one', async () => {
  const s = script([OK()]), z = sleeps();
  const r = await runLoop({ run: s.run, signal: new AbortController().signal, intervalMs: 1000, maxIterations: 3, sleep: z.sleep });
  assert.deepEqual([r.iterations, r.stopped, s.calls.length], [3, 'max_iterations', 3]);
  assert.deepEqual(z.waited, [1000, 1000], 'a pause between passes, none after the last');
});

test('every result is reported, with its iteration number (from 1), and the last one is returned', async () => {
  const seen: [string, number][] = [];
  const s = script([res('SYNCING', true, { batches: 1 }), res('DEGRADED', false, { errorClass: 'rpc_unavailable' })]);
  const r = await runLoop({ run: s.run, signal: new AbortController().signal, intervalMs: 1, maxIterations: 2, sleep: sleeps().sleep, onResult: (x, i) => { seen.push([x.status, i]); } });
  assert.deepEqual(seen, [['SYNCING', 1], ['DEGRADED', 2]]);
  assert.equal(r.last?.errorClass, 'rpc_unavailable');
});

test('waiting: the cycle interval after a pass that reached the head, NO wait after a pass that stopped at its batch limit, a growing backoff (capped) after trouble, reset by a good pass', async () => {
  const bad = (st: RunStatus) => res(st, false);
  const s = script([OK(), res('SYNCING', false), bad('DEGRADED'), bad('LOCK_HELD'), bad('BLOCKED_CONFIG'), bad('RESYNC_REQUIRED'), bad('DEGRADED'), OK(), bad('DEGRADED'), bad('DEGRADED')]), z = sleeps();
  await runLoop({ run: s.run, signal: new AbortController().signal, intervalMs: 5000, backoffMs: 100, maxBackoffMs: 450, maxIterations: 10, sleep: z.sleep });
  // after: OK, not-caught-up, DEGRADED, LOCK_HELD, BLOCKED_CONFIG, RESYNC_REQUIRED, DEGRADED, OK, DEGRADED (backoff starts again
  // from the base: the good pass reset it)  (the 10th pass is the last: no wait)
  assert.deepEqual(z.waited, [5000, 0, 100, 200, 400, 450, 450, 5000, 100]);
});

test('default backoff: 1 s, doubled per bad pass, capped at 30 s', async () => {
  const s = script([res('DEGRADED', false)]), z = sleeps();
  await runLoop({ run: s.run, signal: new AbortController().signal, intervalMs: 5, maxIterations: 8, sleep: z.sleep });
  assert.deepEqual(z.waited, [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
});

test('maxIterations = 0: not one pass', async () => {
  const s = script([OK()]);
  const r = await runLoop({ run: s.run, signal: new AbortController().signal, intervalMs: 1, maxIterations: 0, sleep: sleeps().sleep });
  assert.deepEqual([r.iterations, r.stopped, s.calls.length], [0, 'max_iterations', 0]);
});

test('a signal that is already set: no pass at all', async () => {
  const ac = new AbortController();
  ac.abort();
  const s = script([OK()]);
  const r = await runLoop({ run: s.run, signal: ac.signal, intervalMs: 1, sleep: sleeps().sleep });
  assert.deepEqual([r.iterations, r.stopped, s.calls.length, r.last], [0, 'signal', 0, undefined]);
});

test('a signal during the pause: no further pass, it returns at once (reason signal)', async () => {
  const ac = new AbortController();
  const s = script([OK()]);
  const r = await runLoop({ run: s.run, signal: ac.signal, intervalMs: 60_000, sleep: async (_ms, sig) => { ac.abort(); assert.equal(sig, ac.signal); } });
  assert.deepEqual([r.iterations, r.stopped, s.calls.length], [1, 'signal', 1]);
});

test('a signal during a pass: that pass finishes (it gets the signal to stop between batches), its result is kept, no new pass, no pause', async () => {
  const ac = new AbortController();
  const z = sleeps();
  const s = script([async (sig) => { assert.equal(sig, ac.signal, 'the pass sees the same signal'); ac.abort(); return res('SYNCING', false, { batches: 2 }); }]);
  const r = await runLoop({ run: s.run, signal: ac.signal, intervalMs: 1000, sleep: z.sleep });
  assert.deepEqual([r.iterations, r.stopped, s.calls.length, z.waited, r.last?.batches], [1, 'signal', 1, [], 2]);
});

test('an unexpected error from a pass is NOT swallowed and ends the loop (a supervisor restarts the process); no pause, no second pass', async () => {
  const s = script([OK(), new Error('database connection lost')]), z = sleeps();
  await assert.rejects(runLoop({ run: s.run, signal: new AbortController().signal, intervalMs: 1, sleep: z.sleep }), /database connection lost/);
  assert.equal(s.calls.length, 2);
  assert.deepEqual(z.waited, [1], 'only the pause after the first, good pass');
});

test('abortableSleep: waits about the time, returns at once when the signal fires, and at once when it is already set', async () => {
  const t0 = Date.now();
  await abortableSleep(40, new AbortController().signal);
  assert.ok(Date.now() - t0 >= 35, 'waited');
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 20);
  const t1 = Date.now();
  await abortableSleep(30_000, ac.signal);
  assert.ok(Date.now() - t1 < 2000, 'woken by the signal');
  const done = new AbortController();
  done.abort();
  const t2 = Date.now();
  await abortableSleep(30_000, done.signal);
  assert.ok(Date.now() - t2 < 200, 'already aborted');
});

test('abortableSleep leaves nothing behind: no abort listener after it ends by time, no running timer after it ends by the signal', async () => {
  const ac = new AbortController();
  await abortableSleep(1, ac.signal);
  assert.equal(getEventListeners(ac.signal, 'abort').length, 0, 'listener removed when the time is up');
  const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  const before = timers();
  const other = new AbortController();
  const p = abortableSleep(60_000, other.signal);
  assert.equal(timers(), before + 1, 'the sleep runs one timer');
  other.abort();
  await p;
  assert.equal(timers(), before, 'the timer is cleared when the signal ends the sleep');
});

test('the default sleep is the abortable one: a real 60 s interval ends in well under a second on a signal', async () => {
  const ac = new AbortController();
  const s = script([OK()]);
  setTimeout(() => ac.abort(), 30);
  const t0 = Date.now();
  const r = await runLoop({ run: s.run, signal: ac.signal, intervalMs: 60_000 });
  assert.ok(Date.now() - t0 < 2000);
  assert.deepEqual([r.iterations, r.stopped], [1, 'signal']);
});
