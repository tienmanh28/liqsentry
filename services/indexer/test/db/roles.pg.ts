/** P6 G2: the two DB roles. api_reader sees VIEWs only; indexer_writer appends facts and nothing else. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { a20, addBlock, addNamespace, addSwap, h32 } from '../helpers/fixtures.ts';

let pg: PgServer;
let admin: Client;
let db: TestDb;
let reader: Client;
let writer: Client;
let ns: number;
const names = async (kind: 'BASE TABLE' | 'VIEW') =>
  (await db.owner.query<{ n: string }>("SELECT table_name AS n FROM information_schema.tables WHERE table_schema = 'indexer' AND table_type = $1 ORDER BY 1", [kind])).rows.map((r) => r.n);

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  ns = await addNamespace(db.owner);
  await addBlock(db.owner, ns, { hash: 100, height: 10, parent: 99 });
  await addSwap(db.owner, ns, { block: 100, height: 10, logIndex: 0 });
  await db.owner.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns]);
  reader = await db.asRole('api_reader');
  writer = await db.asRole('indexer_writer');
});
after(async () => {
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

test('the schema has the expected tables and views (guards the enumeration below)', async () => {
  const tables = await names('BASE TABLE');
  for (const t of ['blocks', 'raw_logs', 'tx_meta', 'namespaces', 'sync_state', 'schema_migrations', 'swaps', 'liquidity_changes', 'donations', 'pool_inits', 'position_mirrors', 'nft_transfers', 'oracle_rounds']) {
    assert.ok(tables.includes(t), `table ${t}`);
  }
  const views = await names('VIEW');
  for (const v of ['v_blocks', 'v_logs', 'v_tx_meta', 'v_swaps', 'v_sync_state']) assert.ok(views.includes(v), `view ${v}`);
});

test('api_reader can SELECT every view', async () => {
  for (const v of await names('VIEW')) {
    assert.equal(await sqlState(reader.query(`SELECT * FROM indexer.${v} LIMIT 1`)), null, v);
  }
  const r = await reader.query('SELECT amount0::text FROM indexer.v_swaps');
  assert.equal(r.rowCount, 1, 'reader sees the canonical swap through the view');
});

test('api_reader cannot read any base table (raw logs, facts, state, migrations)', async () => {
  for (const t of await names('BASE TABLE')) {
    assert.equal(await sqlState(reader.query(`SELECT 1 FROM indexer.${t} LIMIT 1`)), '42501', `SELECT on ${t}`);
  }
});

test('api_reader cannot INSERT / UPDATE / DELETE / TRUNCATE / DDL anywhere', async () => {
  const all = [...(await names('VIEW')), ...(await names('BASE TABLE'))];
  // authoritative: the catalog says the role holds no write privilege on any relation in the schema
  for (const rel of all) {
    for (const priv of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
      const r = await reader.query<{ p: boolean }>('SELECT has_table_privilege(current_user, $1, $2) AS p', [`indexer.${rel}`, priv]);
      assert.equal(r.rows[0]?.p, false, `${priv} on ${rel}`);
    }
  }
  // and the statements really fail (the exact SQLSTATE differs: 42501 privilege, 55000/428C9 view not updatable)
  for (const rel of all) {
    assert.notEqual(await sqlState(reader.query(`INSERT INTO indexer.${rel} DEFAULT VALUES`)), null, `INSERT ${rel}`);
    assert.notEqual(await sqlState(reader.query(`UPDATE indexer.${rel} SET ns = ns`)), null, `UPDATE ${rel}`);
    assert.notEqual(await sqlState(reader.query(`DELETE FROM indexer.${rel}`)), null, `DELETE ${rel}`);
    assert.notEqual(await sqlState(reader.query(`TRUNCATE indexer.${rel}`)), null, `TRUNCATE ${rel}`);
  }
  assert.equal(await sqlState(reader.query('CREATE TABLE indexer.evil (x INT)')), '42501', 'CREATE in schema');
  assert.equal(await sqlState(reader.query('SELECT indexer.cas_checkpoint($1,NULL,0,10,$2,0)', [ns, h32(100)])), '42501', 'checkpoint function');
});

test('indexer_writer appends facts and may flip only the canonical flag and the status columns', async () => {
  await addBlock(writer, ns, { hash: 101, height: 11, parent: 100 });
  await addSwap(writer, ns, { block: 101, height: 11, logIndex: 0 });
  await writer.query('INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr) VALUES ($1,$2,$3)', [ns, h32(1), a20(1)]);
  assert.equal(await sqlState(writer.query('UPDATE indexer.blocks SET canonical = FALSE WHERE height = 11')), null, 'canonical flip');
  assert.equal(await sqlState(writer.query("UPDATE indexer.sync_state SET status = 'DEGRADED', observed_head = 12, last_error_class = 'rpc_timeout'")), null, 'status columns');
  const ok = await writer.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1,NULL,0,10,$2,0) AS ok', [ns, h32(100)]);
  assert.equal(ok.rows[0]?.ok, true, 'checkpoint through the function');
});

test('indexer_writer cannot rewrite history, move the checkpoint directly, or change the schema', async () => {
  assert.equal(await sqlState(writer.query('UPDATE indexer.swaps SET fee = 1')), '42501', 'UPDATE fact');
  assert.equal(await sqlState(writer.query('DELETE FROM indexer.swaps')), '42501', 'DELETE fact');
  assert.equal(await sqlState(writer.query('DELETE FROM indexer.raw_logs')), '42501', 'DELETE raw log');
  assert.equal(await sqlState(writer.query('DELETE FROM indexer.blocks')), '42501', 'DELETE block');
  assert.equal(await sqlState(writer.query('UPDATE indexer.blocks SET height = 1')), '42501', 'UPDATE block height');
  assert.equal(await sqlState(writer.query('UPDATE indexer.sync_state SET indexed_hash = NULL')), '42501', 'direct checkpoint write');
  assert.equal(await sqlState(writer.query('UPDATE indexer.sync_state SET dataset_revision = 9')), '42501', 'direct revision write');
  assert.equal(await sqlState(writer.query('DELETE FROM indexer.sync_state')), '42501', 'DELETE sync_state');
  assert.equal(await sqlState(writer.query('SELECT 1 FROM indexer.schema_migrations')), '42501', 'schema_migrations');
  assert.equal(await sqlState(writer.query('DROP TABLE indexer.swaps')), '42501', 'DDL');
  assert.equal(await sqlState(writer.query('CREATE TABLE indexer.evil (x INT)')), '42501', 'CREATE in schema');
});
