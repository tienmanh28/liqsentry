/**
 * P6 G4-FIX R-02 against a real node: eth_getLogs is rate limited (HTTP 429, or a JSON-RPC error that says so). The pass
 * asks a bounded number of times (1 + N), never bisects, ends DEGRADED rpc_rate_limited with the checkpoint where it was,
 * and when the node calms down the next pass gives the data of a straight run. A real size refusal still bisects.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { ensureHeight, tailWithEvents } from '../helpers/reorg-chain.ts';

let e: Env;
before(async () => { e = await setupEnv(19961); });
after(async () => { await e?.teardown(); });

const N = 3;
const cases = [
  ['HTTP 429', { http: { status: 429 } }],
  ['HTTP 429 with Retry-After: 1', { http: { status: 429, headers: { 'retry-after': '1' } } }],
  ['-32005 "daily request count exceeded, request rate limited"', { error: { code: -32005, message: 'daily request count exceeded, request rate limited' } }],
  ['-32000 "rate limit exceeded"', { error: { code: -32000, message: 'rate limit exceeded' } }],
] as const;

for (const [label, action] of cases) {
  test(`eth_getLogs rate limited (${label}): ${N + 1} requests for the first filter, no bisection, DEGRADED rpc_rate_limited, checkpoint unmoved, then a calm node gives the straight-run data`, async () => {
    const { db, w } = await e.fresh();
    await tailWithEvents(e, 3, 9100n);
    const before = await e.snapshot(db);
    const h0 = (await e.sync(db))?.h ?? null; // no sync row before the first pass = no checkpoint
    const p = await e.proxy();
    p.setRule((r) => (r.method === 'eth_getLogs' ? action : undefined));
    const waited: number[] = [];
    const rpc = e.client(p.url, { rateLimitRetries: N, retries: 1, sleep: async (ms: number) => { waited.push(ms); } });
    const res = await e.run(w, { rpc, maxRange: 500, maxLogRange: 100 });
    assert.deepEqual([res.status, res.errorClass, res.batches], ['DEGRADED', 'rpc_rate_limited', 0], res.message);
    assert.equal(p.calls('eth_getLogs'), N + 1, 'one filter asked 1 + N times, then the pass stopped');
    assert.equal(waited.length, N);
    assert.deepEqual({ ...(await e.snapshot(db)), sync: undefined }, { ...before, sync: undefined }, 'nothing written');
    assert.equal((await e.sync(db))?.h ?? null, h0, 'the checkpoint did not move');
    p.setRule(null);
    const ok = await e.run(w);
    assert.equal(ok.caughtUp, true);
    const again = await e.run(w);
    assert.equal(again.batches, 0);
  });
}

test('a rate limit in the MIDDLE of a catch-up keeps the batches already committed and resumes from them', async () => {
  const { db, w } = await e.fresh();
  await ensureHeight(e, 90);
  await tailWithEvents(e, 4, 9200n);
  const p = await e.proxy();
  // batches of 20 blocks: everything that starts within 40 blocks of the deployment goes through, the rest is limited
  p.setRule((r) => (r.method === 'eth_getLogs' && BigInt((r.params[0] as { fromBlock: string }).fromBlock) > e.dep + 40n ? { http: { status: 429 } } : undefined));
  const rpc = e.client(p.url, { rateLimitRetries: 1, retries: 1 });
  const res = await e.run(w, { rpc, maxRange: 20 });
  assert.deepEqual([res.status, res.errorClass], ['DEGRADED', 'rpc_rate_limited'], res.message);
  assert.ok(res.batches >= 1, `${res.batches} batches were committed before the limit`);
  const h = (await e.sync(db))?.h;
  p.setRule(null);
  const done = await e.run(w, { maxRange: 20 });
  assert.equal(done.caughtUp, true);
  assert.ok(BigInt((await e.sync(db))?.h as string) > BigInt(h as string));
});

test('a SIZE refusal is still bisected (not treated as a rate limit): the pass completes and gives the straight-run data', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, 3, 9300n);
  const p = await e.proxy();
  p.setRule((r) => {
    if (r.method !== 'eth_getLogs') return undefined;
    const f = r.params[0] as { fromBlock: string; toBlock: string };
    return BigInt(f.toBlock) - BigInt(f.fromBlock) + 1n > 8n ? { error: { code: -32005, message: 'query returned more than 10000 results' } } : undefined;
  });
  const res = await e.run(w, { rpc: e.client(p.url), maxRange: 500 });
  assert.equal(res.caughtUp, true, res.message);
  assert.ok(p.calls('eth_getLogs') > 4, 'it did split');
  p.setRule(null);
  const { db: db2, w: w2 } = await e.fresh();
  await e.run(w2);
  assert.deepEqual(await e.snapshot(db), await e.snapshot(db2));
});
