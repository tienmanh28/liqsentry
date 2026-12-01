/**
 * P6 G4: store.rewind = everything ONE reorg changes, in ONE transaction: orphan the blocks above the common
 * ancestor (canonical flag only, nothing deleted), log it, move the checkpoint back to the ancestor with
 * dataset_revision + 1. Also: a block seen again after an orphaning is revived, and known token ids come from
 * canonical blocks only. Real PostgreSQL, role indexer_writer. Synthetic chains: fork 0 = old, fork 1 = new branch.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { CasLost, knownTokenIds, openNamespace, readCanonicalHeaders, readCheckpoint, rewind, setStatus, writeBatch } from '../../src/ingest/store.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { h32 } from '../helpers/fixtures.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { batchOf, bh, cfg, digests, swapIn } from '../helpers/synthetic.ts';

let pg: PgServer, admin: Client;
const dbs: TestDb[] = [];
before(async () => { pg = await startPg(); admin = await connect(pg.config, 'p6-admin'); });
after(async () => {
  for (const d of dbs) await d.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

/** Fresh database holding fork 0, heights 10..14, a swap in 12 and in 14. */
async function chainA() {
  const db = await createDb(pg, admin);
  dbs.push(db);
  const w = await db.asRole('indexer_writer');
  const ns = await openNamespace(w, cfg, digests);
  await writeBatch(w, ns, batchOf(10, 14, 0, null, 0n, [swapIn(12, 0), swapIn(14, 0)]));
  return { db, w, ns };
}
const anc = (h: number, fork = 0) => ({ height: BigInt(h), hash: bh(h, fork) });
const args = (h: number, over: Record<string, unknown> = {}) => ({ ancestor: anc(h), oldHeight: 14n, expectHash: bh(14), expectRevision: 0n, newHash: bh(14, 1), ...over });
const flags = async (db: TestDb, ns: number) => (await db.owner.query('SELECT height::int AS h, canonical AS c FROM indexer.blocks WHERE ns = $1 ORDER BY height, hash', [ns])).rows;
const dump = async (db: TestDb, ns: number) => (await db.owner.query(
  `SELECT (SELECT md5(string_agg(b::text, '|' ORDER BY b::text)) FROM indexer.blocks b WHERE ns = $1) AS blocks,
          (SELECT count(*)::int FROM indexer.reorg_log WHERE ns = $1) AS reorgs,
          (SELECT concat_ws(',', indexed_height, indexed_hash, dataset_revision, status) FROM indexer.sync_state WHERE ns = $1) AS cp`, [ns])).rows[0];
const view = async (c: Client, v: string) => Number(((await c.query(`SELECT count(*) AS n FROM indexer.${v}`)).rows[0] as { n: string }).n);

test('rewind 14 -> 12: blocks above the ancestor are orphaned (not deleted), checkpoint = ancestor, revision + 1, one reorg_log row, status SYNCING', async () => {
  const { db, w, ns } = await chainA();
  const r = await db.asRole('api_reader');
  assert.equal(await view(r, 'v_swaps'), 2);
  await setStatus(w, ns, 'DEGRADED', 'rpc_unavailable');
  await rewind(w, ns, args(12));
  assert.deepEqual((await flags(db, ns)).map((x) => `${x['h']}:${x['c']}`), ['10:true', '11:true', '12:true', '13:false', '14:false']);
  assert.deepEqual(await readCheckpoint(w, ns), { height: 12n, hash: bh(12), revision: 1n, status: 'SYNCING' });
  assert.equal((await db.owner.query('SELECT last_error_class AS e FROM indexer.sync_state WHERE ns = $1', [ns])).rows[0]?.['e'], null, 'the error state is cleared');
  assert.deepEqual((await db.owner.query('SELECT revision_after::int AS rev, old_hash, new_hash, ancestor_height::int AS ah, ancestor_hash, depth::int AS depth FROM indexer.reorg_log WHERE ns = $1', [ns])).rows,
    [{ rev: 1, old_hash: bh(14), new_hash: bh(14, 1), ah: 12, ancestor_hash: bh(12), depth: 2 }]);
  assert.equal(await view(r, 'v_swaps'), 1, 'the swap of the orphaned block 14 leaves the read model');
  assert.equal(Number((await db.owner.query('SELECT count(*) AS n FROM indexer.swaps WHERE ns = $1', [ns])).rows[0]?.['n']), 2, 'but is still stored');
  assert.equal(Number((await db.owner.query('SELECT count(*) AS n FROM indexer.raw_logs WHERE ns = $1', [ns])).rows[0]?.['n']), 2);
});

test('new branch after the rewind: both branches are stored, one canonical block per height, the revision does not move again', async () => {
  const { db, w, ns } = await chainA();
  await rewind(w, ns, args(11));
  await writeBatch(w, ns, batchOf(12, 15, 1, bh(11), 1n, [swapIn(13, 0, 1)]));
  const rows = await flags(db, ns);
  assert.equal(rows.length, 5 + 4);
  assert.deepEqual(rows.filter((x) => x['c']).map((x) => x['h']), [10, 11, 12, 13, 14, 15]);
  assert.deepEqual(await readCheckpoint(w, ns), { height: 15n, hash: bh(15, 1), revision: 1n, status: 'SYNCING' });
  const r = await db.asRole('api_reader');
  assert.deepEqual((await r.query('SELECT height::int AS h FROM indexer.v_swaps ORDER BY height')).rows, [{ h: 13 }], 'only the new branch counts; the old swaps at 12 and 14 are gone from the view');
});

test('the old branch comes back (A -> B -> A): its blocks are revived, nothing is duplicated, the view equals the original', async () => {
  const { db, w, ns } = await chainA();
  const original = await view(await db.asRole('api_reader'), 'v_swaps');
  await rewind(w, ns, args(11));
  await writeBatch(w, ns, batchOf(12, 14, 1, bh(11), 1n, [swapIn(13, 0, 1)]));
  await rewind(w, ns, { ancestor: anc(11), oldHeight: 14n, expectHash: bh(14, 1), expectRevision: 1n, newHash: bh(14, 0) });
  await writeBatch(w, ns, batchOf(12, 14, 0, bh(11), 2n, [swapIn(12, 0), swapIn(14, 0)]));
  assert.equal((await flags(db, ns)).length, 5 + 3, 'no duplicate rows for the revived blocks');
  assert.deepEqual((await flags(db, ns)).filter((x) => x['c']).map((x) => x['h']), [10, 11, 12, 13, 14]);
  assert.equal((await db.owner.query('SELECT canonical FROM indexer.blocks WHERE ns = $1 AND hash = $2', [ns, bh(13, 1)])).rows[0]?.['canonical'], false);
  assert.equal(await view(await db.asRole('api_reader'), 'v_swaps'), original);
  assert.equal(Number((await db.owner.query('SELECT count(*) AS n FROM indexer.swaps WHERE ns = $1', [ns])).rows[0]?.['n']), 3, 'old facts were not stored twice');
  assert.equal((await readCheckpoint(w, ns)).revision, 2n);
});

test('the chain got shorter: rewind to a lower ancestor with no new tip (new_hash NULL)', async () => {
  const { db, w, ns } = await chainA();
  await rewind(w, ns, args(10, { newHash: null }));
  assert.equal((await db.owner.query('SELECT new_hash, depth::int AS d FROM indexer.reorg_log WHERE ns = $1', [ns])).rows[0]?.['new_hash'], null);
  assert.deepEqual((await flags(db, ns)).filter((x) => x['c']).map((x) => x['h']), [10]);
  assert.equal((await readCheckpoint(w, ns)).height, 10n);
});

test('all or nothing: a stale checkpoint (CasLost), an unknown ancestor and a bad depth change NOTHING', async () => {
  const { db, w, ns } = await chainA();
  const before = await dump(db, ns);
  await assert.rejects(rewind(w, ns, args(12, { expectHash: bh(13) })), CasLost, 'stale hash');
  await assert.rejects(rewind(w, ns, args(12, { expectRevision: 5n })), CasLost, 'stale revision');
  await assert.rejects(rewind(w, ns, args(12, { ancestor: { height: 12n, hash: h32(0xdead) } })), /ancestor/i, 'ancestor not stored');
  await assert.rejects(rewind(w, ns, args(14)), /not below the checkpoint/, 'ancestor = tip is not a reorg');
  await assert.rejects(rewind(w, ns, args(15)), /not below the checkpoint/, 'ancestor above the tip');
  assert.deepEqual(await dump(db, ns), before);
  assert.deepEqual((await flags(db, ns)).map((x) => x['c']), [true, true, true, true, true]);
  assert.equal((await readCheckpoint(w, ns)).status, 'SYNCING');
});

test('a statement failing in the MIDDLE of the rewind rolls everything back (the orphan flags too)', async () => {
  const { db, w, ns } = await chainA();
  // a trigger that fails when the reorg_log row is written: it runs after the orphaning UPDATE inside the same transaction
  await db.owner.query(`CREATE FUNCTION indexer.boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom' USING ERRCODE = 'XX001'; END $$;
                        CREATE TRIGGER boom BEFORE INSERT ON indexer.reorg_log FOR EACH ROW EXECUTE FUNCTION indexer.boom()`);
  const before = await dump(db, ns);
  assert.equal(await sqlState(rewind(w, ns, args(12))), 'XX001');
  assert.deepEqual(await dump(db, ns), before);
  assert.deepEqual((await flags(db, ns)).map((x) => x['c']), [true, true, true, true, true], 'orphan flags rolled back');
  await db.owner.query('DROP TRIGGER boom ON indexer.reorg_log');
  await rewind(w, ns, args(12));
  assert.equal((await readCheckpoint(w, ns)).revision, 1n, 'and the connection is usable afterwards');
});

test('the rewind is refused when the ancestor block is not canonical (an orphan cannot be a checkpoint)', async () => {
  const { db, w, ns } = await chainA();
  await rewind(w, ns, args(11));
  const before = await dump(db, ns);
  // an orphan (block 12 of the old branch) as ancestor, with an otherwise plausible request
  await assert.rejects(rewind(w, ns, { ancestor: anc(12), oldHeight: 14n, expectHash: bh(14), expectRevision: 1n, newHash: null }), /not a canonical stored block/);
  assert.deepEqual(await dump(db, ns), before);
});

test('knownTokenIds only counts position mirrors of CANONICAL blocks', async () => {
  const { db, w, ns } = await chainA();
  const salt = `0x${(7).toString(16).padStart(64, '0')}`;
  // the mirror sits in block 13: insert it through the owner (writer batches only append at the tip)
  await db.owner.query(`INSERT INTO indexer.raw_logs (ns, block_hash, log_index, height, tx_hash, tx_index, emitter, topics, data, decoded_kind)
                        VALUES ($1,$2,0,13,$3,0,$4,$5,'0x','modify_position')`, [ns, bh(13), h32(0x77), '0x' + 'a2'.repeat(20), [h32(21), h32(5)]]);
  await db.owner.query(`INSERT INTO indexer.position_mirrors (ns, block_hash, log_index, height, tx_index, kind, pool_id, sender, tick_lower, tick_upper, liquidity_delta, salt)
                        VALUES ($1,$2,0,13,0,'modify_position',$3,$4,-60,60,1000,$5)`, [ns, bh(13), h32(5), '0x' + '08'.repeat(20), salt]);
  assert.deepEqual([...(await knownTokenIds(w, ns, [7n]))], [7n], 'canonical: known');
  await rewind(w, ns, { ancestor: anc(12), oldHeight: 14n, expectHash: bh(14), expectRevision: 0n, newHash: null });
  assert.deepEqual([...(await knownTokenIds(w, ns, [7n]))], [], 'orphaned block: not known any more');
});

test('readCanonicalHeaders returns the canonical block of a height, never an orphan stored at the same height (either branch canonical, orphan rows rewritten so they sit last)', async () => {
  const { db, w, ns } = await chainA();
  const want = (fork: number, tipFork: number) => [10, 11, 12, 13, 14].map((h) => `${h}:${bh(h, h <= 11 ? 0 : fork)}`).concat(tipFork < 0 ? [] : [`15:${bh(15, tipFork)}`]);
  // a sequential scan returns rows in heap order, so a rewritten orphan row really comes LAST (an index scan would hide a missing filter)
  await w.query('SET enable_indexscan = off; SET enable_bitmapscan = off; SET enable_indexonlyscan = off');
  const seen = async (to: bigint) => [...(await readCanonicalHeaders(w, ns, 10n, to)).entries()].map(([k, v]) => `${k}:${v.hash}`);
  // branch 1 canonical, branch 0 orphaned; then the orphan rows are rewritten: their new versions sit AFTER the canonical ones
  await rewind(w, ns, args(11));
  await writeBatch(w, ns, batchOf(12, 15, 1, bh(11), 1n, []));
  await db.owner.query('UPDATE indexer.blocks SET canonical = canonical WHERE ns = $1 AND NOT canonical', [ns]);
  assert.deepEqual(await seen(15n), want(1, 1));
  assert.equal((await flags(db, ns)).filter((x) => !x['c']).length, 3, 'the orphans do exist (3 of them)');
  // and the other way round: branch 0 revived, branch 1 orphaned
  await rewind(w, ns, { ancestor: anc(11), oldHeight: 15n, expectHash: bh(15, 1), expectRevision: 1n, newHash: bh(14, 0) });
  await writeBatch(w, ns, batchOf(12, 14, 0, bh(11), 2n, []));
  await db.owner.query('UPDATE indexer.blocks SET canonical = canonical WHERE ns = $1 AND NOT canonical', [ns]);
  assert.deepEqual(await seen(14n), want(0, -1));
  assert.deepEqual([...(await readCanonicalHeaders(w, ns, 13n, 13n)).keys()], [13n], 'range is inclusive on both ends');
  assert.equal((await readCanonicalHeaders(w, ns, 16n, 20n)).size, 0, 'heights that are not stored are absent');
});

test('reorg_log.reason: "reorg" by default, "head_regressed" when the caller says so; anything else is refused; the reader view shows it', async () => {
  const { db, w, ns } = await chainA();
  const reason = async () => (await db.owner.query('SELECT reason FROM indexer.reorg_log WHERE ns = $1 ORDER BY revision_after', [ns])).rows.map((x) => x['reason']);
  await rewind(w, ns, args(13));
  await rewind(w, ns, { ...args(12, { oldHeight: 13n, expectHash: bh(13), expectRevision: 1n, newHash: null }), reason: 'head_regressed' });
  assert.deepEqual(await reason(), ['reorg', 'head_regressed']);
  const r = await db.asRole('api_reader');
  assert.deepEqual((await r.query('SELECT reason FROM indexer.v_reorg_log ORDER BY revision_after')).rows.map((x) => x['reason']), ['reorg', 'head_regressed']);
  const bad = await sqlState(w.query("INSERT INTO indexer.reorg_log (ns, revision_after, old_hash, new_hash, ancestor_height, ancestor_hash, depth, reason) VALUES ($1,3,$2,NULL,11,$3,1,'because')", [ns, bh(12), bh(11)]));
  assert.equal(bad, '23514');
  await assert.rejects(rewind(w, ns, { ...args(11, { oldHeight: 12n, expectHash: bh(12), expectRevision: 2n, newHash: null }), reason: 'whatever' as never }), /reason/i);
});
