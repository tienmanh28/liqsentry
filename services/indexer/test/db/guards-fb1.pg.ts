/**
 * P6 FB-1 (review B1): defence-in-depth guards of migration 0013, each on its own fresh database.
 *  B1-02  cas_checkpoint(): same revision never moves the checkpoint down (LQ004), the target block is canonical (LQ005),
 *         the namespace is active (LQ006); a reorg (revision + 1) may still move it down.
 *  B1-03  indexer_writer may INSERT only the ns column of sync_state: a new row always starts with no checkpoint, revision 0
 *         and the default status; the worker's own path (INSERT (ns) ... ON CONFLICT DO NOTHING) still works.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { addBlock, addNamespace, h32 } from '../helpers/fixtures.ts';

let pg: PgServer;
let admin: Client;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
});
after(async () => {
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

/** active namespace, canonical chain 10..13 (hash = height * 10), an ORPHAN at height 14, the writer's sync_state row */
async function world(): Promise<{ db: TestDb; ns: number; w: Client }> {
  const db = await createDb(pg, admin);
  const ns = await addNamespace(db.owner);
  for (let h = 10; h <= 13; h++) await addBlock(db.owner, ns, { hash: h * 10, height: h, parent: (h - 1) * 10 });
  await addBlock(db.owner, ns, { hash: 141, height: 14, parent: 130, canonical: false });
  const w = await db.asRole('indexer_writer');
  await w.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns]);
  return { db, ns, w };
}
const casOf = (w: Client, ns: number) => (expectHash: number | null, expectRev: number, height: number, hash: number, rev: number) =>
  w.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1,$2,$3,$4,$5,$6) AS ok', [ns, expectHash === null ? null : h32(expectHash), expectRev, height, h32(hash), rev]).then((r) => r.rows[0]?.ok);
const stateOf = async (db: TestDb, ns: number) =>
  (await db.owner.query<{ h: string | null; r: string }>('SELECT indexed_height::text AS h, dataset_revision::text AS r FROM indexer.sync_state WHERE ns = $1', [ns])).rows[0];

test('B1-02 cas_checkpoint: same revision never moves the checkpoint down (LQ004); the same block again is an idempotent TRUE', async () => {
  const { db, ns, w } = await world();
  try {
    const cas = casOf(w, ns);
    assert.equal(await cas(null, 0, 13, 130, 0), true);
    assert.equal(await sqlState(cas(130, 0, 11, 110, 0)), 'LQ004', 'backwards with the same revision');
    assert.deepEqual(await stateOf(db, ns), { h: '13', r: '0' }, 'refused: nothing moved');
    assert.equal(await cas(130, 0, 13, 130, 0), true, 'the same height and hash again: idempotent');
    assert.equal(await cas(130, 0, 11, 110, 1), true, 'a reorg (revision + 1) may move it down');
    assert.deepEqual(await stateOf(db, ns), { h: '11', r: '1' });
    assert.equal(await cas(110, 1, 12, 120, 1), true, 'forward with the same revision');
  } finally {
    await db.drop();
  }
});

test('B1-02 cas_checkpoint: the target block must be canonical (LQ005); a missing block is still the foreign key (23503)', async () => {
  const { db, ns, w } = await world();
  try {
    const cas = casOf(w, ns);
    assert.equal(await cas(null, 0, 13, 130, 0), true);
    assert.equal(await sqlState(cas(130, 0, 14, 141, 0)), 'LQ005', 'an orphan, same revision');
    assert.equal(await sqlState(cas(130, 0, 14, 141, 1)), 'LQ005', 'an orphan, revision + 1');
    assert.equal(await sqlState(cas(130, 0, 15, 150, 0)), '23503', 'not stored at all');
    assert.deepEqual(await stateOf(db, ns), { h: '13', r: '0' });
  } finally {
    await db.drop();
  }
});

test('B1-02 cas_checkpoint: the namespace must be active (LQ006): retired and staging are refused', async () => {
  const { db, ns, w } = await world();
  try {
    const cas = casOf(w, ns);
    assert.equal(await cas(null, 0, 12, 120, 0), true);
    await w.query("SELECT indexer.retire_namespace($1, 'test')", [ns]);
    assert.equal(await sqlState(cas(120, 0, 13, 130, 0)), 'LQ006', 'retired');
    assert.deepEqual(await stateOf(db, ns), { h: '12', r: '0' });
    const staged = await addNamespace(db.owner, 'staging', 1);
    await addBlock(db.owner, staged, { hash: 10, height: 1, parent: 0 });
    await db.owner.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [staged]);
    assert.equal(await sqlState(casOf(w, staged)(null, 0, 1, 10, 0)), 'LQ006', 'staging');
  } finally {
    await db.drop();
  }
});

test('B1-03 sync_state: the writer cannot INSERT a checkpoint, a revision or a status; INSERT (ns) ON CONFLICT DO NOTHING still works', async () => {
  const db = await createDb(pg, admin);
  try {
    const ns = await addNamespace(db.owner);
    await addBlock(db.owner, ns, { hash: 500, height: 50, parent: 490 });
    const w = await db.asRole('indexer_writer');
    const ins = (cols: string, vals: string, params: unknown[]) => w.query(`INSERT INTO indexer.sync_state (${cols}) VALUES (${vals})`, params);
    assert.equal(await sqlState(ins('ns, indexed_height, indexed_hash, dataset_revision', '$1, 50, $2, 77', [ns, h32(500)])), '42501', 'checkpoint + revision');
    assert.equal(await sqlState(ins('ns, dataset_revision', '$1, 77', [ns])), '42501', 'revision alone');
    assert.equal(await sqlState(ins("ns, status", "$1, 'DEGRADED'", [ns])), '42501', 'status');
    assert.equal(await sqlState(ins('ns, updated_at', '$1, now()', [ns])), '42501', 'updated_at');
    assert.equal((await db.owner.query('SELECT 1 FROM indexer.sync_state WHERE ns = $1', [ns])).rowCount, 0, 'nothing was written');
    // the worker's path (store.ts openNamespace), twice: the second is a no-op
    for (let i = 0; i < 2; i++) assert.equal(await sqlState(w.query('INSERT INTO indexer.sync_state (ns) VALUES ($1) ON CONFLICT (ns) DO NOTHING', [ns])), null);
    const row = (await db.owner.query('SELECT status, indexed_height, indexed_hash, dataset_revision::text AS rev FROM indexer.sync_state WHERE ns = $1', [ns])).rows;
    assert.deepEqual(row, [{ status: 'SYNCING', indexed_height: null, indexed_hash: null, rev: '0' }]);
    assert.equal(await casOf(w, ns)(null, 0, 50, 500, 0), true, 'the checkpoint then moves through cas_checkpoint only');
  } finally {
    await db.drop();
  }
});
