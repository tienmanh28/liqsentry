/** P6 G2: the hand-written migration runner against real PostgreSQL 17. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { applyMigrations } from '../../src/db/migrate.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, MIGRATIONS_DIR, type TestDb } from '../helpers/db-fixture.ts';

let pg: PgServer;
let admin: Client;
const dbs: TestDb[] = [];
const dirs: string[] = [];
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
});
after(async () => {
  for (const d of dbs) await d.drop().catch(() => undefined);
  for (const d of dirs) await rm(d, { recursive: true, force: true });
  await admin?.end().catch(() => undefined);
  pg?.stop();
});
const empty = async () => {
  const d = await createDb(pg, admin, { migrate: false });
  dbs.push(d);
  return d;
};
const tmpDir = async () => {
  const d = await mkdtemp(join(tmpdir(), 'lsq-mig-'));
  dirs.push(d);
  return d;
};
const sha = (s: Buffer) => createHash('sha256').update(s).digest('hex');
const applied = async (c: Client) =>
  (await c.query<{ version: string; checksum: string; applied_at: string }>('SELECT version, checksum, applied_at::text FROM indexer.schema_migrations ORDER BY version')).rows;

test('applies every file from an empty database, in order, with the SHA-256 of the file', async () => {
  const db = await empty();
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.length >= 6, `expected the schema migrations, found ${files.length}`);
  const done = await applyMigrations(db.owner, MIGRATIONS_DIR);
  assert.deepEqual(done, files.map((f) => f.replace(/\.sql$/, '')));
  const rows = await applied(db.owner);
  assert.deepEqual(rows.map((r) => r.version), done);
  for (const f of files) {
    const want = sha(await readFile(join(MIGRATIONS_DIR, f)));
    assert.equal(rows.find((r) => `${r.version}.sql` === f)?.checksum, want, `checksum of ${f}`);
  }
  const t = await db.owner.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'indexer'");
  assert.ok((t.rows[0] as { n: number }).n >= 12, 'tables and views exist');
});

test('running again is a no-op (nothing applied, rows untouched)', async () => {
  const db = await empty();
  await applyMigrations(db.owner, MIGRATIONS_DIR);
  const before = await applied(db.owner);
  assert.deepEqual(await applyMigrations(db.owner, MIGRATIONS_DIR), []);
  assert.deepEqual(await applied(db.owner), before);
});

test('a changed checksum of an applied migration is refused and nothing changes', async () => {
  const db = await empty();
  const dir = await tmpDir();
  await cp(MIGRATIONS_DIR, dir, { recursive: true });
  await applyMigrations(db.owner, dir);
  const before = await applied(db.owner);
  const first = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()[0] as string;
  await writeFile(join(dir, first), `${await readFile(join(dir, first), 'utf8')}\n-- edited after apply\n`);
  await assert.rejects(applyMigrations(db.owner, dir), /checksum/i);
  assert.deepEqual(await applied(db.owner), before);
});

test('each migration is one transaction: a failing file leaves no trace and is not recorded', async () => {
  const db = await empty();
  const dir = await tmpDir();
  await writeFile(join(dir, '0001_ok.sql'), 'CREATE TABLE ok_t (id INT);\n');
  await writeFile(join(dir, '0002_bad.sql'), 'CREATE TABLE half_t (id INT);\nSELECT 1/0;\n');
  await assert.rejects(applyMigrations(db.owner, dir), /division by zero/);
  assert.deepEqual((await applied(db.owner)).map((r) => r.version), ['0001_ok']);
  const half = await db.owner.query("SELECT to_regclass('indexer.half_t') AS t");
  assert.equal((half.rows[0] as { t: string | null }).t, null, 'half-applied DDL rolled back');
  assert.ok((await db.owner.query("SELECT to_regclass('indexer.ok_t') AS t")).rows[0]?.['t'], 'earlier migration kept');
});

test('drift is refused: applied migration whose file vanished, and a new file older than the last applied', async () => {
  const db = await empty();
  const dir = await tmpDir();
  await writeFile(join(dir, '0001_a.sql'), 'CREATE TABLE a_t (id INT);\n');
  await writeFile(join(dir, '0003_c.sql'), 'CREATE TABLE c_t (id INT);\n');
  await applyMigrations(db.owner, dir);
  await writeFile(join(dir, '0002_b.sql'), 'CREATE TABLE b_t (id INT);\n');
  await assert.rejects(applyMigrations(db.owner, dir), /order|older|gap/i);
  await rm(join(dir, '0002_b.sql'));
  await rm(join(dir, '0001_a.sql'));
  await assert.rejects(applyMigrations(db.owner, dir), /missing/i);
  assert.equal((await applied(db.owner)).length, 2);
});

test('bad file names are refused before anything runs', async () => {
  const db = await empty();
  const dir = await tmpDir();
  await writeFile(join(dir, '0001_ok.sql'), 'CREATE TABLE ok_t (id INT);\n');
  await writeFile(join(dir, 'oops.sql'), 'SELECT 1;\n');
  await assert.rejects(applyMigrations(db.owner, dir), /file name/i);
  const t = await db.owner.query("SELECT to_regclass('indexer.schema_migrations') AS t");
  assert.ok(!(t.rows[0] as { t: string | null }).t || (await applied(db.owner)).length === 0, 'nothing applied');
});

test('two runners at once apply each migration exactly once', async () => {
  const db = await empty();
  const second = await connect(db.config, 'p6-owner-2');
  try {
    const [a, b] = await Promise.all([applyMigrations(db.owner, MIGRATIONS_DIR), applyMigrations(second, MIGRATIONS_DIR)]);
    assert.equal(a.length + b.length, (await applied(db.owner)).length, 'sum of applied == rows; no migration ran twice');
  } finally {
    await second.end();
  }
});
