/**
 * P7-2 DB hardening (Sepolia demo), each test on its own fresh database.
 *  R-01  a reorg_log row that its own transaction does not back with a real checkpoint move leaves a row in audit_log
 *        (kind reorg_unexplained), and the canonical flips it would "explain" are audited too. Backed = at COMMIT the
 *        namespace's sync_state row was written by the same transaction and sits on the row's ancestor with
 *        dataset_revision = revision_after (only cas_checkpoint can write those columns), and the old tip lies
 *        exactly depth blocks above the ancestor. The worker's own rewind (reorg and head_regressed) leaves none.
 *  LQ007 reorg_log.reason = 'head_regressed' (Anvil evm_revert) only in a namespace of chain 31337: Sepolia (11155111)
 *        or any other chain is refused for every role, and store.rewind rolls back as a whole.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { addBlock, addNamespace, h32, manifestDigestOf } from '../helpers/fixtures.ts';
import { batchOf, bh, cfg, digests, swapIn } from '../helpers/synthetic.ts';
import { openNamespace, rewind, writeBatch } from '../../src/ingest/store.ts';

let pg: PgServer;
let admin: Client;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p7-admin');
});
after(async () => {
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

/** active namespace (chain 31337), canonical chain 10..13 (hash = height * 10), checkpoint at 13 rev 0 (moved by the writer) */
async function world(): Promise<{ db: TestDb; ns: number; w: Client }> {
  const db = await createDb(pg, admin);
  const ns = await addNamespace(db.owner);
  for (let h = 10; h <= 13; h++) await addBlock(db.owner, ns, { hash: h * 10, height: h, parent: (h - 1) * 10 });
  const w = await db.asRole('indexer_writer');
  await w.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns]);
  const ok = await w.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1, NULL, 0, 13, $2, 0) AS ok', [ns, h32(130)]);
  assert.equal(ok.rows[0]?.ok, true);
  return { db, ns, w };
}
const audit = async (db: TestDb) =>
  (await db.owner.query('SELECT ns::int, kind, height::int, block_hash, old_value, new_value, db_user FROM indexer.audit_log ORDER BY id')).rows;
const canonicalOf = async (db: TestDb, ns: number) =>
  (await db.owner.query<{ h: number; c: boolean }>('SELECT height::int AS h, canonical AS c FROM indexer.blocks WHERE ns = $1 ORDER BY height', [ns])).rows;
/** writer INSERT of a reorg_log row: [revision_after, old tip hash, ancestor height, ancestor hash, depth, reason] */
const fakeReorg = (w: Client, ns: number, rev: number, old: number, ah: number, ahash: number, depth: number, reason = 'reorg') =>
  w.query('INSERT INTO indexer.reorg_log (ns, revision_after, old_hash, new_hash, ancestor_height, ancestor_hash, depth, reason) VALUES ($1,$2,$3,NULL,$4,$5,$6,$7)',
    [ns, rev, h32(old), ah, h32(ahash), depth, reason]);

test('R-01 PoC R-DB1: the writer hides canonical blocks behind an invented reorg_log row: the row and both flips are audited', async () => {
  const { db, ns, w } = await world();
  try {
    await w.query('BEGIN');
    await fakeReorg(w, ns, 999, 130, 10, 100, 3);
    await w.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND height IN (12, 13)', [ns]);
    await w.query('COMMIT');
    assert.deepEqual(await canonicalOf(db, ns), [{ h: 10, c: true }, { h: 11, c: true }, { h: 12, c: false }, { h: 13, c: false }], 'the PoC really hid 12 and 13');
    assert.deepEqual(await audit(db), [
      { ns, kind: 'reorg_unexplained', height: null, block_hash: null, old_value: 'checkpoint rev=0 height=13', new_value: 'reorg_log rev=999 ancestor=10 depth=3 reason=reorg', db_user: 'indexer_writer' },
      { ns, kind: 'canonical_flip', height: 12, block_hash: h32(120), old_value: 'true', new_value: 'false', db_user: 'indexer_writer' },
      { ns, kind: 'canonical_flip', height: 13, block_hash: h32(130), old_value: 'true', new_value: 'false', db_user: 'indexer_writer' },
    ]);
  } finally {
    await db.drop();
  }
});

test('R-01 reverse: the worker\'s own rewinds (reason reorg AND head_regressed, then re-ingest) leave no audit row; a rolled-back invented row leaves nothing', async () => {
  const db = await createDb(pg, admin);
  try {
    const w = await db.asRole('indexer_writer');
    const ns = await openNamespace(w, cfg, digests);
    await writeBatch(w, ns, batchOf(10, 14, 0, null, 0n, [swapIn(12, 0), swapIn(14, 0)]));
    await rewind(w, ns, { ancestor: { height: 11n, hash: bh(11) }, oldHeight: 14n, expectHash: bh(14), expectRevision: 0n, newHash: bh(14, 1) });
    await writeBatch(w, ns, batchOf(12, 14, 1, bh(11), 1n, [swapIn(13, 0, 1)]));
    await rewind(w, ns, { ancestor: { height: 12n, hash: bh(12, 1) }, oldHeight: 14n, expectHash: bh(14, 1), expectRevision: 1n, newHash: null, reason: 'head_regressed' });
    await writeBatch(w, ns, batchOf(13, 15, 1, bh(12, 1), 2n));
    await w.query('BEGIN');
    await fakeReorg(w, ns, 999, Number(BigInt(bh(15, 1))), 10, 10, 5);
    await w.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND height = 11', [ns]);
    await w.query('ROLLBACK');
    const rows = (await db.owner.query<{ rev: number; reason: string }>('SELECT revision_after::int AS rev, reason FROM indexer.reorg_log WHERE ns = $1 ORDER BY 1', [ns])).rows;
    assert.deepEqual(rows, [{ rev: 1, reason: 'reorg' }, { rev: 2, reason: 'head_regressed' }]);
    assert.deepEqual(await audit(db), [], 'both rewinds were backed by their own checkpoint move; the rollback left nothing');
  } finally {
    await db.drop();
  }
});

test('R-01 reverse: a writer doing a REAL rewind by hand (flip, row, cas to the ancestor with revision + 1, any order) is not audited', async () => {
  const { db, ns, w } = await world();
  try {
    await w.query('BEGIN');
    await w.query('SELECT indexer.cas_checkpoint($1, $2, 0, 10, $3, 1)', [ns, h32(130), h32(100)]);
    await w.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND height > 10', [ns]);
    await fakeReorg(w, ns, 1, 130, 10, 100, 3);
    await w.query('COMMIT');
    assert.deepEqual(await audit(db), []);
  } finally {
    await db.drop();
  }
});

/** each condition of a BACKED row, broken alone (the rest matches), in one transaction with a cas move unless said */
const unbacked: Array<[string, (w: Client, ns: number) => Promise<unknown>, string, string]> = [
  ['checkpoint moved by an EARLIER transaction (xmin)', async (w, ns) => {
    await w.query('SELECT indexer.cas_checkpoint($1, $2, 0, 10, $3, 1)', [ns, h32(130), h32(100)]);
    return fakeReorg(w, ns, 1, 130, 10, 100, 3);
  }, 'checkpoint rev=1 height=10', 'reorg_log rev=1 ancestor=10 depth=3 reason=reorg'],
  ['revision_after is not the new dataset_revision', async (w, ns) => {
    await w.query('BEGIN');
    await w.query('SELECT indexer.cas_checkpoint($1, $2, 0, 10, $3, 1)', [ns, h32(130), h32(100)]);
    await fakeReorg(w, ns, 2, 130, 10, 100, 3);
    return w.query('COMMIT');
  }, 'checkpoint rev=1 height=10', 'reorg_log rev=2 ancestor=10 depth=3 reason=reorg'],
  ['the checkpoint is not at the ancestor height', async (w, ns) => {
    await w.query('BEGIN');
    await w.query('SELECT indexer.cas_checkpoint($1, $2, 0, 11, $3, 1)', [ns, h32(130), h32(110)]);
    await fakeReorg(w, ns, 1, 130, 10, 100, 3);
    return w.query('COMMIT');
  }, 'checkpoint rev=1 height=11', 'reorg_log rev=1 ancestor=10 depth=3 reason=reorg'],
  ['the ancestor hash is another block at that height', async (w, ns) => {
    await w.query('BEGIN');
    await w.query('SELECT indexer.cas_checkpoint($1, $2, 0, 10, $3, 1)', [ns, h32(130), h32(100)]);
    await fakeReorg(w, ns, 1, 130, 10, 101, 3);
    return w.query('COMMIT');
  }, 'checkpoint rev=1 height=10', 'reorg_log rev=1 ancestor=10 depth=3 reason=reorg'],
  ['the old tip is not depth blocks above the ancestor', async (w, ns) => {
    await w.query('BEGIN');
    await w.query('SELECT indexer.cas_checkpoint($1, $2, 0, 10, $3, 1)', [ns, h32(130), h32(100)]);
    await fakeReorg(w, ns, 1, 130, 10, 100, 2);
    return w.query('COMMIT');
  }, 'checkpoint rev=1 height=10', 'reorg_log rev=1 ancestor=10 depth=2 reason=reorg'],
  ['no checkpoint move at all in its transaction (the bare R-DB1 row)', (w, ns) => fakeReorg(w, ns, 5, 130, 10, 100, 3),
    'checkpoint rev=0 height=13', 'reorg_log rev=5 ancestor=10 depth=3 reason=reorg'],
];
for (const [name, act, old, neu] of unbacked) {
  test(`R-01 an unbacked reorg_log row is audited: ${name}`, async () => {
    const { db, ns, w } = await world();
    try {
      await addBlock(db.owner, ns, { hash: 101, height: 10, parent: 90, canonical: false }); // a second block at the ancestor height
      await act(w, ns);
      assert.deepEqual(await audit(db), [{ ns, kind: 'reorg_unexplained', height: null, block_hash: null, old_value: old, new_value: neu, db_user: 'indexer_writer' }]);
    } finally {
      await db.drop();
    }
  });
}

test('R-01 the audit row is written for a namespace that has no sync_state row (checkpoint none), and the owner is audited as well', async () => {
  const db = await createDb(pg, admin);
  try {
    const ns = await addNamespace(db.owner);
    for (let h = 10; h <= 13; h++) await addBlock(db.owner, ns, { hash: h * 10, height: h, parent: (h - 1) * 10 });
    await fakeReorg(db.owner, ns, 1, 130, 10, 100, 3);
    const rows = await audit(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.['kind'], 'reorg_unexplained');
    assert.equal(rows[0]?.['old_value'], 'checkpoint none');
    assert.notEqual(rows[0]?.['db_user'], 'indexer_writer', 'session user of the owner connection');
  } finally {
    await db.drop();
  }
});

test('R-01 catalog: the new functions are owned by indexer_definer (not a superuser), pin search_path, and PUBLIC cannot execute them', async () => {
  const db = await createDb(pg, admin);
  try {
    const rows = (await db.owner.query<{ f: string; owner: string; sup: boolean; cfg: string[] | null; pub: boolean; definer: boolean }>(
      `SELECT p.proname AS f, r.rolname AS owner, r.rolsuper AS sup, p.proconfig AS cfg, p.prosecdef AS definer,
              has_function_privilege('public', p.oid, 'EXECUTE') AS pub
         FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
        WHERE p.pronamespace = 'indexer'::regnamespace AND p.proname IN ('reorg_backed', 'audit_reorg_log', 'audit_canonical_flip') ORDER BY 1`)).rows;
    assert.deepEqual(rows.map((r) => [r.f, r.owner, r.sup, r.cfg, r.pub, r.definer]), [
      ['audit_canonical_flip', 'indexer_definer', false, ['search_path=pg_catalog, indexer, pg_temp'], false, true],
      ['audit_reorg_log', 'indexer_definer', false, ['search_path=pg_catalog, indexer, pg_temp'], false, true],
      ['reorg_backed', 'indexer_definer', false, ['search_path=pg_catalog, indexer, pg_temp'], false, false],
    ]);
    const w = await db.asRole('indexer_writer');
    assert.equal(await sqlState(w.query("SELECT indexer.reorg_backed(1, 1, 1, $1, $1, 1)", [h32(1)])), '42501', 'the writer cannot call the helper');
  } finally {
    await db.drop();
  }
});

/** a namespace of another chain (Sepolia by default) with canonical chain 10..13 and the writer's checkpoint at 13 rev 0 */
async function chainWorld(chain: number): Promise<{ db: TestDb; ns: number; w: Client }> {
  const db = await createDb(pg, admin);
  const ns = Number((await db.owner.query<{ id: string }>(
    "INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES ($1, 1, $2, $3, 'active') RETURNING id",
    [chain, h32(1), manifestDigestOf(0)])).rows[0]?.id);
  for (let h = 10; h <= 13; h++) await addBlock(db.owner, ns, { hash: h * 10, height: h, parent: (h - 1) * 10 });
  const w = await db.asRole('indexer_writer');
  await w.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns]);
  assert.equal((await w.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1, NULL, 0, 13, $2, 0) AS ok', [ns, h32(130)])).rows[0]?.ok, true);
  return { db, ns, w };
}
const SEPOLIA = 11155111;

test('head_regressed on Sepolia (11155111): the writer\'s row is refused with LQ007, for the owner too; reason reorg is still accepted', async () => {
  const { db, ns, w } = await chainWorld(SEPOLIA);
  try {
    assert.equal(await sqlState(fakeReorg(w, ns, 1, 130, 10, 100, 3, 'head_regressed')), 'LQ007');
    assert.equal(await sqlState(fakeReorg(db.owner, ns, 1, 130, 10, 100, 3, 'head_regressed')), 'LQ007', 'owner too');
    assert.equal(await sqlState(fakeReorg(w, ns, 1, 130, 10, 100, 3, 'reorg')), null, 'a real reorg can happen on any chain');
    const rows = (await db.owner.query('SELECT revision_after::int AS rev, reason FROM indexer.reorg_log WHERE ns = $1', [ns])).rows;
    assert.deepEqual(rows, [{ rev: 1, reason: 'reorg' }]);
  } finally {
    await db.drop();
  }
});

test('head_regressed on Sepolia through the worker\'s own store.rewind: LQ007 and the WHOLE rewind rolls back (flags, checkpoint, revision)', async () => {
  const { db, ns, w } = await chainWorld(SEPOLIA);
  try {
    await assert.rejects(
      rewind(w, ns, { ancestor: { height: 10n, hash: h32(100) }, oldHeight: 13n, expectHash: h32(130), expectRevision: 0n, newHash: null, reason: 'head_regressed' }),
      (e: { code?: string }) => e.code === 'LQ007',
    );
    assert.deepEqual(await canonicalOf(db, ns), [{ h: 10, c: true }, { h: 11, c: true }, { h: 12, c: true }, { h: 13, c: true }]);
    const s = (await db.owner.query('SELECT indexed_height::int AS h, dataset_revision::int AS r FROM indexer.sync_state WHERE ns = $1', [ns])).rows[0];
    assert.deepEqual(s, { h: 13, r: 0 });
    assert.equal((await db.owner.query('SELECT count(*)::int AS n FROM indexer.reorg_log')).rows[0]?.['n'], 0);
    assert.deepEqual(await audit(db), []);
  } finally {
    await db.drop();
  }
});

test('head_regressed: any chain other than 31337 is refused (mainnet 1 too); on 31337 the writer and store.rewind still write it, backed and unaudited', async () => {
  const other = await chainWorld(1);
  try {
    assert.equal(await sqlState(fakeReorg(other.w, other.ns, 1, 130, 10, 100, 3, 'head_regressed')), 'LQ007');
  } finally {
    await other.db.drop();
  }
  const { db, ns, w } = await chainWorld(31337);
  try {
    await rewind(w, ns, { ancestor: { height: 10n, hash: h32(100) }, oldHeight: 13n, expectHash: h32(130), expectRevision: 0n, newHash: null, reason: 'head_regressed' });
    const rows = (await db.owner.query('SELECT revision_after::int AS rev, reason FROM indexer.reorg_log WHERE ns = $1', [ns])).rows;
    assert.deepEqual(rows, [{ rev: 1, reason: 'head_regressed' }]);
    assert.deepEqual(await audit(db), []);
  } finally {
    await db.drop();
  }
});

test('head_regressed for a namespace that does not exist is refused fail-closed with LQ007 (unknown chain), before the foreign key', async () => {
  const { db, ns, w } = await world();
  try {
    assert.equal(await sqlState(fakeReorg(w, ns + 1000, 1, 130, 10, 100, 3, 'head_regressed')), 'LQ007');
    assert.equal(await sqlState(fakeReorg(w, ns + 1000, 1, 130, 10, 100, 3, 'reorg')), '23503', 'any other reason meets the foreign key');
  } finally {
    await db.drop();
  }
});

test('LQ007 catalog: the BEFORE INSERT trigger on reorg_log exists, its function pins search_path and is not a SECURITY DEFINER, PUBLIC cannot execute it', async () => {
  const db = await createDb(pg, admin);
  try {
    const t = (await db.owner.query<{ tg: string; fn: string; cfg: string[] | null; definer: boolean; pub: boolean; enabled: string }>(
      `SELECT g.tgname AS tg, p.proname AS fn, p.proconfig AS cfg, p.prosecdef AS definer, g.tgenabled AS enabled,
              has_function_privilege('public', p.oid, 'EXECUTE') AS pub
         FROM pg_trigger g JOIN pg_proc p ON p.oid = g.tgfoid
        WHERE g.tgrelid = 'indexer.reorg_log'::regclass AND NOT g.tgisinternal AND g.tgname IN ('reorg_log_reason_chain', 'reorg_log_backed_audit') ORDER BY 1`)).rows;
    assert.deepEqual(t, [
      { tg: 'reorg_log_backed_audit', fn: 'audit_reorg_log', cfg: ['search_path=pg_catalog, indexer, pg_temp'], definer: true, pub: false, enabled: 'O' },
      { tg: 'reorg_log_reason_chain', fn: 'guard_reorg_reason_chain', cfg: ['search_path=pg_catalog, indexer, pg_temp'], definer: false, pub: false, enabled: 'O' },
    ]);
  } finally {
    await db.drop();
  }
});
