/**
 * P6 G4-A1: the worker PROCESS (src/bin/worker.ts) against the real devstack Anvil + real PostgreSQL: it keeps the
 * database equal to the node while the chain grows, stops cleanly (exit 0, nothing half written) on SIGTERM / SIGINT -
 * between passes and in the middle of a catch-up - resumes without a gap, and fails loudly (non-zero) when it cannot go on.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { exitsWithin, runBin, writeManifest, type Child } from '../helpers/child.ts';
import { assertMatchesNode, head, mine, oracleRound } from '../helpers/reorg-chain.ts';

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
