/**
 * P7-E1 against a real node and a real PostgreSQL: the outage of 23/12/2026 (the one public RPC node rate limits the host) played again.
 *  - the worker process moves to the next node after the failed pass and ends with exactly the data of the node;
 *  - it says "DEGRADED + why" in the database even when the node refuses the very first call of a pass, and never clears a RESYNC_REQUIRED;
 *  - a fallback that is another chain gets nothing written.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { exitsWithin, runBin, writeManifest } from '../helpers/child.ts';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import type { Rule } from '../helpers/proxy-rpc.ts';
import { assertMatchesNode, mine } from '../helpers/reorg-chain.ts';

let e: Env, manifest: { path: string; cleanup: () => void };
before(async () => {
  e = await setupEnv(19700);
  manifest = writeManifest({ ...e.manifest, pools: [e.manifest.pools[0]] });
});
after(async () => { manifest?.cleanup(); await e?.teardown(); });

const limited: Rule = () => ({ http: { status: 429 } });
const envFor = (url: string, extra: Record<string, string>) => ({ LIQSENTRY_DATABASE_URL: url, LIQSENTRY_MANIFEST: manifest.path, LIQSENTRY_INTERVAL_MS: '100', LIQSENTRY_RATE_LIMIT_RETRIES: '0', ...extra });

test('the first node is rate limited from the start: the next pass reads from the second one, the data equals the node, the first is not asked again', async () => {
  const { db } = await e.fresh();
  const [bad, good] = [await e.proxy(), await e.proxy()];
  bad.setRule(limited);
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_RPC_URL: bad.url, LIQSENTRY_RPC_FALLBACK_URLS: good.url }));
  await c.waitFor((l) => l['event'] === 'pass' && l['caughtUp'] === true);
  assert.equal(c.lines.find((l) => l['event'] === 'start')?.['rpcNodes'], 2);
  const first = c.lines.find((l) => l['event'] === 'pass');
  assert.deepEqual([first?.['status'], first?.['errorClass']], ['DEGRADED', 'rpc_rate_limited']);
  assert.deepEqual(c.lines.filter((l) => l['event'] === 'rpc_switch').map((l) => [l['from'], l['to'], l['of'], l['because']]), [[0, 1, 2, 'rpc_rate_limited']]);
  assert.equal(bad.calls('eth_chainId'), 1, 'one refused call, then the pass ended');
  assert.ok(good.calls('eth_getBlockReceipts') > 0, 'the second node is cross-checked with receipts like the first');
  c.proc.kill('SIGTERM');
  assert.deepEqual(await exitsWithin(c, 5_000), { code: 0, signal: null });
  await assertMatchesNode(e, db);
  assert.ok(!c.output().includes(bad.url) && !c.output().includes(good.url), 'no url in the log');
});

test('limited in the MIDDLE of a catch-up: the committed batches stay, the second node goes on from the checkpoint, the data equals the node', async () => {
  const { db } = await e.fresh();
  await mine(e, 6);
  const [bad, good] = [await e.proxy(), await e.proxy()];
  let logs = 0;
  bad.setRule((r) => (r.method === 'eth_getLogs' && ++logs > 9 ? { http: { status: 429 } } : undefined));
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_RPC_URL: bad.url, LIQSENTRY_RPC_FALLBACK_URLS: good.url, LIQSENTRY_MAX_RANGE: '2' }));
  await c.waitFor((l) => l['event'] === 'pass' && l['caughtUp'] === true);
  const failed = c.lines.find((l) => l['event'] === 'pass' && l['status'] === 'DEGRADED');
  assert.ok(Number(failed?.['batches']) > 0, 'some batches were committed before the limit');
  c.proc.kill('SIGTERM');
  await exitsWithin(c, 5_000);
  await assertMatchesNode(e, db);
});

test('the node refuses the very first call of a pass: the row says DEGRADED + why with a fresh time, and the checkpoint stays', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const before = await e.snapshot(db);
  await db.owner.query("UPDATE indexer.sync_state SET updated_at = now() - interval '1 hour'");
  const p = await e.proxy();
  p.setRule(limited);
  const rpc = e.client(p.url, { rateLimitRetries: 0 });
  const r = await e.run(w, { rpc });
  assert.deepEqual([r.status, r.errorClass], ['DEGRADED', 'rpc_rate_limited']);
  const row = (await e.q(db, 'SELECT status, last_error_class AS err, extract(epoch FROM now() - updated_at)::float8 AS age FROM indexer.sync_state'))[0];
  assert.deepEqual([row?.['status'], row?.['err']], ['DEGRADED', 'rpc_rate_limited']);
  assert.ok(Number(row?.['age']) < 30, `the row is fresh, not an hour old: ${String(row?.['age'])} s`);
  assert.deepEqual(await e.snapshot(db), before, 'no fact, no checkpoint, no revision changed');
  await mine(e, 1);
  assert.equal((await e.run(w)).caughtUp, true);
  assert.deepEqual([(await e.sync(db))?.['status'], (await e.sync(db))?.['err']], ['SYNCING', null], 'the next good pass clears it');
});

test('an outage never clears RESYNC_REQUIRED, and a database without a namespace gets no row', async () => {
  const a = await e.fresh();
  await e.run(a.w);
  await a.w.query("UPDATE indexer.sync_state SET status = 'RESYNC_REQUIRED', last_error_class = 'reorg_too_deep'");
  const p = await e.proxy();
  p.setRule(limited);
  const rpc = e.client(p.url, { rateLimitRetries: 0 });
  await e.run(a.w, { rpc });
  assert.deepEqual({ ...(await e.sync(a.db)), h: undefined }, { status: 'RESYNC_REQUIRED', err: 'reorg_too_deep', h: undefined });
  const b = await e.fresh();
  assert.equal((await e.run(b.w, { rpc })).status, 'DEGRADED');
  assert.equal(await e.num(b.db, 'SELECT count(*)::int AS n FROM indexer.namespaces'), 0);
});

test('a fallback that is ANOTHER chain is refused by the same check as the first node: nothing is written from it', async () => {
  const { db } = await e.fresh();
  const [bad, other] = [await e.proxy(), await e.proxy()];
  bad.setRule(limited);
  other.setRule((r) => (r.method === 'eth_chainId' ? { result: () => '0x1' } : undefined));
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_RPC_URL: bad.url, LIQSENTRY_RPC_FALLBACK_URLS: other.url, LIQSENTRY_MAX_ITERATIONS: '3' }));
  assert.deepEqual(await exitsWithin(c, 20_000), { code: 0, signal: null });
  assert.deepEqual(c.lines.filter((l) => l['event'] === 'pass').map((l) => l['errorClass']), ['rpc_rate_limited', 'chain_id_mismatch', 'rpc_rate_limited']);
  assert.equal(await e.num(db, 'SELECT count(*)::int AS n FROM indexer.blocks'), 0);
});
