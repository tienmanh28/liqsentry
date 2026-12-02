/**
 * P7-2 S9: scripts/neon-smoke.ts against the throwaway LOCAL Postgres (it never connects anywhere else).
 * GREEN: a fresh database is migrated 0001..0015 by the script and every catalog check passes. SELF-CHECK BY MUTATION: the
 * catalog is tampered with after a green run (one change at a time, undone afterwards) and the script must exit 1 and name
 * the right check; a script that always said PASS would be caught here.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, SERVICE_ROOT, type TestDb } from '../helpers/db-fixture.ts';
import type { Client } from 'pg';

let pg: PgServer;
let admin: Client;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p7-smoke-admin');
});
after(async () => {
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const SCRIPT = join(SERVICE_ROOT, 'scripts/neon-smoke.ts');
const ENV = 'LIQSENTRY_OWNER_DATABASE_URL';
type Run = { code: number | null; stdout: string; stderr: string; json: Record<string, unknown>; failedIds: string[] };
function run(args: string[], env: Record<string, string>): Promise<Run> {
  return new Promise((ok, no) => {
    const proc = spawn(process.execPath, [SCRIPT, ...args], { env: { PATH: process.env['PATH'] ?? '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    proc.stdout.on('data', (c: Buffer) => { stdout += c.toString(); });
    proc.stderr.on('data', (c: Buffer) => { stderr += c.toString(); });
    proc.on('error', no);
    proc.on('exit', (code) => {
      let json: Record<string, unknown> = {};
      try { json = JSON.parse(stdout.trim().split('\n').pop() ?? '') as Record<string, unknown>; } catch { /* asserted where needed */ }
      const failedIds = [...stdout.matchAll(/^FAIL (C\d+) /gm)].map((m) => m[1] as string);
      ok({ code, stdout, stderr, json, failedIds });
    });
  });
}
const ownerUrl = (db: TestDb, password = String(pg.config.password)) =>
  `postgres://${String(pg.config.user)}:${encodeURIComponent(password)}@${String(pg.config.host)}:${String(pg.config.port)}/${db.name}`;
const noSecrets = (r: Run, ...secrets: string[]) => {
  for (const s of secrets) assert.ok(!(r.stdout + r.stderr).includes(s), 'a secret reached the output');
  assert.ok(!/postgres(ql)?:\/\//.test(r.stdout + r.stderr), 'a connection string reached the output');
};
const dump = (r: Run) => `exit ${String(r.code)}\n${r.stdout}\n${r.stderr}`;

/** a fresh, NOT yet migrated database */
const fresh = () => createDb(pg, admin, { migrate: false });

test('GREEN on a fresh local database: the script applies 0001..0015 itself, prints the version, and all checks pass (exit 0)', async () => {
  const db = await fresh();
  try {
    const r = await run([], { [ENV]: ownerUrl(db) });
    assert.equal(r.code, 0, dump(r));
    assert.match(r.stdout, /^version: PostgreSQL 17\./m);
    assert.equal((r.json['applied'] as string[]).length, 15);
    assert.deepEqual((r.json['applied'] as string[]).slice(0, 1).concat((r.json['applied'] as string[]).slice(-1)), ['0001_types', '0015_head_regressed_chain']);
    assert.equal(r.json['failed'], 0);
    assert.equal(r.json['checks'], 14);
    assert.equal((r.stdout.match(/^PASS /gm) ?? []).length, 14);
    assert.ok(!/^FAIL /m.test(r.stdout));
    noSecrets(r, String(pg.config.password), String(pg.config.host + ':' + pg.config.port));
    // second run: idempotent, nothing applied, still green; --check-only applies nothing and is green too
    const again = await run([], { [ENV]: ownerUrl(db) });
    assert.equal(again.code, 0, dump(again));
    assert.deepEqual(again.json['applied'], []);
    const only = await run(['--check-only'], { [ENV]: ownerUrl(db) });
    assert.equal(only.code, 0, dump(only));
    assert.equal(only.json['checkOnly'], true);
  } finally {
    await db.drop();
  }
});

test('--check-only on a database with no migrations is not green (exit 3, undefined table), and it wrote nothing', async () => {
  const db = await fresh();
  try {
    const r = await run(['--check-only'], { [ENV]: ownerUrl(db) });
    assert.equal(r.code, 3, dump(r));
    assert.equal(r.json['code'], '42P01', 'undefined table: indexer.schema_migrations');
    const n = (await db.owner.query<{ n: string }>("SELECT count(*)::text AS n FROM pg_namespace WHERE nspname = 'indexer'")).rows[0]?.n;
    assert.equal(n, '0', 'no schema was created');
  } finally {
    await db.drop();
  }
});

type Tamper = { name: string; up: string[]; down: string[]; fails: string[] };
const CAS = 'indexer.cas_checkpoint(bigint, indexer.hash32, bigint, bigint, indexer.hash32, bigint)';
const TAMPERS: Tamper[] = [
  { name: 'drop the 0015 chain guard', up: ['DROP TRIGGER reorg_log_reason_chain ON indexer.reorg_log'], down: [], fails: ['C10'] },
  { name: 'drop the 0014 reorg_log audit trigger', up: ['DROP TRIGGER reorg_log_backed_audit ON indexer.reorg_log'], down: [], fails: ['C10'] },
  { name: 'drop a TRUNCATE guard', up: ['DROP TRIGGER swaps_no_truncate ON indexer.swaps'], down: [], fails: ['C10'] },
  { name: 'drop an LQ001 guard', up: ['DROP TRIGGER raw_logs_dup ON indexer.raw_logs'], down: [], fails: ['C10'] },
  { name: 'drop an LQ002 guard', up: ['DROP TRIGGER blocks_update ON indexer.blocks'], down: [], fails: ['C10'] },
  { name: 'disable a trigger', up: ['ALTER TABLE indexer.audit_log DISABLE TRIGGER audit_log_append_only'], down: ['ALTER TABLE indexer.audit_log ENABLE TRIGGER audit_log_append_only'], fails: ['C10'] },
  { name: 'the audit trigger no longer deferred', up: ['DROP TRIGGER blocks_canonical_audit ON indexer.blocks',
    'CREATE TRIGGER blocks_canonical_audit AFTER UPDATE OF canonical ON indexer.blocks FOR EACH ROW WHEN (OLD.canonical IS DISTINCT FROM NEW.canonical) EXECUTE FUNCTION indexer.audit_canonical_flip()'], down: [], fails: ['C10'] },
  { name: 'PUBLIC may execute cas_checkpoint', up: [`GRANT EXECUTE ON FUNCTION ${CAS} TO PUBLIC`], down: [`REVOKE EXECUTE ON FUNCTION ${CAS} FROM PUBLIC`], fails: ['C08'] },
  { name: 'api_reader may execute a definer function', up: ['GRANT EXECUTE ON FUNCTION indexer.retire_namespace(bigint, text) TO api_reader'], down: ['REVOKE EXECUTE ON FUNCTION indexer.retire_namespace(bigint, text) FROM api_reader'], fails: ['C09'] },
  { name: 'a definer function owned by the (super)user role', up: [`ALTER FUNCTION ${CAS} OWNER TO CURRENT_USER`], down: [`ALTER FUNCTION ${CAS} OWNER TO indexer_definer`], fails: ['C06'] },
  { name: 'search_path of a definer function not pinned', up: [`ALTER FUNCTION ${CAS} RESET search_path`], down: [`ALTER FUNCTION ${CAS} SET search_path = pg_catalog, indexer, pg_temp`], fails: ['C07'] },
  { name: 'indexer_definer made a superuser', up: ['ALTER ROLE indexer_definer SUPERUSER'], down: ['ALTER ROLE indexer_definer NOSUPERUSER'], fails: ['C03', 'C06'] },
  { name: 'indexer_definer may log in', up: ['ALTER ROLE indexer_definer LOGIN'], down: ['ALTER ROLE indexer_definer NOLOGIN'], fails: ['C04'] },
  { name: 'api_reader reads a base table', up: ['GRANT SELECT ON indexer.blocks TO api_reader'], down: ['REVOKE SELECT ON indexer.blocks FROM api_reader'], fails: ['C11'] },
  { name: 'api_reader reads one column of audit_log', up: ['GRANT SELECT (kind) ON indexer.audit_log TO api_reader'], down: ['REVOKE SELECT (kind) ON indexer.audit_log FROM api_reader'], fails: ['C11', 'C13'] },
  { name: 'api_reader can write a view', up: ['GRANT DELETE ON indexer.v_swaps TO api_reader'], down: ['REVOKE DELETE ON indexer.v_swaps FROM api_reader'], fails: ['C11'] },
  { name: 'api_reader lost one designated view', up: ['REVOKE SELECT ON indexer.v_swaps FROM api_reader'], down: ['GRANT SELECT ON indexer.v_swaps TO api_reader'], fails: ['C11'] },
  { name: 'indexer_writer may delete facts', up: ['GRANT DELETE ON indexer.swaps TO indexer_writer'], down: ['REVOKE DELETE ON indexer.swaps FROM indexer_writer'], fails: ['C12'] },
  { name: 'indexer_writer may read audit_log', up: ['GRANT SELECT ON indexer.audit_log TO indexer_writer'], down: ['REVOKE SELECT ON indexer.audit_log FROM indexer_writer'], fails: ['C12', 'C13'] },
  { name: 'PUBLIC may read audit_log', up: ['GRANT SELECT ON indexer.audit_log TO PUBLIC'], down: ['REVOKE SELECT ON indexer.audit_log FROM PUBLIC'], fails: ['C13'] },
  { name: 'a view is not a security_barrier view', up: ['ALTER VIEW indexer.v_swaps RESET (security_barrier)'], down: ['ALTER VIEW indexer.v_swaps SET (security_barrier = true)'], fails: ['C14'] },
  { name: 'a migration record is gone', up: ["DELETE FROM indexer.schema_migrations WHERE version = '0015_head_regressed_chain'"], down: [], fails: ['C02'] },
];

test('SELF-CHECK BY MUTATION: every tampering of the catalog that can be undone in place turns the script red (exit 1) on the right check; undoing it turns it green again', async () => {
  const db = await fresh();
  try {
    const green = await run([], { [ENV]: ownerUrl(db) });
    assert.equal(green.code, 0, dump(green));
    for (const m of TAMPERS.filter((x) => x.down.length > 0)) {
      for (const s of m.up) await db.owner.query(s);
      try {
        const r = await run(['--check-only'], { [ENV]: ownerUrl(db) });
        assert.equal(r.code, 1, `${m.name}: expected exit 1\n${dump(r)}`);
        for (const id of m.fails) assert.ok(r.failedIds.includes(id), `${m.name}: expected ${id} to fail, got ${r.failedIds.join(',')}`);
        assert.equal(r.json['failed'], r.failedIds.length, m.name);
        noSecrets(r, String(pg.config.password));
      } finally {
        for (const s of m.down) await db.owner.query(s);
      }
      const back = await run(['--check-only'], { [ENV]: ownerUrl(db) });
      assert.equal(back.code, 0, `${m.name}: not green after undo\n${dump(back)}`);
    }
  } finally {
    await db.drop().catch(() => undefined);
  }
});

test('tamperings that cannot be undone in place are checked on a database of their own (dropped trigger, missing migration record)', async () => {
  for (const m of TAMPERS.filter((x) => x.down.length === 0)) {
    const db = await fresh();
    try {
      assert.equal((await run([], { [ENV]: ownerUrl(db) })).code, 0);
      for (const s of m.up) await db.owner.query(s);
      const r = await run(['--check-only'], { [ENV]: ownerUrl(db) });
      assert.equal(r.code, 1, `${m.name}\n${dump(r)}`);
      for (const id of m.fails) assert.ok(r.failedIds.includes(id), `${m.name}: expected ${id}, got ${r.failedIds.join(',')}`);
    } finally {
      await db.drop();
    }
  }
});

test('a migration file changed after it was applied, and a missing database role: exit 3, no connection string or password in the output', async () => {
  const db = await fresh();
  try {
    assert.equal((await run([], { [ENV]: ownerUrl(db) })).code, 0);
    await db.owner.query("UPDATE indexer.schema_migrations SET checksum = repeat('0', 64) WHERE version = '0003_facts'");
    const r = await run([], { [ENV]: ownerUrl(db) });
    assert.equal(r.code, 3, dump(r));
    assert.equal(r.json['error'], 'MigrationError');
    assert.match(String(r.json['message']), /checksum mismatch for applied migration 0003_facts/);
    noSecrets(r, String(pg.config.password));
    const wrong = await run([], { [ENV]: ownerUrl(db, 'not-the-password-zzz') });
    assert.equal(wrong.code, 3);
    noSecrets(wrong, String(pg.config.password), 'not-the-password-zzz');
    const refused = await run([], { [ENV]: 'postgres://u:secret-marker-qqq@127.0.0.1:1/none' });
    assert.equal(refused.code, 3);
    noSecrets(refused, 'secret-marker-qqq', '127.0.0.1');
  } finally {
    await db.drop();
  }
});

test('a non-superuser owner that cannot CREATE ROLE: migration fails with SQLSTATE 42501, exit 3, ONE static hint line, JSON last, no secret or server message', async () => {
  const db = await fresh();
  const role = `lsq_nosu_${db.name.slice(4)}`;
  const password = 'nosu-pw-marker-zzz';
  try {
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEROLE NOCREATEDB`);
    await admin.query(`ALTER DATABASE ${db.name} OWNER TO ${role}`);
    const url = `postgres://${role}:${password}@${String(pg.config.host)}:${String(pg.config.port)}/${db.name}`;
    const r = await run([], { [ENV]: url });
    assert.equal(r.code, 3, dump(r));
    assert.equal(r.json['code'], '42501', dump(r));
    const hints = r.stdout.split('\n').filter((l) => l.startsWith('hint: '));
    assert.equal(hints.length, 1, dump(r));
    assert.match(hints[0] as string, /^hint: SQLSTATE 42501 .*"Hosted Postgres bootstrap \(verified on Neon, 02\/12\/2026\)"\.$/);
    assert.ok(r.stdout.trim().split('\n').at(-1)?.startsWith('{'), 'the JSON line is not last');
    assert.deepEqual(Object.keys(r.json).sort(), ['code', 'error', 'ok']);
    noSecrets(r, password, String(pg.config.password), String(pg.config.host + ':' + pg.config.port));
    assert.ok(!/permission denied/i.test(r.stdout + r.stderr), 'the server message reached the output');
    // an ordinary run (a superuser owner) never prints the hint
    const db2 = await fresh();
    try {
      const ok = await run([], { [ENV]: ownerUrl(db2) });
      assert.equal(ok.code, 0, dump(ok));
      assert.ok(!ok.stdout.includes('hint: '));
    } finally {
      await db2.drop();
    }
  } finally {
    await db.drop();
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
  }
});

test('usage errors exit 2 without touching a database: missing env, non-postgres URL, unknown argument, bad LIQSENTRY_DB_TLS, ssl option in the URL', async () => {
  const url = 'postgres://nobody:secret-marker-qqq@127.0.0.1:1/none';
  const cases: [string[], Record<string, string>][] = [
    [[], {}],
    [[], { [ENV]: '' }],
    [[], { [ENV]: 'https://u:secret-marker-qqq@example.invalid/x' }],
    [['--apply'], { [ENV]: url }],
    [['--check-only', 'x'], { [ENV]: url }],
    [[], { [ENV]: url, LIQSENTRY_DB_TLS: 'require' }],
    [[], { [ENV]: `${url}?sslmode=disable` }],
  ];
  for (const [args, env] of cases) {
    const r = await run(args, env);
    assert.equal(r.code, 2, JSON.stringify([args, Object.keys(env)]));
    assert.equal(r.json['error'], 'usage');
    for (const s of ['secret-marker-qqq', 'example.invalid']) assert.ok(!(r.stdout + r.stderr).includes(s), 'the given URL was echoed');
  }
});

test('source guard: the checks run in a READ ONLY transaction; the only writer is the repository migration runner; nothing is connected to but LIQSENTRY_OWNER_DATABASE_URL', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /'BEGIN READ ONLY'/);
  assert.match(src, /applyMigrations\(db, MIGRATIONS_DIR\)/);
  const sql = [...src.matchAll(/`([^`]*)`|"([^"]*)"/g)].map((m) => m[1] ?? m[2] ?? '').filter((s) => /\bSELECT\b/i.test(s));
  assert.ok(sql.length >= 20);
  for (const s of sql) assert.ok(!/\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|COMMIT)\b/.test(s.replace(/'[^']*'/g, "''").replace(/\bcurrent_user\b/g, '')), `write-like text in a query: ${s.slice(0, 60)}`);
  assert.ok(!/process\.env\[['"](?!LIQSENTRY_OWNER_DATABASE_URL|LIQSENTRY_DB_TLS)/.test(src), 'reads an unexpected environment variable');
  assert.ok(!/https?:\/\//.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'a URL literal in the code');
});
