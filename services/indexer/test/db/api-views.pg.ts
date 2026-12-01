/**
 * P6 G5: the read-model views the API needs on top of G2's (migration 0012): v_positions, v_volume, v_activity and
 * salt_to_token_id(). Same discipline as roles.pg.ts: api_reader gets SELECT on views only.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { saltFromTokenId } from '../../src/ingest/token-id.ts';
import { D0, D1, LOCKER, P1, PM, ROUTER, U1, U2, ZERO, seedWorld, tx, type World } from '../helpers/api-seed.ts';

let pg: PgServer;
let admin: Client;
let db: TestDb;
let reader: Client;
let w: World;

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  w = await seedWorld(db.owner);
  reader = await db.asRole('api_reader');
});
after(async () => {
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const rows = async (sql: string, p: unknown[] = []) => (await reader.query(sql, p)).rows as Record<string, unknown>[];

test('salt_to_token_id agrees with the TypeScript helper on the edges of uint256', async () => {
  const ids = [0n, 1n, 255n, 2n ** 32n - 1n, 2n ** 32n, 2n ** 63n, 2n ** 64n, 2n ** 128n + 12345n, 2n ** 255n, 2n ** 256n - 1n];
  for (const id of ids) {
    const r = await db.owner.query('SELECT indexer.salt_to_token_id($1)::text AS t', [saltFromTokenId(id)]);
    assert.equal((r.rows[0] as { t: string }).t, id.toString(), `id ${id}`);
  }
});

test('v_positions: one row per tokenId, liquidity only from PositionManager events, latest owner, burned flag', async () => {
  const r = await rows('SELECT token_id::text, pool_id, tick_lower, tick_upper, liquidity::text, owner, burned FROM indexer.v_positions ORDER BY token_id');
  assert.deepEqual(r, [
    { token_id: '7', pool_id: P1, tick_lower: -60, tick_upper: 60, liquidity: '600', owner: U2, burned: false }, // +1000 -400; the router's +999 is not token 7
    { token_id: '8', pool_id: null, tick_lower: null, tick_upper: null, liquidity: null, owner: U2, burned: false }, // seen only through Transfers (two in one block)
    { token_id: '9', pool_id: P1, tick_lower: -120, tick_upper: 120, liquidity: '0', owner: ZERO, burned: true },
  ]);
});

test('v_volume: gross absolute amounts per pool and UTC day, canonical blocks of the active namespace only', async () => {
  const r = await rows('SELECT pool_id, day_start::text, swap_count::int AS n, volume0::text, volume1::text FROM indexer.v_volume ORDER BY day_start');
  assert.deepEqual(r, [
    { pool_id: P1, day_start: String(D0), n: 2, volume0: '110', volume1: '220' },
    { pool_id: P1, day_start: String(D1), n: 1, volume0: '50', volume1: '40' }, // the orphan (7777) and the staging swap (31337) are absent
  ]);
});

test('v_activity: every event kind with actors, tx sender, tokenId and no orphan / foreign rows', async () => {
  const all = await rows('SELECT kind, count(*)::int AS n FROM indexer.v_activity GROUP BY kind ORDER BY kind');
  assert.deepEqual(all, [
    { kind: 'donate', n: 1 }, { kind: 'initialize', n: 1 }, { kind: 'modify_liquidity', n: 5 }, { kind: 'modify_position', n: 1 }, { kind: 'swap', n: 3 }, { kind: 'transfer', n: 6 },
  ]);
  const swap = (await rows("SELECT event_sender, tx_from, token_id, locker, amount0::text FROM indexer.v_activity WHERE kind = 'swap' AND height = 3 AND log_index = 0"))[0];
  assert.deepEqual(swap, { event_sender: ROUTER, tx_from: U1, token_id: null, locker: null, amount0: '-100' });
  const mod = await rows("SELECT height, event_sender, token_id::text FROM indexer.v_activity WHERE kind = 'modify_liquidity' AND height IN (5, 6) ORDER BY height, log_index");
  assert.deepEqual(mod, [
    { height: '5', event_sender: PM, token_id: '7' }, { height: '5', event_sender: PM, token_id: '9' }, { height: '5', event_sender: PM, token_id: '9' },
    { height: '6', event_sender: ROUTER, token_id: null }, // sender is not the PositionManager: salt is not a tokenId
  ]);
  const mirror = (await rows("SELECT locker, token_id::text, tx_from FROM indexer.v_activity WHERE kind = 'modify_position'"))[0];
  assert.deepEqual(mirror, { locker: LOCKER, token_id: '7', tx_from: U1 });
  const xfer = (await rows("SELECT from_addr, to_addr, token_id::text FROM indexer.v_activity WHERE kind = 'transfer' AND height = 4"))[0];
  assert.deepEqual(xfer, { from_addr: U1, to_addr: U2, token_id: '7' });
  const t4 = await rows('SELECT kind FROM indexer.v_activity WHERE tx_hash = $1', [tx(4)]);
  assert.equal(t4.length, 1, 'the orphan occurrence of the same tx hash is not listed');
});

test('the new views and the function follow the G2 role rules', async () => {
  for (const v of ['v_positions', 'v_volume', 'v_activity']) {
    assert.equal(await sqlState(reader.query(`SELECT * FROM indexer.${v} LIMIT 1`)), null, `SELECT ${v}`);
    for (const priv of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
      assert.equal((await reader.query('SELECT has_table_privilege(current_user, $1, $2) AS p', [`indexer.${v}`, priv])).rows[0]?.p, false, `${priv} ${v}`);
    }
  }
  // the one function it may run is the pure salt_to_token_id (a view checks EXECUTE against the caller); the writer-only ones stay closed
  const fns = await db.owner.query<{ n: string; ok: boolean }>("SELECT p.proname AS n, has_function_privilege('api_reader', p.oid, 'EXECUTE') AS ok FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'indexer' AND p.prorettype <> 'trigger'::regtype");
  assert.deepEqual(fns.rows.filter((f) => f.ok).map((f) => f.n), ['salt_to_token_id'], 'EXECUTE for api_reader');
  const pub = await db.owner.query<{ n: string }>("SELECT p.proname AS n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'indexer' AND p.prorettype <> 'trigger'::regtype AND (p.proacl IS NULL OR p.proacl::text ~ '(^\\{|,)=')");
  assert.deepEqual(pub.rows, [], 'no function of the schema is executable by PUBLIC');
  const opt = await db.owner.query<{ n: string; o: string[] | null }>("SELECT c.relname AS n, c.reloptions AS o FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'indexer' AND c.relname IN ('v_positions', 'v_volume', 'v_activity')");
  assert.equal(opt.rows.length, 3);
  for (const o of opt.rows) assert.ok(o.o?.includes('security_barrier=true'), `${o.n} is a security_barrier view`);
  assert.ok(fns.rows.some((f) => f.n === 'cas_checkpoint' && !f.ok) && fns.rows.some((f) => f.n === 'retire_namespace' && !f.ok), 'writer-only functions are enumerated and closed');
  assert.equal((await reader.query('SELECT indexer.salt_to_token_id($1)::text AS t', [saltFromTokenId(255n)])).rows[0]?.t, '255', 'pure function works');
  // catalog: across EVERY relation of the schema the only privilege api_reader holds is SELECT, and only on views
  const rel = await db.owner.query<{ n: string; k: string; sel: boolean; other: boolean }>(
    `SELECT c.relname AS n, c.relkind AS k, has_table_privilege('api_reader', c.oid, 'SELECT') AS sel,
            (has_table_privilege('api_reader', c.oid, 'INSERT') OR has_table_privilege('api_reader', c.oid, 'UPDATE') OR has_table_privilege('api_reader', c.oid, 'DELETE')
             OR has_table_privilege('api_reader', c.oid, 'TRUNCATE') OR has_table_privilege('api_reader', c.oid, 'REFERENCES') OR has_table_privilege('api_reader', c.oid, 'TRIGGER')) AS other
       FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'indexer' AND c.relkind IN ('r', 'v', 'm', 'p')`);
  assert.ok(rel.rows.filter((r) => r.k === 'v').length >= 18 && rel.rows.some((r) => r.k === 'r'), 'relations enumerated');
  for (const r of rel.rows) {
    assert.equal(r.other, false, `no write privilege on ${r.n}`);
    assert.equal(r.sel, r.k === 'v', `SELECT only on views: ${r.n} (${r.k})`);
  }
});

test('a namespace that is not active is invisible through the new views', async () => {
  await db.owner.query("UPDATE indexer.namespaces SET status = 'retired', retired_at = now(), retire_reason = 'test' WHERE id = $1", [w.ns]);
  try {
    for (const v of ['v_positions', 'v_volume', 'v_activity']) assert.equal((await rows(`SELECT 1 FROM indexer.${v}`)).length, 0, v);
  } finally {
    // retired is terminal by design: nothing to restore, this is the last test touching the shared world
  }
});
