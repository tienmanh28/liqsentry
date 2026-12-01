/**
 * P6 G5: the whole read side as real processes: the worker (writer role) fills PostgreSQL from a real Anvil, the API process (api_reader role,
 * no RPC URL, no key in its environment) serves it. Checks the answers against the node and the database while the chain grows and reorgs,
 * that a stopped worker shows as not READY (never as lag 0), that the API cannot change anything, and that both stop cleanly with no secret in their output.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { exitsWithin, runBin, writeManifest, type Child } from '../helpers/child.ts';
import { head, mine, oracleRound, reorg } from '../helpers/reorg-chain.ts';

let e: Env, manifest: { path: string; cleanup: () => void };
before(async () => {
  e = await setupEnv(19920);
  manifest = writeManifest({ ...e.manifest, pools: [e.manifest.pools[0]] });
});
after(async () => { manifest?.cleanup(); await e?.teardown(); });

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const until = async (f: () => Promise<boolean>, ms = 20_000): Promise<void> => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 50))) if (await f()) return;
  throw new Error('condition not reached');
};
/** the pool with the most swaps (the devstack activity trades in a pool, the TradeGuard pool has few or none) */
const busiest = async (db: Parameters<Env['num']>[0]): Promise<string> => String((await e.q(db, 'SELECT pool_id FROM indexer.v_swaps GROUP BY pool_id ORDER BY count(*) DESC, pool_id LIMIT 1'))[0]?.['pool_id']);

async function stack(extra: Record<string, string> = {}) {
  const { db } = await e.fresh();
  const worker = runBin('worker.ts', [], { LIQSENTRY_DATABASE_URL: db.urlFor('indexer_writer'), LIQSENTRY_MANIFEST: manifest.path, LIQSENTRY_INTERVAL_MS: '100' });
  await worker.waitFor((l) => l['event'] === 'pass' && l['caughtUp'] === true);
  // the API gets a database URL and nothing else: no RPC URL, no manifest, no key
  const api = runBin('api.ts', [], { LIQSENTRY_API_DATABASE_URL: db.urlFor('api_reader'), LIQSENTRY_API_PORT: '0', LIQSENTRY_API_RATE_PER_MIN: '6000', LIQSENTRY_API_BURST: '500', ...extra });
  const port = Number((await api.waitFor((l) => l['event'] === 'start'))['port']);
  const get = async (path: string): Promise<{ status: number; body: Body }> => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`);
    return { status: r.status, body: (await r.json()) as Body };
  };
  const sync = async (): Promise<Body> => (await get('/v1/sync')).body;
  const scope = async (): Promise<string> => `chainId=31337&deploymentId=${(await sync())['meta'].deploymentId}`;
  return { db, worker, api, get, sync, scope, port };
}
const noSecrets = (c: Child, db: { urlFor: (r: 'indexer_writer' | 'api_reader') => string }): void => {
  for (const role of ['indexer_writer', 'api_reader'] as const) assert.ok(!c.output().includes(decodeURIComponent(new URL(db.urlFor(role)).password)), `the ${role} password is never printed`);
};

test('the API follows the node: as-of = the node head when caught up; swaps equal the database and activity pages add up to the whole; new blocks show up', async () => {
  const s = await stack();
  try {
    await until(async () => (await s.sync())['meta']?.asOf?.number === String(await head(e)));
    const m = (await s.sync())['meta'];
    assert.deepEqual([m.syncStatus, m.worker.lagBlocks, m.chainId, m.coverage], ['READY', '0', '31337', 'completeThroughAsOf']);
    const q = await s.scope();
    const pools = (await s.get(`/v1/pools?${q}`)).body['data'];
    assert.deepEqual(pools.map((p: Body) => p['poolId']).sort(), e.cfg.pools.map((p) => p.poolId).sort(), 'exactly the pools of the manifest');
    const POOL = await busiest(s.db);
    const want = await e.num(s.db, `SELECT count(*) AS n FROM indexer.v_swaps WHERE pool_id = '${POOL}'`);
    assert.ok(want >= 1, 'the devstack activity has a swap in the busiest pool');
    const swaps = (await s.get(`/v1/pools/${POOL}/swaps?${q}`)).body['data'];
    assert.equal(swaps.length, want, 'the swaps route shows exactly the swaps the database holds');
    // one page of everything, then the same read two at a time: every item exactly once, in the same order
    const all = (await s.get(`/v1/activity?${q}&limit=100`)).body;
    assert.equal(all['page'].nextCursor ?? null, null);
    assert.ok(all['data'].length >= 3, 'enough activity to need several pages');
    const paged: unknown[] = [];
    let cursor = '';
    for (let i = 0; i < 100; i++) {
      const r = (await s.get(`/v1/activity?${q}&limit=2${cursor}`)).body;
      paged.push(...r['data']);
      if (r['page'].nextCursor === null || r['page'].nextCursor === undefined) break;
      cursor = `&cursor=${r['page'].nextCursor}`;
    }
    assert.deepEqual(paged, all['data']);
    const before = BigInt((await s.sync())['meta'].asOf.number);
    await mine(e, 2);
    await oracleRound(e, 9101n);
    await until(async () => BigInt((await s.sync())['meta'].asOf.number) === (await head(e)));
    assert.ok(BigInt((await s.sync())['meta'].asOf.number) > before);
  } finally { s.worker.proc.kill('SIGKILL'); s.api.proc.kill('SIGKILL'); }
});

test('after a real reorg an old cursor is 409 STALE_CURSOR; the first page works again and shows the new revision', async () => {
  const s = await stack();
  try {
    const q = await s.scope();
    await until(async () => (await s.sync())['meta']?.asOf?.number === String(await head(e)));
    const first = (await s.get(`/v1/activity?${q}&limit=1`)).body;
    const cursor = first['page'].nextCursor as string;
    assert.ok(cursor, 'more than one activity item, so there is a next page');
    const rev0 = first['meta'].datasetRevision;
    await reorg(e, 1, 9102n);
    await until(async () => (await s.sync())['meta'].datasetRevision !== rev0);
    await until(async () => (await s.sync())['meta']?.asOf?.number === String(await head(e)));
    const old = await s.get(`/v1/activity?${q}&limit=1&cursor=${cursor}`);
    assert.deepEqual([old.status, old.body['error'].code], [409, 'STALE_CURSOR']);
    const again = await s.get(`/v1/activity?${q}&limit=1`);
    assert.deepEqual([again.status, again.body['meta'].datasetRevision === rev0], [200, false]);
  } finally { s.worker.proc.kill('SIGKILL'); s.api.proc.kill('SIGKILL'); }
});

test('a worker that stopped while the chain moved on is shown as not READY (STALE, lag never faked as 0); the data is still served, read as of the old block', async () => {
  const s = await stack({ LIQSENTRY_API_STALE_AFTER_S: '1' });
  try {
    await until(async () => (await s.sync())['meta']?.asOf?.number === String(await head(e)));
    const q = await s.scope();
    s.worker.proc.kill('SIGTERM');
    assert.deepEqual(await exitsWithin(s.worker, 8000), { code: 0, signal: null });
    await mine(e, 3);
    await until(async () => (await s.sync())['meta'].syncStatus === 'STALE', 10_000);
    const m = (await s.get(`/v1/pools?${q}`)).body['meta'];
    assert.equal(m.syncStatus, 'STALE');
    assert.notEqual(m.worker.lagBlocks, '0');
    assert.ok(BigInt(m.asOf.number) < (await head(e)), 'as-of is the old block, not the node head');
  } finally { s.worker.proc.kill('SIGKILL'); s.api.proc.kill('SIGKILL'); }
});

test('the API process changes nothing, stops on SIGTERM and SIGINT with exit 0, and prints no password', async () => {
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    const s = await stack();
    try {
      const q = await s.scope();
      await until(async () => (await s.sync())['meta']?.asOf?.number === String(await head(e)));
      const POOL = await busiest(s.db);
      const hooked = ((await s.get(`/v1/pools?${q}`)).body['data'] as Body[]).find((p) => p['hooked'] === true)?.['poolId'] as string;
      assert.ok(hooked, 'the TradeGuard pool is in the manifest');
      s.worker.proc.kill('SIGTERM');
      await exitsWithin(s.worker, 8000);
      const digest = async () => (await e.snapshot(s.db));
      const before = JSON.stringify(await digest());
      for (const p of ['/v1/health', '/v1/sync', `/v1/pools?${q}`, `/v1/pools/${POOL}/swaps?${q}`, `/v1/pools/${hooked}/guard?${q}`, `/v1/activity?${q}`]) assert.equal((await s.get(p)).status, 200, p);
      assert.equal((await fetch(`http://127.0.0.1:${s.port}/v1/pools?${q}`, { method: 'DELETE' })).status, 405);
      assert.equal(JSON.stringify(await digest()), before, 'serving requests changed no row');
      s.api.proc.kill(sig);
      assert.deepEqual(await exitsWithin(s.api, 5000), { code: 0, signal: null });
      assert.ok(s.api.lines.some((l) => l['event'] === 'signal' && l['signal'] === sig));
      assert.ok(s.api.lines.some((l) => l['event'] === 'stop'));
      noSecrets(s.api, s.db);
      noSecrets(s.worker, s.db);
      await assert.rejects(fetch(`http://127.0.0.1:${s.port}/v1/health`), 'the port is closed after the stop');
    } finally { s.worker.proc.kill('SIGKILL'); s.api.proc.kill('SIGKILL'); }
  }
});

test('startup problems are loud and clean: no database URL is exit 2; a wrong password still starts but says database down and answers 503 NOT_READY', async () => {
  const none = runBin('api.ts', [], {});
  assert.deepEqual(await exitsWithin(none, 5000), { code: 2, signal: null });
  assert.ok(none.lines.some((l) => l['event'] === 'fatal'));
  const { db } = await e.fresh();
  const bad = new URL(db.urlFor('api_reader'));
  bad.password = 'not-the-password';
  const api = runBin('api.ts', [], { LIQSENTRY_API_DATABASE_URL: bad.toString(), LIQSENTRY_API_PORT: '0' });
  try {
    const start = await api.waitFor((l) => l['event'] === 'start');
    assert.equal(start['database'], 'down');
    const r = await fetch(`http://127.0.0.1:${start['port']}/v1/sync`);
    assert.equal(r.status, 503);
    assert.equal(((await r.json()) as Body)['error'].code, 'NOT_READY');
    assert.ok(!api.output().includes('not-the-password'));
  } finally { api.proc.kill('SIGKILL'); }
});
