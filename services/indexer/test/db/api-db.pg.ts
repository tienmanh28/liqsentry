/**
 * P6 G5: the API's one door to the database. One request = one REPEATABLE READ READ ONLY snapshot taken as api_reader;
 * the sync row, the scope checks and the cursor checks are evaluated inside that same snapshot. A slow or broken
 * database is a retryable 503 (NOT_READY), never a hang and never a crash.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { ApiDb, type Snapshot } from '../../src/api/db.ts';
import { ApiError } from '../../src/api/errors.ts';
import { encodeCursor, type CursorBody } from '../../src/api/cursor.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, type TestDb } from '../helpers/db-fixture.ts';
import { addBlock, h32 } from '../helpers/fixtures.ts';
import { seedSwap, seedWorld, setSync, type World } from '../helpers/api-seed.ts';

let pg: PgServer;
let admin: Client;
let db: TestDb;
let w: World;
const dbs: ApiDb[] = [];

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  w = await seedWorld(db.owner);
  await setSync(db.owner, w.ns, { height: 6, rev: 3, observed: 6 });
});
after(async () => {
  for (const d of dbs) await d.close().catch(() => undefined);
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const open = (o: Partial<Parameters<typeof ApiDb.open>[0]> = {}, url = db.urlFor('api_reader')): ApiDb => {
  const d = ApiDb.open({ url, chainId: 31337n, confirmations: 0n, staleAfterS: 60, statementTimeoutMs: 3_000, connectTimeoutMs: 2_000, poolSize: 5, ...o });
  dbs.push(d);
  return d;
};
const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
    return 'none';
  } catch (e) {
    return e instanceof ApiError ? e.code : `raw:${(e as Error).message}`;
  }
};
const nSwaps = async (s: Snapshot): Promise<number> => Number((await s.q('SELECT count(*)::int AS n FROM indexer.v_swaps'))[0]?.['n']);

test('a snapshot is REPEATABLE READ and READ ONLY, taken as api_reader, with the sync row and scope of the active namespace', async () => {
  const d = open();
  await d.withSnapshot(async (s) => {
    assert.equal((await s.q('SHOW transaction_isolation'))[0]?.['transaction_isolation'], 'repeatable read');
    assert.equal((await s.q('SHOW transaction_read_only'))[0]?.['transaction_read_only'], 'on');
    assert.equal((await s.q('SELECT current_user AS u'))[0]?.['u'], 'api_reader');
    const set = (await s.q("SELECT current_setting('statement_timeout') AS st, current_setting('idle_in_transaction_session_timeout') AS it, current_setting('application_name') AS an"))[0];
    assert.deepEqual(set, { st: '3s', it: '15s', an: 'liqsentry-api' });
    assert.equal(s.chainId, '31337');
    assert.match(s.deploymentId, /^d-[0-9a-f]{8}$/);
    assert.equal(s.deploymentId, 'd-a1b2c3d4');
    assert.deepEqual([s.row.ns, s.row.status, s.row.indexedHeight, s.row.indexedHash, s.row.datasetRevision, s.row.observedHead], [w.ns, 'SYNCING', '6', h32(6), '3', '6']);
    assert.deepEqual(s.asOf, { height: 6n, hash: h32(6) });
    assert.equal(s.cls.syncStatus, 'READY');
    assert.ok(s.row.ageSeconds >= 0 && s.row.ageSeconds < 30, 'age is measured by the database clock');
    assert.equal(s.row.updatedAt, new Date(s.row.updatedAt).toISOString());
  });
});

test('the whole request reads one snapshot: a commit in the middle changes nothing it sees; the next request sees it', async () => {
  const d = open();
  const seen = await d.withSnapshot(async (s) => {
    const before = await nSwaps(s);
    await addBlock(db.owner, w.ns, { hash: 7, height: 7, parent: 6, time: 1 });
    await seedSwap(db.owner, w.ns, { height: 7, logIndex: 0, tx: 20 }, { a0: '1', a1: '-1' });
    return [before, await nSwaps(s), s.row.indexedHeight];
  });
  assert.deepEqual([seen[0], seen[1], seen[2]], [3, 3, '6']);
  assert.equal(await d.withSnapshot(nSwaps), 4);
  await db.owner.query('UPDATE indexer.blocks SET canonical = false WHERE ns = $1 AND height = 7', [w.ns]); // leave the world as it was
});

test('the transaction is closed after the callback, on success and on failure: connections are not leaked (7 failures through a pool of 2)', async () => {
  const d = open({ poolSize: 2 });
  for (let i = 0; i < 7; i++) assert.equal(await code(d.withSnapshot(() => Promise.reject(new Error('boom')))), 'raw:boom');
  for (let i = 0; i < 7; i++) assert.equal(await d.withSnapshot(async () => i), i);
  const open2 = await db.owner.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename = 'api_reader' AND state = 'idle in transaction'");
  assert.equal((open2.rows[0] as { n: number }).n, 0);
});

test('a statement that runs past the timeout is a retryable NOT_READY, fast, and the pool keeps working', async () => {
  const d = open({ statementTimeoutMs: 300 });
  const t0 = Date.now();
  const c = await code(d.withSnapshot((s) => s.q('SELECT pg_sleep(5)')));
  assert.equal(c, 'NOT_READY');
  assert.ok(Date.now() - t0 < 2_500, `took ${Date.now() - t0} ms`);
  assert.equal(await d.withSnapshot(nSwaps), 3, 'the next request works');
});

test('a database that is down is NOT_READY within the connect timeout, not a hang and not a crash', async () => {
  const dead = open({ connectTimeoutMs: 500 }, 'postgres://api_reader:x@127.0.0.1:1/none');
  const t0 = Date.now();
  assert.equal(await code(dead.withSnapshot(async () => 1)), 'NOT_READY');
  assert.ok(Date.now() - t0 < 3_000);
});

test('a bug in a query (SQL error) is NOT a NOT_READY: it surfaces as a raw error for the INTERNAL path', async () => {
  const d = open();
  const c = await code(d.withSnapshot((s) => s.q('SELECT nope FROM indexer.v_swaps')));
  assert.match(c, /^raw:/);
});

test('a chain with no active namespace is NOT_READY (the role passwords are cluster-wide, so another empty database cannot be opened beside this one)', async () => {
  assert.equal(await code(open({ chainId: 1n }).withSnapshot(async () => 1)), 'NOT_READY');
});

test('checkScope: chainId and deploymentId must be the served ones; the error names the field, never the value', async () => {
  const d = open();
  await d.withSnapshot(async (s) => {
    s.checkScope({ chainId: '31337', deploymentId: s.deploymentId });
    for (const [bad, field] of [[{ chainId: '1', deploymentId: s.deploymentId }, 'chainId'], [{ chainId: '31337', deploymentId: 'd-ffffffff' }, 'deploymentId']] as const) {
      let thrown: unknown = null;
      try {
        s.checkScope(bad);
      } catch (e) {
        thrown = e;
      }
      assert.ok(thrown instanceof ApiError, `must throw (${String(thrown)} ${field})`);
      assert.deepEqual([thrown.code, thrown.details], ['SCOPE_MISMATCH', { field, reason: 'mismatch' }]);
      assert.ok(!thrown.message.includes('d-ffffffff'), 'the offending value is not echoed');
    }
  });
});

test('checkCursor: same revision + canonical as-of block passes; another revision, an orphaned or unknown as-of block, or one from the future is STALE_CURSOR', async () => {
  const d = open();
  await addBlock(db.owner, w.ns, { hash: 0x77, height: 7, parent: 6 }); // canonical, but above the checkpoint (6): the worker has not reached it for this snapshot
  const cur = (o: Partial<CursorBody> = {}): CursorBody => ({ v: 1, ns: String(w.ns), scopeDigest: 'a'.repeat(16), rev: '3', asOfHeight: '4', asOfHash: h32(4), last: [3, 0, 0], ...o });
  await d.withSnapshot(async (s) => {
    await s.checkCursor(cur());
    await s.checkCursor(cur({ asOfHeight: '6', asOfHash: h32(6) }));
    for (const [why, c] of [
      ['revision', cur({ rev: '2' })], ['orphan', cur({ asOfHash: h32(0x44) })], ['unknown', cur({ asOfHash: h32(0x99) })],
      ['wrong height for the hash', cur({ asOfHeight: '5' })], ['future (unknown block)', cur({ asOfHeight: '7', asOfHash: h32(7) })],
      ['one block above the checkpoint, canonical and known', cur({ asOfHeight: '7', asOfHash: h32(0x77) })],
    ] as const) assert.equal(await code(s.checkCursor(c)), 'STALE_CURSOR', why);
    assert.equal(typeof encodeCursor(cur()), 'string');
  });
});

test('twelve concurrent requests through a pool of 5 all complete and each sees consistent data', async () => {
  const d = open({ poolSize: 5 });
  const out = await Promise.all(Array.from({ length: 12 }, () => d.withSnapshot(async (s) => [await nSwaps(s), await nSwaps(s), s.row.indexedHeight])));
  for (const o of out) assert.deepEqual(o, [3, 3, '6']);
});

test('worker states reach the snapshot: node_behind, a stopped worker and RESYNC_REQUIRED', async () => {
  const d = open();
  await setSync(db.owner, w.ns, { status: 'DEGRADED', err: 'node_behind', observed: 2 });
  assert.equal(await d.withSnapshot(async (s) => s.cls.syncStatus), 'WAITING_FOR_NODE');
  await setSync(db.owner, w.ns, { ageSeconds: 3_600 });
  assert.equal(await d.withSnapshot(async (s) => [s.cls.syncStatus, s.cls.stale].join()), 'STALE,true');
  await setSync(db.owner, w.ns, { status: 'RESYNC_REQUIRED', err: 'reorg_too_deep' });
  assert.equal(await d.withSnapshot(async (s) => s.cls.syncStatus), 'RESYNC_REQUIRED');
});

test('requireAsOf: the checkpoint when it can be served; RESYNC_REQUIRED (503) when the index must be rebuilt; NOT_READY when nothing is indexed yet', async () => {
  const d = open();
  const ask = () => d.withSnapshot(async (s) => s.requireAsOf());
  await setSync(db.owner, w.ns, { height: 5 });
  assert.deepEqual(await ask(), { height: 5n, hash: h32(5) });
  await setSync(db.owner, w.ns, { status: 'RESYNC_REQUIRED', err: 'reorg_too_deep' });
  assert.equal(await code(ask()), 'RESYNC_REQUIRED');
  await setSync(db.owner, w.ns, { height: null, observed: null });
  assert.equal(await code(ask()), 'NOT_READY');
  await setSync(db.owner, w.ns, { status: 'BLOCKED_CONFIG', err: 'config_chain_mismatch', height: 6 });
  assert.deepEqual(await ask(), { height: 6n, hash: h32(6) }, 'BLOCKED_CONFIG still serves the data that is there');
  await setSync(db.owner, w.ns, { height: 4, hash: 0x44 }); // the checkpoint block was orphaned: nothing may be served from it
  assert.equal(await code(ask()), 'NOT_READY');
  assert.equal(await d.withSnapshot(async (s) => [s.cls.syncStatus, s.cls.serving].join()), 'DEGRADED,false');
  await setSync(db.owner, w.ns, { height: 6, rev: 3 });
});

const backends = async (): Promise<number> => Number(((await db.owner.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename = 'api_reader'")).rows[0] as { n: number }).n);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const closeAll = async (): Promise<void> => {
  await Promise.all(dbs.splice(0).map((d) => d.close().catch(() => undefined)));
};

test('the pool never opens more connections than configured, and a request that cannot get one within the connect timeout is NOT_READY (back-pressure, no queue without end)', async () => {
  await closeAll(); // only this test's pools may hold sessions of api_reader
  const d = open({ poolSize: 3 });
  let peak = 0;
  const hold = () => d.withSnapshot(async (s) => { await s.q('SELECT pg_sleep(0.4)'); peak = Math.max(peak, await backends()); });
  await Promise.all(Array.from({ length: 8 }, hold));
  assert.ok(peak >= 2 && peak <= 3, `peak ${peak}`);
  const one = open({ poolSize: 1, connectTimeoutMs: 300 });
  const slow = one.withSnapshot((s) => s.q('SELECT pg_sleep(1.2)'));
  await sleep(100);
  const t0 = Date.now();
  assert.equal(await code(one.withSnapshot(async () => 1)), 'NOT_READY');
  assert.ok(Date.now() - t0 < 1_000, `waited ${Date.now() - t0} ms`);
  await slow;
});

test('a connection killed under a request: NOT_READY once, the dead connection is not reused, and an idle connection that dies does not crash the process', async () => {
  await closeAll();
  const d = open({ poolSize: 1 });
  const killed = d.withSnapshot(async (s) => {
    const pid = (await s.q('SELECT pg_backend_pid() AS p'))[0]?.['p'];
    await db.owner.query('SELECT pg_terminate_backend($1)', [pid]);
    await sleep(100);
    return s.q('SELECT 1');
  });
  assert.equal(await code(killed), 'NOT_READY');
  assert.equal(await d.withSnapshot(async () => 'alive'), 'alive', 'the next request gets a healthy connection');
  await db.owner.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = 'api_reader' AND state = 'idle'"); // kills the idle one in the pool
  await sleep(300); // an unhandled 'error' event on the pool would end this process here
  assert.equal(await d.withSnapshot(async () => 'again'), 'again');
});
