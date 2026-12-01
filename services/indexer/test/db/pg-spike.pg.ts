/**
 * P6 G1 point 3: PostgreSQL 17 (Docker, 127.0.0.1) reachable from Node via `pg`; a test database
 * is created and dropped inside the test; a session advisory lock lets exactly one writer in.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { escapeIdentifier, type Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';

const LOCK_KEY = 0x4c51_5336; // fixed indexer writer lock id for the spike
let pg: PgServer;
let admin: Client;
const db = `lsq_spike_${randomBytes(4).toString('hex')}`;

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
});
after(async () => {
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

test('server is PostgreSQL 17 and only listens where we bound it', async () => {
  const v = await admin.query<{ server_version_num: string }>('SHOW server_version_num');
  assert.equal(Math.floor(Number(v.rows[0]?.server_version_num) / 10000), 17);
  assert.equal(pg.config.host, '127.0.0.1');
});

test('create and drop a throwaway database; NUMERIC(78,0) keeps uint256/int256 exact', async () => {
  await admin.query(`CREATE DATABASE ${escapeIdentifier(db)}`);
  const c = await connect({ ...pg.config, database: db }, 'p6-numeric');
  try {
    await c.query('CREATE TABLE t (v NUMERIC(78,0) NOT NULL)');
    const vals = [(1n << 256n) - 1n, -(1n << 255n), 0n];
    for (const v of vals) await c.query('INSERT INTO t VALUES ($1::numeric)', [v.toString()]);
    const r = await c.query<{ v: string }>('SELECT v::text AS v FROM t ORDER BY v');
    assert.deepEqual(r.rows.map((x) => BigInt(x.v)), [...vals].sort((a, b) => (a < b ? -1 : 1)));
  } finally {
    await c.end();
  }
  await admin.query(`DROP DATABASE ${escapeIdentifier(db)}`);
  const left = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
  assert.equal(left.rowCount, 0, 'test database dropped');
});

test('advisory lock: one writer at a time; the lock is released when the holder disconnects', async () => {
  await admin.query('CREATE TABLE IF NOT EXISTS writer_log (who TEXT NOT NULL)');
  const a = await connect(pg.config, 'p6-writer-a');
  const b = await connect(pg.config, 'p6-writer-b');
  // Guarded write: inserts only if this session holds the writer lock.
  const guardedWrite = (c: Client, who: string) =>
    c.query("INSERT INTO writer_log SELECT $1 WHERE EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND objid = $2 AND granted)", [who, LOCK_KEY]);
  const tryLock = async (c: Client) => (await c.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY])).rows[0]?.ok;
  try {
    assert.equal(await tryLock(a), true, 'A acquires');
    assert.equal(await tryLock(b), false, 'B is refused while A holds it');
    assert.equal((await guardedWrite(a, 'A')).rowCount, 1);
    assert.equal((await guardedWrite(b, 'B')).rowCount, 0, 'B cannot write');
    await a.end(); // crash/exit of the holder releases a session lock
    assert.equal(await tryLock(b), true, 'B takes over after A is gone');
    assert.equal((await guardedWrite(b, 'B')).rowCount, 1);
    const rows = await admin.query<{ who: string }>('SELECT who FROM writer_log');
    assert.deepEqual(rows.rows.map((r) => r.who), ['A', 'B']);
  } finally {
    await a.end().catch(() => undefined);
    await b.end();
  }
});
