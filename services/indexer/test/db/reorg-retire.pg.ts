/**
 * P6 G4 (migration 0010): reorg_log, retiring a namespace, and "views show the ACTIVE namespace only".
 * Real PostgreSQL; the worker's role (indexer_writer) and the API's role (api_reader) connect for real.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Client, escapeLiteral } from 'pg';
import { openNamespace, writeBatch } from '../../src/ingest/store.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { h32 } from '../helpers/fixtures.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { batchOf, bh, cfg, digests, swapIn } from '../helpers/synthetic.ts';

let pg: PgServer, admin: Client, db: TestDb, w: Client, r: Client, probe: Client;
const probeName = `lsq_probe_${randomBytes(4).toString('hex')}`;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  w = await db.asRole('indexer_writer');
  r = await db.asRole('api_reader');
  const password = randomBytes(18).toString('base64url');
  await admin.query(`CREATE ROLE ${probeName} LOGIN PASSWORD ${escapeLiteral(password)}`);
  probe = await connect({ ...db.config, user: probeName, password }, 'p6-probe');
});
after(async () => {
  await probe?.end().catch(() => undefined);
  await db?.drop().catch(() => undefined);
  await admin?.query(`DROP ROLE IF EXISTS ${probeName}`).catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const n = async (c: Client, sql: string, p: unknown[] = []) => Number(((await c.query(sql, p)).rows[0] as { n: string }).n);
const views = async () => (await db.owner.query<{ v: string }>("SELECT viewname AS v FROM pg_views WHERE schemaname = 'indexer' ORDER BY 1")).rows.map((x) => x.v);
const retire = (c: Client, ns: number, reason = 'resync_required') => c.query('SELECT indexer.retire_namespace($1, $2)', [ns, reason]);

let ns1 = 0, ns2 = 0;

test('retire_namespace: status retired + timestamp + reason; NO row is deleted; every view stops showing the namespace', async () => {
  ns1 = await openNamespace(w, cfg, digests);
  await writeBatch(w, ns1, batchOf(10, 13, 0, null, 0n, [swapIn(11, 0), swapIn(12, 1)]));
  const names = await views();
  assert.ok(names.length >= 13, `view list: ${names.join(',')}`);
  for (const v of ['v_blocks', 'v_logs', 'v_tx_meta', 'v_namespaces', 'v_sync_state', 'v_swaps', 'v_pools', 'v_indexed_contracts']) {
    assert.ok(await n(r, `SELECT count(*) AS n FROM indexer.${v} WHERE ns = $1`, [ns1]) > 0, `${v} shows the live namespace`);
  }
  const base = async () => [await n(db.owner, 'SELECT count(*) AS n FROM indexer.blocks'), await n(db.owner, 'SELECT count(*) AS n FROM indexer.raw_logs'), await n(db.owner, 'SELECT count(*) AS n FROM indexer.swaps'), await n(db.owner, 'SELECT count(*) AS n FROM indexer.tx_meta'), await n(db.owner, 'SELECT count(*) AS n FROM indexer.pools'), await n(db.owner, 'SELECT count(*) AS n FROM indexer.sync_state')];
  const before = await base();
  await retire(w, ns1, 'resync_required');
  const row = (await db.owner.query('SELECT status, retire_reason AS reason, retired_at IS NOT NULL AS stamped FROM indexer.namespaces WHERE id = $1', [ns1])).rows[0];
  assert.deepEqual(row, { status: 'retired', reason: 'resync_required', stamped: true });
  assert.deepEqual(await base(), before, 'nothing was deleted');
  for (const v of names) assert.equal(await n(r, `SELECT count(*) AS n FROM indexer.${v} WHERE ns = $1`, [ns1]), 0, `${v} hides the retired namespace`);
});

test('a new namespace of the SAME identity (same chain, deployment block hash and manifest) can be opened after the retire; views show only it', async () => {
  ns2 = await openNamespace(w, cfg, digests);
  assert.notEqual(ns2, ns1);
  await writeBatch(w, ns2, batchOf(10, 12, 0, null, 0n, [swapIn(11, 0)]));
  assert.equal(await n(r, 'SELECT count(DISTINCT ns) AS n FROM indexer.v_blocks'), 1);
  assert.equal(await n(r, 'SELECT count(*) AS n FROM indexer.v_blocks WHERE ns = $1', [ns2]), 3);
  assert.equal(await n(r, 'SELECT count(*) AS n FROM indexer.v_swaps'), 1, 'the retired namespace swaps are not added to the new one');
  assert.deepEqual((await r.query('SELECT ns::int AS ns, status FROM indexer.v_namespaces')).rows, [{ ns: ns2, status: 'active' }]);
  assert.equal(await n(db.owner, 'SELECT count(*) AS n FROM indexer.swaps WHERE ns = $1', [ns1]), 2, 'the retired namespace data is still stored');
});

test('identity uniqueness holds among live namespaces: a second live one of the same identity, or a second active one on the chain, is refused', async () => {
  const dup = (status: string, hash: number) => db.owner.query(
    'INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES ($1,$2,$3,$4,$5)',
    [cfg.chainId, cfg.deploymentBlock.toString(), hash === 0 ? cfg.deploymentBlockHash : h32(hash), cfg.manifestDigest, status]);
  assert.equal(await sqlState(dup('staging', 0)), '23505', 'same identity while ns2 is live');
  assert.equal(await sqlState(dup('active', 0x77)), '23505', 'one active namespace per chain');
  assert.equal(await sqlState(dup('staging', 0x77)), null, 'a different identity may be staged');
});

test('who may retire: only indexer_writer, only through the function', async () => {
  assert.equal(await sqlState(retire(r, ns2)), '42501', 'api_reader');
  assert.equal(await sqlState(retire(probe, ns2)), '42501', 'a role with no grants (PUBLIC)');
  assert.equal(await sqlState(w.query("UPDATE indexer.namespaces SET status = 'retired' WHERE id = $1", [ns2])), '42501', 'writer has no direct UPDATE');
  assert.equal(await sqlState(w.query('DELETE FROM indexer.namespaces WHERE id = $1', [ns2])), '42501', 'writer cannot delete');
  assert.equal((await db.owner.query('SELECT status FROM indexer.namespaces WHERE id = $1', [ns2])).rows[0]?.['status'], 'active');
});

test('retire errors: unknown id, already retired, bad reason; nothing changes', async () => {
  assert.equal(await sqlState(retire(w, 987654)), 'LQ003');
  assert.equal(await sqlState(retire(w, ns1)), 'LQ003', 'already retired');
  assert.equal(await sqlState(retire(w, ns2, 'Bad Reason!')), '23514');
  assert.equal(await sqlState(retire(w, ns2, '')), '23514');
  assert.equal(await n(db.owner, "SELECT count(*) AS n FROM indexer.namespaces WHERE status = 'active'"), 1);
});

test('retired is terminal and the identity is immutable (even for the owner); retired needs its timestamp', async () => {
  assert.equal(await sqlState(db.owner.query("UPDATE indexer.namespaces SET status = 'active' WHERE id = $1", [ns1])), 'LQ002');
  assert.equal(await sqlState(db.owner.query("UPDATE indexer.namespaces SET status = 'staging' WHERE id = $1", [ns1])), 'LQ002');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.namespaces SET chain_id = 5 WHERE id = $1', [ns2])), 'LQ002');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.namespaces SET deployment_block_hash = $2 WHERE id = $1', [ns2, h32(9)])), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.namespaces WHERE id = $1', [ns1])), 'LQ002');
  assert.equal(await sqlState(db.owner.query("UPDATE indexer.namespaces SET status = 'retired' WHERE id = $1", [ns2])), '23514', 'retired without retired_at');
  assert.equal(await sqlState(db.owner.query("UPDATE indexer.namespaces SET status = 'retired', retire_reason = 'operator' WHERE id = $1", [ns2])), '23514', 'reason without retired_at');
  assert.equal(await sqlState(db.owner.query("UPDATE indexer.namespaces SET status = 'retired', retired_at = now() WHERE id = $1", [ns2])), '23514', 'retired_at without reason');
  assert.equal(await sqlState(db.owner.query("UPDATE indexer.namespaces SET status = 'staging' WHERE id = $1", [ns2])), 'LQ002', 'active never goes back to staging');
  assert.equal((await db.owner.query('SELECT status FROM indexer.namespaces WHERE id = $1', [ns2])).rows[0]?.['status'], 'active');
});

test('event tables stay append-only for a retired namespace too', async () => {
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.swaps SET fee = 1 WHERE ns = $1', [ns1])), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.swaps WHERE ns = $1', [ns1])), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.raw_logs WHERE ns = $1', [ns1])), 'LQ002');
  assert.equal(await sqlState(w.query('DELETE FROM indexer.swaps WHERE ns = $1', [ns1])), '42501');
  assert.equal(await sqlState(w.query('UPDATE indexer.swaps SET fee = 1 WHERE ns = $1', [ns1])), '42501');
});

test('a temp table named "namespaces" cannot hijack retire_namespace (pg_temp is last in its search_path)', async () => {
  const c = await db.asRole('indexer_writer');
  await c.query('CREATE TEMP TABLE namespaces (id bigint, status text, retired_at timestamptz, retire_reason text)');
  await c.query("INSERT INTO pg_temp.namespaces VALUES ($1, 'active', NULL, NULL)", [ns2]);
  await retire(c, ns2, 'operator');
  assert.equal((await db.owner.query('SELECT status FROM indexer.namespaces WHERE id = $1', [ns2])).rows[0]?.['status'], 'retired', 'the REAL table was updated');
  assert.equal((await c.query('SELECT status FROM pg_temp.namespaces')).rows[0]?.['status'], 'active', 'the look-alike was not touched');
  await c.end();
});

test('reorg_log: append-only, one row per revision, must reference stored blocks, depth >= 1; the reader sees only the active namespace', async () => {
  const ns3 = await openNamespace(w, cfg, digests); // ns2 was just retired: a third one
  await writeBatch(w, ns3, batchOf(10, 13, 0, null, 0n));
  const ins = (rev: number, over: Partial<Record<string, unknown>> = {}) => {
    const v = { old: bh(13), neu: bh(13, 1), ah: bh(11), ahh: 11, depth: 2, rev, ...over };
    return w.query('INSERT INTO indexer.reorg_log (ns, old_hash, new_hash, ancestor_height, ancestor_hash, depth, revision_after) VALUES ($1,$2,$3,$4,$5,$6,$7)', [ns3, v.old, v.neu, v.ahh, v.ah, v.depth, v.rev]);
  };
  assert.equal(await sqlState(ins(1)), null);
  assert.equal(await sqlState(ins(1)), '23505', 'a revision is explained by exactly one reorg');
  assert.equal(await sqlState(ins(2, { old: h32(0xdead) })), '23503', 'old tip must be a stored block');
  assert.equal(await sqlState(ins(2, { ah: h32(0xdead) })), '23503', 'ancestor must be a stored block');
  assert.equal(await sqlState(ins(2, { ahh: 12 })), '23503', 'ancestor height must match its block');
  assert.equal(await sqlState(ins(2, { depth: 0 })), '23514');
  assert.equal(await sqlState(ins(0)), '23514', 'revision_after >= 1');
  assert.equal(await sqlState(ins(2, { neu: null })), null, 'new tip may be unknown (chain shortened)');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.reorg_log SET depth = 5')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.reorg_log')), 'LQ002');
  assert.equal(await sqlState(w.query('DELETE FROM indexer.reorg_log')), '42501');
  assert.equal(await sqlState(r.query('INSERT INTO indexer.reorg_log (ns) VALUES (1)')), '42501');
  assert.equal(await sqlState(r.query('SELECT * FROM indexer.reorg_log')), '42501', 'api_reader reads the view only');
  assert.equal(await n(r, 'SELECT count(*) AS n FROM indexer.v_reorg_log WHERE ns = $1', [ns3]), 2);
  await retire(w, ns3, 'operator');
  assert.equal(await n(r, 'SELECT count(*) AS n FROM indexer.v_reorg_log'), 0, 'hidden with its namespace');
});
