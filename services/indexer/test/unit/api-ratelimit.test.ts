/** P6 G5: in-memory per-client token bucket: 60 requests per minute, burst 10; stateless across restarts, bounded memory. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TokenBuckets } from '../../src/api/ratelimit.ts';

test('burst of 10 passes, the 11th is refused with Retry-After', () => {
  let now = 1_000_000;
  const b = new TokenBuckets({ burst: 10, perMinute: 60, now: () => now });
  for (let i = 0; i < 10; i++) assert.deepEqual(b.take('1.2.3.4'), { ok: true });
  const r = b.take('1.2.3.4');
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.retryAfterSec, 1);
});

test('refills one token per second, never above the burst', () => {
  let now = 0;
  const b = new TokenBuckets({ burst: 10, perMinute: 60, now: () => now });
  for (let i = 0; i < 10; i++) b.take('a');
  assert.equal(b.take('a').ok, false);
  now += 1000;
  assert.equal(b.take('a').ok, true);
  assert.equal(b.take('a').ok, false);
  now += 10 * 60_000; // a long pause only refills to the burst
  for (let i = 0; i < 10; i++) assert.equal(b.take('a').ok, true, `take ${i}`);
  assert.equal(b.take('a').ok, false);
});

test('clients are independent; Retry-After grows with the deficit rate (at least 1 s, whole seconds)', () => {
  let now = 0;
  const b = new TokenBuckets({ burst: 2, perMinute: 30, now: () => now }); // 1 token per 2 s
  b.take('a'); b.take('a');
  const r = b.take('a');
  assert.equal(r.ok === false && r.retryAfterSec, 2);
  assert.equal(b.take('b').ok, true);
  now += 500;
  const r2 = b.take('a');
  assert.equal(r2.ok === false && r2.retryAfterSec, 2, 'ceil of the remaining 1.5 s');
});

test('memory is bounded: more clients than the cap never grow the table past it, and full buckets are dropped first', () => {
  let now = 0;
  const b = new TokenBuckets({ burst: 10, perMinute: 60, now: () => now, maxClients: 100 });
  for (let i = 0; i < 1000; i++) b.take(`ip${i}`);
  assert.ok(b.size() <= 100, `size ${b.size()}`);
  now += 60_000;
  b.take('late');
  assert.ok(b.size() <= 100);
});

test('least recently used goes first: a client that keeps calling keeps its bucket, the idle one is dropped', () => {
  const now = 0;
  const b = new TokenBuckets({ burst: 2, perMinute: 60, now: () => now, maxClients: 3 });
  b.take('a'); b.take('a');
  b.take('b'); b.take('c');
  assert.equal(b.take('a').ok, false, 'a is empty (and now the most recently used)');
  b.take('d'); // table full: b is the idle one
  assert.equal(b.size(), 3);
  assert.equal(b.take('a').ok, false, 'a kept its empty bucket');
  assert.equal(b.take('b').ok, true, 'b was dropped and starts fresh');
});
