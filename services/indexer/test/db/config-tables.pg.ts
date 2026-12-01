/**
 * P6 G3-B: `pools` and `indexed_contracts` (the manifest as stored per namespace). They are
 * configuration facts: append-only, a duplicate key with the same content is a no-op, with
 * different content it is LQ001 (never overwritten). api_reader reads only through v_* views.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { a20, addNamespace, h32 } from '../helpers/fixtures.ts';

let pg: PgServer;
let admin: Client;
let db: TestDb;
let writer: Client;
let reader: Client;
let ns: number;

const POOL = 'INSERT INTO indexer.pools (ns, pool_id, currency0, currency1, fee, tick_spacing, hooks, oracle, max_dev_bps, max_age_s, hooked) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)';
const pool = (o: Partial<Record<string, unknown>> = {}) => {
  const p = { id: h32(5), c0: a20(1), c1: a20(2), fee: 3000, ts: 60, hooks: a20(0), oracle: null, dev: null, age: null, hooked: false, ...o };
  return [ns, p.id, p.c0, p.c1, p.fee, p.ts, p.hooks, p.oracle, p.dev, p.age, p.hooked];
};
const CONTRACT = 'INSERT INTO indexer.indexed_contracts (ns, role, address, start_block, code_digest) VALUES ($1,$2,$3,$4,$5)';

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  ns = await addNamespace(db.owner);
  writer = await db.asRole('indexer_writer');
  reader = await db.asRole('api_reader');
});
after(async () => {
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

test('writer inserts pools and indexed_contracts; api_reader reads only the views', async () => {
  await writer.query(POOL, pool());
  await writer.query(POOL, pool({ id: h32(6), hooks: a20(9), oracle: a20(10), dev: 200, age: 3600, hooked: true }));
  await writer.query(CONTRACT, [ns, 'pool_manager', a20(20), 1, h32(77)]);
  assert.equal((await reader.query('SELECT * FROM indexer.v_pools')).rowCount, 2);
  assert.equal((await reader.query('SELECT * FROM indexer.v_indexed_contracts')).rowCount, 1);
  for (const t of ['pools', 'indexed_contracts']) {
    assert.equal(await sqlState(reader.query(`SELECT 1 FROM indexer.${t}`)), '42501', `reader on ${t}`);
    assert.equal(await sqlState(reader.query(`INSERT INTO indexer.${t} DEFAULT VALUES`)), '42501', `reader insert ${t}`);
  }
});

test('duplicate key: same content is a silent no-op, different content is LQ001', async () => {
  const count = async () => (await db.owner.query<{ n: number }>('SELECT count(*)::int AS n FROM indexer.pools')).rows[0]?.n;
  const before = await count();
  assert.equal(await sqlState(writer.query(POOL, pool())), null);
  assert.equal(await count(), before);
  assert.equal(await sqlState(writer.query(POOL, pool({ fee: 500 }))), 'LQ001');
  const upsert = POOL + ' ON CONFLICT (ns, pool_id) DO UPDATE SET fee = EXCLUDED.fee';
  assert.equal(await sqlState(db.owner.query(upsert, pool({ fee: 500 }))), 'LQ001', 'ON CONFLICT DO UPDATE cannot overwrite (even for the owner)');
  assert.equal(await sqlState(writer.query(upsert, pool({ fee: 500 }))), '42501', 'the writer has no UPDATE privilege for it');
  assert.equal(await sqlState(writer.query(CONTRACT, [ns, 'pool_manager', a20(20), 1, h32(77)])), null);
  assert.equal(await sqlState(writer.query(CONTRACT, [ns, 'pool_manager', a20(20), 2, h32(77)])), 'LQ001');
  assert.equal(await sqlState(writer.query(CONTRACT, [ns, 'pool_manager', a20(20), 1, h32(78)])), 'LQ001');
  assert.equal((await db.owner.query<{ fee: number }>('SELECT fee FROM indexer.pools WHERE pool_id = $1', [h32(5)])).rows[0]?.fee, 3000);
});

test('append-only: UPDATE and DELETE are LQ002 even for the table owner; the writer has no such privilege', async () => {
  for (const [t, set] of [['pools', 'fee = 1'], ['indexed_contracts', 'start_block = 9']] as const) {
    assert.equal(await sqlState(db.owner.query(`UPDATE indexer.${t} SET ${set}`)), 'LQ002', `update ${t}`);
    assert.equal(await sqlState(db.owner.query(`DELETE FROM indexer.${t}`)), 'LQ002', `delete ${t}`);
    assert.equal(await sqlState(writer.query(`UPDATE indexer.${t} SET ${set}`)), '42501', `writer update ${t}`);
    assert.equal(await sqlState(writer.query(`DELETE FROM indexer.${t}`)), '42501', `writer delete ${t}`);
  }
});

test('value checks: sorted currencies, positive tick spacing, hook pool needs oracle + limits, known roles', async () => {
  const bad = async (o: Partial<Record<string, unknown>>, why: string) =>
    assert.equal(await sqlState(db.owner.query(POOL, pool({ id: h32(90 + Math.floor(Math.random() * 1e6)), ...o }))), '23514', why);
  await bad({ c0: a20(2), c1: a20(1) }, 'currency0 < currency1');
  await bad({ c0: a20(1), c1: a20(1) }, 'currencies differ');
  await bad({ ts: 0 }, 'tick spacing > 0');
  await bad({ hooked: true, hooks: a20(9) }, 'hooked without oracle');
  await bad({ hooked: true, oracle: a20(10), dev: 100, age: 10 }, 'hooked with the zero hook address');
  await bad({ oracle: a20(10) }, 'oracle without hooked');
  await bad({ hooks: a20(9), dev: 100 }, 'limits without hooked');
  await bad({ hooked: true, hooks: a20(9), oracle: a20(10), dev: 0, age: 10 }, 'max_dev_bps > 0');
  await bad({ hooked: true, hooks: a20(9), oracle: a20(10), dev: 10001, age: 10 }, 'max_dev_bps <= 10000');
  await bad({ hooked: true, hooks: a20(9), oracle: a20(10), dev: 100, age: 0 }, 'max_age_s > 0');
  assert.equal(await sqlState(db.owner.query(CONTRACT, [ns, 'router', a20(21), 1, h32(1)])), '23514', 'unknown role');
  assert.equal(await sqlState(db.owner.query(CONTRACT, [ns, 'mock_oracle', a20(22), -1, h32(1)])), '23514', 'start_block >= 0');
  assert.equal(await sqlState(db.owner.query(POOL, pool({ id: h32(3) }).map((v, i) => (i === 0 ? 424242 : v)))), '23503', 'unknown namespace');
});

test('every table has a grant decision: tables of this gate follow the no-default-privilege rule', async () => {
  const r = await db.owner.query<{ g: string; t: string; p: string }>(
    `SELECT grantee AS g, table_name AS t, privilege_type AS p FROM information_schema.role_table_grants
      WHERE table_schema = 'indexer' AND table_name IN ('pools', 'indexed_contracts') AND grantee IN ('PUBLIC', 'api_reader', 'indexer_writer') ORDER BY 1, 2, 3`,
  );
  assert.deepEqual(r.rows.map((x) => `${x.g}:${x.t}:${x.p}`), ['indexer_writer:indexed_contracts:INSERT', 'indexer_writer:indexed_contracts:SELECT', 'indexer_writer:pools:INSERT', 'indexer_writer:pools:SELECT']);
});
