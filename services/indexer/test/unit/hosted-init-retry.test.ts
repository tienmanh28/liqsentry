/**
 * P7-6a A3: the hosted launcher waits out a chain lock held by another worker pass (init-namespace exit 3) for about 5 minutes,
 * with a growing pause capped at 30 s, and logs how long it has waited; every other init failure keeps the old rule (3 tries).
 * Time is virtual here: `sleep` only advances a counter, nothing really waits.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INIT_TRIES, initWithRetry, LOCK_BACKOFF_CAP_MS, LOCK_HELD_EXIT, LOCK_WAIT_BUDGET_MS, lockBackoffMs, type InitAttempt } from '../../src/hosted/init-retry.ts';

/** a scripted init-namespace: the code of each run in turn (the last one repeats), on a virtual clock */
function harness(codes: (number | 'interrupt')[] | ((tMs: number) => number), delayMs = 5_000) {
  let now = 0, runs = 0;
  const sleeps: number[] = [], lines: Record<string, unknown>[] = [];
  const run = async (): Promise<InitAttempt> => {
    const c = typeof codes === 'function' ? codes(now) : codes[Math.min(runs, codes.length - 1)];
    runs++;
    return c === 'interrupt' ? { code: 1, interrupted: true } : { code: c as number, interrupted: false };
  };
  const go = () => initWithRetry({ run, log: (o) => lines.push(o), delayMs, sleep: async (ms) => { sleeps.push(ms); now += ms; } });
  return { go, sleeps, lines, runs: () => runs, now: () => now };
}

test('the constants the Owner fixed: about 5 minutes in all, pauses at most 30 s, 3 tries for the other failures, lock = exit 3', () => {
  assert.equal(LOCK_WAIT_BUDGET_MS, 300_000);
  assert.equal(LOCK_BACKOFF_CAP_MS, 30_000);
  assert.equal(INIT_TRIES, 3);
  assert.equal(LOCK_HELD_EXIT, 3);
  assert.deepEqual([1, 2, 3, 4, 5, 9].map((n) => lockBackoffMs(n, 5_000)), [5_000, 10_000, 20_000, 30_000, 30_000, 30_000]);
});

test('the lock is released after ~40 s: init goes on (ready), each init_retry tells how long it has waited so far', async () => {
  const t0 = Date.now();
  const h = harness((t) => (t < 40_000 ? LOCK_HELD_EXIT : 0));
  assert.equal(await h.go(), 'ready');
  assert.deepEqual(h.sleeps, [5_000, 10_000, 20_000, 30_000]);
  assert.equal(h.runs(), 5);
  const retries = h.lines.filter((l) => l['event'] === 'init_retry');
  assert.deepEqual(retries.map((l) => [l['attempt'], l['inMs'], l['waitedMs'], l['reason']]), [
    [1, 5_000, 0, 'lock_held'], [2, 10_000, 5_000, 'lock_held'], [3, 20_000, 15_000, 'lock_held'], [4, 30_000, 35_000, 'lock_held'],
  ]);
  assert.equal(h.lines.some((l) => l['event'] === 'init_failed'), false);
  assert.ok(Date.now() - t0 < 1_000, 'virtual time only');
});

test('the lock is held for ever: gives up after 5 minutes in all with the old outcome (failed, exit 1) and a clear message', async () => {
  const h = harness([LOCK_HELD_EXIT]);
  assert.equal(await h.go(), 'failed');
  assert.equal(h.now(), LOCK_WAIT_BUDGET_MS, 'exactly the budget, not more');
  assert.ok(h.sleeps.every((ms) => ms > 0 && ms <= LOCK_BACKOFF_CAP_MS), String(h.sleeps));
  assert.ok(h.sleeps.slice(1).every((ms, i) => ms >= (h.sleeps[i] as number) || ms === LOCK_WAIT_BUDGET_MS - h.sleeps.slice(0, i + 1).reduce((a, b) => a + b, 0)), 'growing pauses (the last one may be cut to the budget)');
  assert.ok(h.runs() > INIT_TRIES, 'more than the 3 tries of before');
  const last = h.lines[h.lines.length - 1] as Record<string, unknown>;
  assert.equal(last['event'], 'init_failed');
  assert.equal(last['reason'], 'lock_held');
  assert.equal(last['waitedMs'], LOCK_WAIT_BUDGET_MS);
  assert.equal(last['attempts'], h.runs());
  assert.match(String(last['message']), /still holds the chain lock after 300 s/);
  const retries = h.lines.filter((l) => l['event'] === 'init_retry');
  assert.equal(retries.length, h.runs() - 1);
  assert.equal((retries[retries.length - 1] as Record<string, unknown>)['waitedMs'], LOCK_WAIT_BUDGET_MS - (h.sleeps[h.sleeps.length - 1] as number));
});

test('any other init failure keeps the old rule: 3 tries, stage delay apart, then failed', async () => {
  const h = harness([1], 50);
  assert.equal(await h.go(), 'failed');
  assert.equal(h.runs(), INIT_TRIES);
  assert.deepEqual(h.sleeps, [50, 50]);
  assert.deepEqual(h.lines.filter((l) => l['event'] === 'init_retry').map((l) => [l['attempt'], l['inMs'], l['reason']]), [[1, 50, undefined], [2, 50, undefined]]);
  assert.deepEqual(h.lines[h.lines.length - 1], { event: 'init_failed', attempts: 3 });
});

test('refused (exit 2) stops at once, without any pause; an interrupted run stops at once too', async () => {
  const refused = harness([2]);
  assert.equal(await refused.go(), 'refused');
  assert.deepEqual([refused.runs(), refused.sleeps], [1, []]);
  assert.deepEqual(refused.lines, [{ event: 'init_refused' }]);
  const later = harness([LOCK_HELD_EXIT, LOCK_HELD_EXIT, 2]);
  assert.equal(await later.go(), 'refused', 'refused after a held lock is still refused');
  const stop = harness([LOCK_HELD_EXIT, 'interrupt']);
  assert.equal(await stop.go(), 'interrupted');
  assert.equal(stop.runs(), 2);
});

test('a held lock does not use up the 3 tries of the other failures, and the other failures stay at 3', async () => {
  const h = harness([LOCK_HELD_EXIT, LOCK_HELD_EXIT, 1, LOCK_HELD_EXIT, 1, 1, 0], 5_000);
  assert.equal(await h.go(), 'failed');
  assert.equal(h.runs(), 6, 'the third non-lock failure ends it');
  assert.deepEqual(h.lines[h.lines.length - 1], { event: 'init_failed', attempts: 6 });
});

test('a stage delay of 0 (tests) still uses up the budget: the lock pause never drops to 0', async () => {
  const h = harness([LOCK_HELD_EXIT], 0);
  assert.equal(await h.go(), 'failed');
  assert.equal(h.now(), LOCK_WAIT_BUDGET_MS);
  assert.equal(h.sleeps[0], 1_000);
});
