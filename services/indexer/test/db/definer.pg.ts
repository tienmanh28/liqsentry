/**
 * P6 G3-A: SECURITY DEFINER audit. Every function in schema `indexer` must pin its search_path
 * (pg_catalog first, pg_temp LAST so a temp table cannot shadow a real one); every SECURITY DEFINER
 * function must be owned by a dedicated least-privilege role (never the migration superuser),
 * must not be executable by PUBLIC, and only indexer_writer may call it.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Client, escapeLiteral } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { addBlock, addNamespace, h32 } from '../helpers/fixtures.ts';

const PINNED = ['search_path=pg_catalog, indexer, pg_temp'];
let pg: PgServer;
let admin: Client;
let db: TestDb;
let ns: number;
let probe: Client; // a role that has NO grant at all: stands for PUBLIC
const probeName = `lsq_probe_${randomBytes(4).toString('hex')}`;

const functions = () =>
  db.owner.query<{ name: string; secdef: boolean; config: string[] | null; owner: string; super: boolean; login: boolean; createrole: boolean; createdb: boolean; bypassrls: boolean }>(
    `SELECT p.proname AS name, p.prosecdef AS secdef, p.proconfig AS config, r.rolname AS owner,
            r.rolsuper AS super, r.rolcanlogin AS login, r.rolcreaterole AS createrole, r.rolcreatedb AS createdb, r.rolbypassrls AS bypassrls
       FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
      WHERE p.pronamespace = 'indexer'::regnamespace ORDER BY 1`,
  );

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  ns = await addNamespace(db.owner);
  await addBlock(db.owner, ns, { hash: 100, height: 10, parent: 99 });
  await db.owner.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns]);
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

test('the audit sees the SECURITY DEFINER function(s) (guards the enumerations below)', async () => {
  const defs = (await functions()).rows.filter((f) => f.secdef).map((f) => f.name);
  assert.ok(defs.includes('cas_checkpoint'), `SECURITY DEFINER functions: ${defs.join(',')}`);
});

test('every function in schema indexer pins search_path = pg_catalog, indexer, pg_temp', async () => {
  for (const f of (await functions()).rows) {
    assert.deepEqual((f.config ?? []).filter((c) => c.startsWith('search_path=')), PINNED, `${f.name}${f.secdef ? ' (SECURITY DEFINER)' : ''}`);
  }
});

test('every SECURITY DEFINER function is owned by a dedicated least-privilege role, not a superuser', async () => {
  const dbOwner = (await db.owner.query<{ u: string }>('SELECT current_user AS u')).rows[0]?.u;
  for (const f of (await functions()).rows.filter((x) => x.secdef)) {
    assert.equal(f.super, false, `${f.name}: owner ${f.owner} must not be a superuser`);
    assert.notEqual(f.owner, dbOwner, `${f.name}: owner must not be the migration/database owner`);
    assert.deepEqual([f.login, f.createrole, f.createdb, f.bypassrls], [false, false, false, false], `${f.name}: owner ${f.owner} is a plain NOLOGIN role`);
  }
});

test('the definer owner holds only what its functions need: UPDATE on 4 sync_state columns (cas_checkpoint) and 3 namespaces columns (retire_namespace); INSERT on audit_log only (FB-1 B1-04 audit triggers); no DELETE/TRUNCATE', async () => {
  const owner = (await functions()).rows.find((f) => f.name === 'cas_checkpoint')?.owner as string;
  assert.equal((await functions()).rows.find((f) => f.name === 'retire_namespace')?.owner, owner, 'both functions share the one minimal role');
  const tables = (await db.owner.query<{ n: string }>("SELECT table_name AS n FROM information_schema.tables WHERE table_schema = 'indexer' AND table_type = 'BASE TABLE'")).rows;
  for (const { n } of tables) {
    for (const priv of ['INSERT', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
      const r = await db.owner.query<{ p: boolean }>('SELECT has_table_privilege($1, $2, $3) AS p', [owner, `indexer.${n}`, priv]);
      assert.equal(r.rows[0]?.p, priv === 'INSERT' && n === 'audit_log', `${priv} on ${n}`);
    }
  }
  const mayUpdate: Record<string, Set<string>> = {
    sync_state: new Set(['indexed_height', 'indexed_hash', 'dataset_revision', 'updated_at']),
    namespaces: new Set(['status', 'retired_at', 'retire_reason']),
  };
  for (const [t, allowed] of Object.entries(mayUpdate)) {
    const cols = (await db.owner.query<{ c: string }>('SELECT column_name AS c FROM information_schema.columns WHERE table_schema = \'indexer\' AND table_name = $1', [t])).rows.map((r) => r.c);
    for (const c of cols) {
      const r = await db.owner.query<{ p: boolean }>("SELECT has_column_privilege($1, $2, $3, 'UPDATE') AS p", [owner, `indexer.${t}`, c]);
      assert.equal(r.rows[0]?.p, allowed.has(c), `UPDATE on ${t}.${c}`);
    }
  }
  for (const t of tables.map((x) => x.n).filter((n) => !(n in mayUpdate))) {
    const r = await db.owner.query<{ p: boolean }>('SELECT has_any_column_privilege($1, $2, $3) AS p', [owner, `indexer.${t}`, 'UPDATE']);
    assert.equal(r.rows[0]?.p, false, `UPDATE on ${t}`);
  }
});

test('EXECUTE on SECURITY DEFINER functions: cas_checkpoint and retire_namespace for owner and indexer_writer; the FB-1 and P7-2 audit trigger functions for the owner only; no PUBLIC grant', async () => {
  const r = await db.owner.query<{ name: string; grantee: string }>(
    `SELECT p.proname AS name, CASE a.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee
       FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
      WHERE p.pronamespace = 'indexer'::regnamespace AND p.prosecdef AND a.privilege_type = 'EXECUTE' ORDER BY 1, 2`,
  );
  assert.ok(!r.rows.some((x) => x.grantee === 'PUBLIC'), `PUBLIC can execute: ${JSON.stringify(r.rows.filter((x) => x.grantee === 'PUBLIC'))}`);
  const owner = (await functions()).rows.find((f) => f.name === 'cas_checkpoint')?.owner as string;
  const by = (name: string) => r.rows.filter((x) => x.name === name).map((x) => x.grantee).sort();
  assert.deepEqual([...new Set(r.rows.map((x) => x.name))].sort(), ['audit_canonical_flip', 'audit_reorg_log', 'audit_resync_cleared', 'cas_checkpoint', 'retire_namespace']);
  assert.deepEqual(by('cas_checkpoint'), ['indexer_writer', owner].sort());
  assert.deepEqual(by('retire_namespace'), ['indexer_writer', owner].sort());
  assert.deepEqual(by('audit_canonical_flip'), [owner], 'a trigger function: nobody calls it directly');
  assert.deepEqual(by('audit_resync_cleared'), [owner]);
  assert.deepEqual(by('audit_reorg_log'), [owner], 'P7-2 (0014): a trigger function as well');
});

test('PUBLIC (a role with no grants) and api_reader cannot call cas_checkpoint; indexer_writer can', async () => {
  const call = (c: Client) => c.query('SELECT indexer.cas_checkpoint($1, NULL, 0, 10, $2, 0)', [ns, h32(100)]);
  assert.equal(await sqlState(call(probe)), '42501', 'role with no grant (PUBLIC)');
  const reader = await db.asRole('api_reader');
  assert.equal(await sqlState(call(reader)), '42501', 'api_reader');
  const writer = await db.asRole('indexer_writer');
  assert.equal(await sqlState(call(writer)), null, 'indexer_writer');
  const s = await db.owner.query<{ h: string; r: string }>('SELECT indexed_hash AS h, dataset_revision::text AS r FROM indexer.sync_state WHERE ns = $1', [ns]);
  assert.deepEqual(s.rows[0], { h: h32(100), r: '0' }, 'only the allowed call moved the checkpoint');
});

test('a temp table named like a real one cannot hijack cas_checkpoint (pg_temp is last in its search_path)', async () => {
  const w = await db.asRole('indexer_writer');
  await w.query('CREATE TEMP TABLE sync_state (ns BIGINT, indexed_height BIGINT, indexed_hash TEXT, dataset_revision BIGINT, updated_at TIMESTAMPTZ)');
  await w.query('INSERT INTO pg_temp.sync_state VALUES ($1, NULL, NULL, 0, now())', [ns]);
  await db.owner.query('UPDATE indexer.sync_state SET indexed_height = NULL, indexed_hash = NULL, dataset_revision = 0 WHERE ns = $1', [ns]);
  const r = await w.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1, NULL, 0, 10, $2, 0) AS ok', [ns, h32(100)]);
  assert.equal(r.rows[0]?.ok, true);
  const real = await db.owner.query<{ h: string | null }>('SELECT indexed_hash AS h FROM indexer.sync_state WHERE ns = $1', [ns]);
  assert.equal(real.rows[0]?.h, h32(100), 'the REAL table moved');
  const fake = await w.query<{ h: string | null }>('SELECT indexed_hash AS h FROM pg_temp.sync_state');
  assert.equal(fake.rows[0]?.h, null, 'the temp look-alike was not touched');
});
