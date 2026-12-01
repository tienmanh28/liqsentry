/**
 * P6 FB-1 (review B1): defence-in-depth guards of migration 0013, each on its own fresh database.
 *  B1-02  cas_checkpoint(): same revision never moves the checkpoint down (LQ004), the target block is canonical (LQ005),
 *         the namespace is active (LQ006); a reorg (revision + 1) may still move it down.
 *  B1-03  indexer_writer may INSERT only the ns column of sync_state: a new row always starts with no checkpoint, revision 0
 *         and the default status; the worker's own path (INSERT (ns) ... ON CONFLICT DO NOTHING) still works.
 *  B1-04  audit_log: a canonical flip that no reorg_log row / checkpoint move of the SAME transaction explains, and every
 *         departure from RESYNC_REQUIRED, leave a row (who, what, when); the worker's own reorg flow leaves none.
 *  B1-05  every append-only table (the ones LQ002 guards row by row) also refuses TRUNCATE, for the owner too. Known limit,
 *         tested so the docs stay honest: a superuser (or the table owner) with session_replication_role = replica skips it.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { addBlock, addNamespace, h32 } from '../helpers/fixtures.ts';
import { batchOf, bh, cfg, digests, swapIn } from '../helpers/synthetic.ts';
import { openNamespace, rewind, writeBatch } from '../../src/ingest/store.ts';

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

/** the audit trail as rows; no table at all reads as "no trail" (so a missing guard fails at the assertion, not at the query) */
const audit = async (db: TestDb) =>
  (await db.owner.query<{ t: string | null }>("SELECT to_regclass('indexer.audit_log')::text AS t")).rows[0]?.t == null ? []
    : (await db.owner.query('SELECT ns::int, kind, height::int, block_hash, old_value, new_value, db_user FROM indexer.audit_log ORDER BY id')).rows;

test('B1-04 the worker\'s own reorg flow (A -> B -> A with rewind + writeBatch) writes reorg_log rows and NO audit row', async () => {
  const db = await createDb(pg, admin);
  try {
    const w = await db.asRole('indexer_writer');
    const ns = await openNamespace(w, cfg, digests);
    await writeBatch(w, ns, batchOf(10, 14, 0, null, 0n, [swapIn(12, 0), swapIn(14, 0)]));
    await rewind(w, ns, { ancestor: { height: 11n, hash: bh(11) }, oldHeight: 14n, expectHash: bh(14), expectRevision: 0n, newHash: bh(14, 1) });
    await writeBatch(w, ns, batchOf(12, 14, 1, bh(11), 1n, [swapIn(13, 0, 1)]));
    await rewind(w, ns, { ancestor: { height: 11n, hash: bh(11) }, oldHeight: 14n, expectHash: bh(14, 1), expectRevision: 1n, newHash: bh(14, 0) });
    await writeBatch(w, ns, batchOf(12, 14, 0, bh(11), 2n, [swapIn(12, 0), swapIn(14, 0)])); // revives the old blocks (FALSE -> TRUE)
    assert.equal((await db.owner.query('SELECT count(*)::int AS n FROM indexer.reorg_log')).rows[0]?.['n'], 2);
    assert.deepEqual(await audit(db), [], 'every flip was explained by its own transaction: no double logging');
  } finally {
    await db.drop();
  }
});

test('B1-04 a canonical flip outside that flow is audited (hide a block, revive an orphan); a rolled-back flip leaves nothing; the log is append-only and closed to the app roles', async () => {
  const { db, ns, w } = await world();
  try {
    assert.equal(await casOf(w, ns)(null, 0, 13, 130, 0), true);
    await w.query('BEGIN');
    await w.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND hash = $2', [ns, h32(120)]);
    await w.query('ROLLBACK');
    assert.deepEqual(await audit(db), [], 'rolled back: nothing');
    await w.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND hash = $2', [ns, h32(120)]);
    await w.query('UPDATE indexer.blocks SET canonical = TRUE WHERE ns = $1 AND hash = $2', [ns, h32(141)]);
    assert.deepEqual(await audit(db), [
      { ns, kind: 'canonical_flip', height: 12, block_hash: h32(120), old_value: 'true', new_value: 'false', db_user: 'indexer_writer' },
      { ns, kind: 'canonical_flip', height: 14, block_hash: h32(141), old_value: 'false', new_value: 'true', db_user: 'indexer_writer' },
    ]);
    const r = await db.asRole('api_reader');
    assert.equal(await sqlState(w.query("INSERT INTO indexer.audit_log (ns, kind, old_value, new_value) VALUES ($1, 'resync_cleared', 'a', 'b')", [ns])), '42501', 'writer cannot forge a row');
    assert.equal(await sqlState(w.query('DELETE FROM indexer.audit_log')), '42501', 'writer cannot remove one');
    assert.equal(await sqlState(r.query('SELECT 1 FROM indexer.audit_log')), '42501', 'not readable through the API role');
    assert.equal(await sqlState(db.owner.query("UPDATE indexer.audit_log SET new_value = 'x'")), 'LQ002', 'append-only for the owner too');
    assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.audit_log')), 'LQ002');
  } finally {
    await db.drop();
  }
});

test('B1-04 leaving RESYNC_REQUIRED is audited (who, from, to); entering it is not; retire leaves the status alone and writes nothing', async () => {
  const { db, ns, w } = await world();
  try {
    const status = (st: string) => w.query('UPDATE indexer.sync_state SET status = $2 WHERE ns = $1', [ns, st]);
    await status('RESYNC_REQUIRED');
    assert.deepEqual(await audit(db), []);
    await status('SYNCING');
    await status('DEGRADED');
    await status('RESYNC_REQUIRED');
    await w.query("SELECT indexer.retire_namespace($1, 'test')", [ns]);
    assert.deepEqual(await audit(db), [{ ns, kind: 'resync_cleared', height: null, block_hash: null, old_value: 'RESYNC_REQUIRED', new_value: 'SYNCING', db_user: 'indexer_writer' }]);
  } finally {
    await db.drop();
  }
});

/** the tables whose rows LQ002 guards (a trigger calls forbid_mutation): the append-only ones */
const appendOnly = async (db: TestDb) =>
  (await db.owner.query<{ t: string }>(`SELECT DISTINCT c.relname AS t FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid JOIN pg_proc p ON p.oid = g.tgfoid
     WHERE c.relnamespace = 'indexer'::regnamespace AND p.proname = 'forbid_mutation' AND NOT g.tgisinternal ORDER BY 1`)).rows.map((r) => r.t);

test('B1-05 TRUNCATE of every append-only table is refused with LQ002, for the owner too (CASCADE included); the rows stay', async () => {
  const { db, ns } = await world();
  try {
    const tables = await appendOnly(db);
    for (const t of ['audit_log', 'blocks', 'namespaces', 'raw_logs', 'reorg_log', 'swaps', 'tx_meta']) assert.ok(tables.includes(t), `${t} is append-only`);
    for (const t of tables) {
      assert.equal(await sqlState(db.owner.query(`TRUNCATE indexer.${t} CASCADE`)), 'LQ002', `owner TRUNCATE ${t}`);
    }
    assert.equal((await db.owner.query('SELECT count(*)::int AS n FROM indexer.blocks WHERE ns = $1', [ns])).rows[0]?.['n'], 5, 'nothing was emptied');
    const w = await db.asRole('indexer_writer');
    assert.equal(await sqlState(w.query('TRUNCATE indexer.swaps')), '42501', 'the writer never had TRUNCATE');
  } finally {
    await db.drop();
  }
});

test('B1-05 known limit (documented, not a guard): the owner/superuser with session_replication_role = replica skips the triggers, TRUNCATE included', async () => {
  const { db } = await world();
  try {
    await db.owner.query('BEGIN');
    await db.owner.query('SET LOCAL session_replication_role = replica');
    assert.equal(await sqlState(db.owner.query('TRUNCATE indexer.blocks CASCADE')), null, 'replica mode: no trigger fires');
    await db.owner.query('ROLLBACK');
    assert.equal((await db.owner.query('SELECT count(*)::int AS n FROM indexer.blocks')).rows[0]?.['n'], 5, 'rolled back');
  } finally {
    await db.drop();
  }
});
