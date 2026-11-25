/**
 * P6 G4-A1: the worker PROCESS (src/bin/worker.ts) against the real devstack Anvil + real PostgreSQL: it keeps the
 * database equal to the node while the chain grows, stops cleanly (exit 0, nothing half written) on SIGTERM / SIGINT -
 * between passes and in the middle of a catch-up - resumes without a gap, and fails loudly (non-zero) when it cannot go on.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { exitsWithin, runBin, writeManifest, type Child } from '../helpers/child.ts';
import { assertMatchesNode, ensureHeight, head, mine, oracleRound, reorg, reorgReasons } from '../helpers/reorg-chain.ts';
import { laggingNode } from '../helpers/proxy-rpc.ts';

let e: Env, manifest: { path: string; cleanup: () => void };
before(async () => {
  e = await setupEnv(19880);
  manifest = writeManifest({ ...e.manifest, pools: [e.manifest.pools[0]] });
});
after(async () => { manifest?.cleanup(); await e?.teardown(); });

const envFor = (url: string, extra: Record<string, string> = {}) => ({ LIQSENTRY_DATABASE_URL: url, LIQSENTRY_MANIFEST: manifest.path, LIQSENTRY_INTERVAL_MS: '100', ...extra });
const heightOf = async (db: Parameters<Env['sync']>[0]) => BigInt(String((await e.sync(db))?.['h'] ?? -1));
async function until(f: () => Promise<boolean>, ms = 20_000): Promise<void> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 50))) if (await f()) return;
  throw new Error('condition not reached');
}
const noSecret = (c: Child, url: string) => assert.ok(!c.output().includes(decodeURIComponent(new URL(url).password)), 'the database password is never printed');

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  test(`${sig} while it waits between passes: exit 0 at once, database == node, and it does not write after it is gone`, async () => {
    const { db } = await e.fresh();
    const url = db.urlFor('indexer_writer');
    const c = runBin('worker.ts', [], envFor(url));
    await c.waitFor((l) => l['event'] === 'pass' && l['caughtUp'] === true);
    await mine(e, 3);
    await oracleRound(e, 7001n);
    await until(async () => (await heightOf(db)) === (await head(e)));
    c.proc.kill(sig);
    assert.deepEqual(await exitsWithin(c, 5000), { code: 0, signal: null });
    assert.ok(c.lines.some((l) => l['event'] === 'signal' && l['signal'] === sig));
    assert.ok(c.lines.some((l) => l['event'] === 'stop' && l['reason'] === 'signal'));
    await assertMatchesNode(e, db);
    const frozen = await heightOf(db);
    await mine(e, 2);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(await heightOf(db), frozen, 'a stopped worker writes nothing');
    noSecret(c, url);
  });
}

test('SIGTERM in the MIDDLE of a catch-up (one block per batch): exit 0, what is stored is a consistent prefix; the next process resumes and ends equal to the node', async () => {
  const { db } = await e.fresh();
  const url = db.urlFor('indexer_writer');
  const c = runBin('worker.ts', [], envFor(url, { LIQSENTRY_MAX_RANGE: '1' }));
  await c.waitFor((l) => l['event'] === 'start');
  await until(async () => (await heightOf(db)) >= e.dep + 2n);
  c.proc.kill('SIGTERM');
  assert.deepEqual(await exitsWithin(c, 8000), { code: 0, signal: null });
  await assertMatchesNode(e, db, { atHead: false });
  const second = runBin('worker.ts', [], envFor(url, { LIQSENTRY_MAX_ITERATIONS: '1' }));
  assert.deepEqual(await exitsWithin(second, 30_000), { code: 0, signal: null }, second.output());
  await assertMatchesNode(e, db);
});

test('LIQSENTRY_MAX_ITERATIONS: it stops by itself after that many passes, exit 0, one line per pass', async () => {
  const { db } = await e.fresh();
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_MAX_ITERATIONS: '2' }));
  assert.deepEqual(await exitsWithin(c, 30_000), { code: 0, signal: null }, c.output());
  assert.equal(c.lines.filter((l) => l['event'] === 'pass').length, 2);
  assert.deepEqual(c.lines.at(-1), { ...c.lines.at(-1), event: 'stop', reason: 'max_iterations', iterations: 2 });
  await assertMatchesNode(e, db);
});

test('the database connection is cut under it: the process does not limp on - it exits non-zero (a supervisor restarts it)', async () => {
  const { db } = await e.fresh();
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer')));
  await c.waitFor((l) => l['event'] === 'pass');
  await e.q(db, `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'liqsentry-indexer' AND datname = '${db.name}'`);
  const { code, signal } = await exitsWithin(c, 10_000);
  assert.equal(signal, null);
  assert.equal(code, 1);
});

test('bad configuration: exit 2 with a clear message, nothing connected; the secret never appears', async () => {
  const url = 'postgres://indexer_writer:s3cr3t-pw@127.0.0.1:1/none';
  for (const [env, msg] of [
    [{}, /LIQSENTRY_DATABASE_URL is required/],
    [{ LIQSENTRY_DATABASE_URL: url }, /LIQSENTRY_MANIFEST is required/],
    [{ LIQSENTRY_DATABASE_URL: url, LIQSENTRY_MANIFEST: manifest.path, LIQSENTRY_MAX_RANGE: 'abc' }, /LIQSENTRY_MAX_RANGE: integer/],
    [{ LIQSENTRY_DATABASE_URL: url, LIQSENTRY_MANIFEST: '/nonexistent/manifest.json' }, /LIQSENTRY_MANIFEST: cannot read/],
    [{ LIQSENTRY_DATABASE_URL: url, LIQSENTRY_MANIFEST: manifest.path }, /database: cannot connect/],
  ] as const) {
    const c = runBin('worker.ts', [], env);
    assert.equal((await exitsWithin(c, 15_000)).code, 2, JSON.stringify(env));
    assert.match(c.output(), msg);
    assert.ok(!c.output().includes('s3cr3t-pw'));
  }
});

type Filter = { fromBlock: string; toBlock: string };
const spans = (requests: unknown[][]) => requests.map((p) => Number(BigInt((p[0] as Filter).toBlock) - BigInt((p[0] as Filter).fromBlock)) + 1);

test('the tuning variables reach the worker: LIQSENTRY_MAX_RANGE (blocks per batch) and LIQSENTRY_MAX_LOG_RANGE (blocks per eth_getLogs call), seen on the wire through LIQSENTRY_RPC_URL', async () => {
  for (const [vars, limit] of [[{ LIQSENTRY_MAX_RANGE: '3' }, 3], [{ LIQSENTRY_MAX_RANGE: '12', LIQSENTRY_MAX_LOG_RANGE: '2' }, 2]] as const) {
    const { db } = await e.fresh();
    const proxy = await e.proxy();
    const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { ...vars, LIQSENTRY_RPC_URL: proxy.url, LIQSENTRY_MAX_ITERATIONS: '40' }));
    await until(async () => (await heightOf(db)) === (await head(e)));
    c.proc.kill('SIGTERM');
    assert.deepEqual(await exitsWithin(c, 8000), { code: 0, signal: null });
    const seen = spans(proxy.requests('eth_getLogs'));
    assert.ok(seen.length > 3, 'it read in pieces');
    assert.equal(Math.max(...seen), limit, `${JSON.stringify(vars)}: pieces as wide as allowed, none wider`);
    await assertMatchesNode(e, db);
  }
});

test('LIQSENTRY_WINDOW reaches the repair: a reorg deeper than the window (3 > 2) -> RESYNC_REQUIRED reorg_too_deep from the process', async () => {
  await ensureHeight(e, 12);
  const { db } = await e.fresh();
  const url = db.urlFor('indexer_writer');
  const first = runBin('worker.ts', [], envFor(url, { LIQSENTRY_MAX_ITERATIONS: '1' }));
  assert.equal((await exitsWithin(first, 30_000)).code, 0, first.output());
  await reorg(e, 3, 9300n);
  const c = runBin('worker.ts', [], envFor(url, { LIQSENTRY_MAX_ITERATIONS: '1', LIQSENTRY_WINDOW: '2' }));
  assert.equal((await exitsWithin(c, 30_000)).code, 0, c.output());
  const pass = c.lines.find((l) => l['event'] === 'pass');
  assert.deepEqual([pass?.['status'], pass?.['errorClass']], ['RESYNC_REQUIRED', 'reorg_too_deep']);
  const same = runBin('worker.ts', [], envFor(url, { LIQSENTRY_MAX_ITERATIONS: '1' }));
  await exitsWithin(same, 30_000);
  assert.equal(same.lines.find((l) => l['event'] === 'pass')?.['errorClass'], 'resync_pending', 'the state persists: only the operator tool clears it');
});

test('an unexpected error inside the loop (the role may not write): a fatal line, exit 1 (not 0, not the usage code 2)', async () => {
  const { db } = await e.fresh();
  const c = runBin('worker.ts', [], envFor(db.urlFor('api_reader'), { LIQSENTRY_MAX_ITERATIONS: '1' }));
  const { code } = await exitsWithin(c, 30_000);
  assert.equal(code, 1, c.output());
  assert.ok(c.lines.some((l) => l['event'] === 'fatal'), c.output());
});

// ---- P6 G4-FIX: the new tuning variables reach the process ---------------------------------------------------------------

test('LIQSENTRY_NODE_BEHIND_POLLS (2) and the worker state live in the process: the 2nd "node behind" poll in a row on 31337 rewinds (reason head_regressed), the 1st only waits', async () => {
  await ensureHeight(e, 12);
  const { db } = await e.fresh();
  const proxy = await e.proxy();
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_RPC_URL: proxy.url, LIQSENTRY_NODE_BEHIND_POLLS: '2' }));
  await c.waitFor((l) => l['event'] === 'pass' && l['caughtUp'] === true);
  const top = await head(e);
  proxy.setRule(laggingNode(() => top, () => 3n));
  await until(async () => (await reorgReasons(e, db)).length > 0);
  c.proc.kill('SIGTERM');
  assert.deepEqual(await exitsWithin(c, 8000), { code: 0, signal: null });
  assert.deepEqual((await reorgReasons(e, db)).map((r) => r['reason']), ['head_regressed']);
  const passes = c.lines.filter((l) => l['event'] === 'pass' && l['errorClass'] === 'node_behind');
  assert.equal(passes.length, 1, 'exactly one waiting pass, then the rewind on the 2nd poll');
});

test('LIQSENTRY_RATE_LIMIT_RETRIES (1) reaches the RPC client: a rate-limited eth_getLogs is asked 2 times, never bisected, the pass is DEGRADED rpc_rate_limited', async () => {
  const { db } = await e.fresh();
  const proxy = await e.proxy();
  proxy.setRule((r) => (r.method === 'eth_getLogs' ? { http: { status: 429, headers: { 'retry-after': '0' } } } : undefined));
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_RPC_URL: proxy.url, LIQSENTRY_RATE_LIMIT_RETRIES: '1', LIQSENTRY_MAX_ITERATIONS: '1' }));
  assert.equal((await exitsWithin(c, 30_000)).code, 0, c.output());
  const pass = c.lines.find((l) => l['event'] === 'pass');
  assert.deepEqual([pass?.['status'], pass?.['errorClass']], ['DEGRADED', 'rpc_rate_limited']);
  assert.equal(proxy.calls('eth_getLogs'), 2);
});

test('bad new variables: LIQSENTRY_NODE_BEHIND_POLLS 0 and LIQSENTRY_RATE_LIMIT_RETRIES abc / 21 are usage errors (exit 2)', async () => {
  for (const extra of [{ LIQSENTRY_NODE_BEHIND_POLLS: '0' }, { LIQSENTRY_RATE_LIMIT_RETRIES: 'abc' }, { LIQSENTRY_RATE_LIMIT_RETRIES: '21' }]) {
    const c = runBin('worker.ts', [], { LIQSENTRY_DATABASE_URL: 'postgres://u:pw@127.0.0.1:1/none', LIQSENTRY_MANIFEST: manifest.path, ...extra });
    assert.equal((await exitsWithin(c, 15_000)).code, 2, JSON.stringify(extra));
    assert.match(c.output(), /LIQSENTRY_(NODE_BEHIND_POLLS|RATE_LIMIT_RETRIES): integer/);
  }
});

test('G4F-R-01d: SIGTERM while the worker waits out a rate limit (Retry-After 30 s): exit 0 within 5 s, no error line, nothing written', async () => {
  const { db } = await e.fresh();
  const p = await e.proxy();
  p.setRule(() => ({ http: { status: 429, headers: { 'retry-after': '30' } } }));
  const c = runBin('worker.ts', [], envFor(db.urlFor('indexer_writer'), { LIQSENTRY_RPC_URL: p.url }));
  await c.waitFor((l) => l['event'] === 'start');
  await until(async () => p.calls('eth_chainId') + p.calls('eth_blockNumber') >= 1);
  const t0 = Date.now();
  c.proc.kill('SIGTERM');
  assert.deepEqual(await exitsWithin(c, 5000), { code: 0, signal: null });
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(c.lines.some((l) => l['event'] === 'stop' && l['reason'] === 'signal'), c.output());
  assert.ok(!c.lines.some((l) => l['event'] === 'fatal'));
  assert.equal(await e.num(db, 'SELECT count(*) AS n FROM indexer.blocks'), 0);
});
