/**
 * P6 G4-A2: eth_getLogs range bisect. A fake node (proxy in front of the REAL devstack Anvil) refuses ranges that are
 * too wide / answers too many results; the worker must split the block range in half, per filter, until the node
 * accepts, and still store exactly what one straight run stores: no duplicate (overlapping halves) and no gap
 * (a lost half). `maxLogRange` caps the span up front (no rejected call at all).
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import type { Rule } from '../helpers/proxy-rpc.ts';

let e: Env;
before(async () => { e = await setupEnv(19850); });
after(async () => { await e?.teardown(); });

type Filter = { address: unknown; fromBlock: string; toBlock: string };
const span = (f: Filter) => Number(BigInt(f.toBlock) - BigInt(f.fromBlock)) + 1;
const filterOf = (r: { params: unknown[] }) => r.params[0] as Filter;
const tooWide = (limit: number, message: string, code = -32000, only?: (f: Filter) => boolean): Rule => (r) =>
  (r.method === 'eth_getLogs' && span(filterOf(r)) > limit && (only?.(filterOf(r)) ?? true) ? { error: { code, message } } : undefined);

/** Per filter (address), the ACCEPTED ranges (span <= limit), sorted: they must tile [from..to] exactly. */
function tiles(requests: unknown[][], limit: number) {
  const by = new Map<string, [bigint, bigint][]>();
  for (const [f] of requests as [Filter][]) {
    if (span(f) > limit) continue;
    const k = JSON.stringify(f.address);
    by.set(k, [...(by.get(k) ?? []), [BigInt(f.fromBlock), BigInt(f.toBlock)]]);
  }
  return [...by.values()].map((v) => v.sort((a, b) => Number(a[0] - b[0])));
}
function assertTiling(t: [bigint, bigint][][], from: bigint, to: bigint, what: string) {
  assert.equal(t.length, 3, `${what}: three filters`);
  for (const ranges of t) {
    let next = from;
    for (const [a, b] of ranges) { assert.equal(a, next, `${what}: no gap and no overlap before ${a}`); next = b + 1n; }
    assert.equal(next, to + 1n, `${what}: covers up to the end`);
  }
}
const same = async (db: Awaited<ReturnType<Env['fresh']>>['db']) => assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap, 'same data as one straight run');

for (const [name, message, code, limit] of [
  ['block range', 'query exceeds max block range 3', -32000, 3],
  ['result count', 'query returned more than 10000 results', -32005, 5],
  ['response size', 'Log response size exceeded. You can make eth_getLogs requests with up to a 2K block range', -32602, 7],
  ['results limit exceeded', 'query results limit exceeded', -32005, 1], // a bare "limit exceeded" is a RATE limit since G4F-R-01a (test_replaced on purpose); naming the results keeps it a size refusal
  ['code only, unknown wording', 'upstream said no', -32005, 4],
] as const) {
  test(`node refuses spans > ${limit} (${name}): bisect gives the same data as a straight run, ranges tile the batch exactly`, async () => {
    const { db, w } = await e.fresh();
    const proxy = await e.proxy();
    proxy.setRule(tooWide(limit, message, code));
    const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10 });
    assert.deepEqual([res.status, res.caughtUp], ['SYNCING', true], res.message);
    await same(db);
    const reqs = proxy.requests('eth_getLogs');
    assert.ok(reqs.some((p) => span(p[0] as Filter) > limit), 'the node did refuse something');
    assertTiling(tiles(reqs, limit), e.dep, BigInt((await e.sync(db))?.['h'] as string), name);
  });
}

test('bisect is a halving, not a crawl: refusing everything above 8 blocks costs O(log) refused calls per filter and batch', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  proxy.setRule(tooWide(8, 'query exceeds max block range 8'));
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 32 });
  assert.equal(res.status, 'SYNCING', res.message);
  await same(db);
  const reqs = proxy.requests('eth_getLogs').map((p) => span(p[0] as Filter));
  const refused = reqs.filter((s) => s > 8);
  // 32 -> 16 -> 8: each refused batch of 32 refuses 1 + 2 = 3 calls per filter (never one call per block)
  assert.ok(refused.length <= 3 * 3 * res.batches, `refused ${refused.length} calls in ${res.batches} batches`);
  assert.ok(Math.max(...reqs.filter((s) => s <= 8)) === 8, 'halves are as big as the node allows (32 -> 16 -> 8), not smaller');
});

test('only one filter is refused (the oracle one): that filter alone is split, the others stay whole', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  const oracle = JSON.stringify(e.cfg.oracles);
  proxy.setRule(tooWide(2, 'query exceeds max block range 2', -32000, (f) => JSON.stringify(f.address) === oracle));
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10 });
  assert.equal(res.status, 'SYNCING', res.message);
  await same(db);
  const other = proxy.requests('eth_getLogs').filter((p) => JSON.stringify((p[0] as Filter).address) !== oracle);
  assert.equal(other.length, 2 * res.batches, 'pool manager / position manager asked once per batch');
});

test('a node that refuses even ONE block cannot be helped: DEGRADED rpc_error, nothing written, healed later = same data', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  proxy.setRule(tooWide(0, 'query exceeds max block range 0'));
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10 });
  assert.deepEqual([res.status, res.errorClass], ['DEGRADED', 'rpc_error']);
  assert.equal(await e.num(db, 'SELECT count(*) AS n FROM indexer.blocks'), 0, 'nothing written');
  const ones = proxy.requests('eth_getLogs').filter((p) => span(p[0] as Filter) === 1).length;
  assert.ok(ones >= 1, 'it did split down to one block before giving up');
  proxy.setRule(null);
  const again = await e.run(w, { rpc: e.client(proxy.url) });
  assert.equal(again.status, 'SYNCING');
  await same(db);
});

test('an error that is NOT about the range is not bisected (method not found, invalid params): one call, DEGRADED rpc_error', async () => {
  for (const [message, code] of [['the method eth_getLogs does not exist/is not available', -32601], ['invalid argument 0: json: cannot unmarshal', -32602]] as const) {
    const { w } = await e.fresh();
    const proxy = await e.proxy();
    proxy.setRule((r) => (r.method === 'eth_getLogs' ? { error: { code, message } } : undefined));
    const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10 });
    assert.deepEqual([res.status, res.errorClass], ['DEGRADED', 'rpc_error'], message);
    assert.equal(proxy.calls('eth_getLogs'), 1, `${message}: asked once, not split`);
  }
});

test('maxLogRange caps the span up front: no call is wider than the cap, no refused call at all, same data', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10, maxLogRange: 4 });
  assert.equal(res.status, 'SYNCING', res.message);
  await same(db);
  const reqs = proxy.requests('eth_getLogs');
  assert.ok(reqs.length > 3 * res.batches, 'batches were cut into several calls');
  assert.ok(reqs.every((p) => span(p[0] as Filter) <= 4), 'no call wider than the cap');
  assertTiling(tiles(reqs, 4), e.dep, BigInt((await e.sync(db))?.['h'] as string), 'cap');
});

test('a span exactly equal to the cap is allowed whole (8 -> 4 + 4), not split further', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 8, maxLogRange: 4 });
  assert.equal(res.status, 'SYNCING', res.message);
  await same(db);
  assert.equal(Math.max(...proxy.requests('eth_getLogs').map((p) => span(p[0] as Filter))), 4, 'halves as wide as the cap, not narrower');
});

test('the cap and a stricter node combine: the smaller of the two wins, still the same data', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  proxy.setRule(tooWide(3, 'query exceeds max block range 3'));
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10, maxLogRange: 6 });
  assert.equal(res.status, 'SYNCING', res.message);
  await same(db);
  assert.ok(proxy.requests('eth_getLogs').every((p) => span(p[0] as Filter) <= 6));
});

test('the node goes away in the MIDDLE of a bisect: DEGRADED rpc_unavailable, no half batch, the next run gives the same data', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  let n = 0;
  proxy.setRule((r) => {
    if (r.method !== 'eth_getLogs') return undefined;
    if (span(filterOf(r)) > 3) return { error: { code: -32000, message: 'query exceeds max block range 3' } };
    return ++n >= 3 ? { fault: 'status500' } : undefined;
  });
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 10 });
  assert.deepEqual([res.status, res.errorClass], ['DEGRADED', 'rpc_unavailable']);
  assert.equal(await e.num(db, 'SELECT count(*) AS n FROM indexer.blocks'), 0, 'a batch is all or nothing');
  proxy.setRule(null);
  await e.run(w, { rpc: e.client(proxy.url) });
  await same(db);
});
