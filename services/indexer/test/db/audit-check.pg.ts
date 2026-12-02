/**
 * P7-2 S7: scripts/audit-check.ts, run as a real child process against a real database.
 * It reads audit_log with the OWNER role (from the environment), counts the rows after a confirmed id, prints the newest 5,
 * exits 1 when there are new rows, and never prints the connection string or the password.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, SERVICE_ROOT, type TestDb } from '../helpers/db-fixture.ts';
import { addBlock, addNamespace } from '../helpers/fixtures.ts';
import type { Client } from 'pg';

let pg: PgServer;
let admin: Client;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p7-audit-admin');
});
after(async () => {
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const SCRIPT = join(SERVICE_ROOT, 'scripts/audit-check.ts');
type Run = { code: number | null; stdout: string; stderr: string; json: Record<string, unknown> };
/** the child sees PATH and exactly the variables the test gives it */
function run(args: string[], env: Record<string, string>): Promise<Run> {
  return new Promise((ok, no) => {
    const proc = spawn(process.execPath, [SCRIPT, ...args], { env: { PATH: process.env['PATH'] ?? '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    proc.stdout.on('data', (c: Buffer) => { stdout += c.toString(); });
    proc.stderr.on('data', (c: Buffer) => { stderr += c.toString(); });
    proc.on('error', no);
    proc.on('exit', (code) => {
      const last = stdout.trim().split('\n').pop() ?? '';
      let json: Record<string, unknown> = {};
      try { json = JSON.parse(last) as Record<string, unknown>; } catch { /* asserted by the tests that need it */ }
      ok({ code, stdout, stderr, json });
    });
  });
}
const ownerUrl = (db: TestDb, password = String(pg.config.password)) =>
  `postgres://${String(pg.config.user)}:${encodeURIComponent(password)}@${String(pg.config.host)}:${String(pg.config.port)}/${db.name}`;
const ENV = 'LIQSENTRY_OWNER_DATABASE_URL';
const noSecrets = (r: Run, ...secrets: string[]) => {
  for (const s of secrets) assert.ok(!(r.stdout + r.stderr).includes(s), 'a secret reached the output');
  assert.ok(!/postgres(ql)?:\/\//.test(r.stdout + r.stderr), 'a connection string reached the output');
};

/** n audit rows written by the owner (ids 1..n on a fresh database) */
async function seed(db: TestDb, n: number): Promise<number> {
  const ns = await addNamespace(db.owner);
  await db.owner.query(
    "INSERT INTO indexer.audit_log (ns, kind, old_value, new_value) SELECT $1, 'resync_cleared', 'RESYNC_REQUIRED', 'row ' || g FROM generate_series(1, $2::int) g", [ns, n]);
  return ns;
}

test('no audit rows: exit 0, nothing new, maxId 0', async () => {
  const db = await createDb(pg, admin);
  try {
    const r = await run(['0'], { [ENV]: ownerUrl(db) });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(r.json, { checked: 'audit_log', confirmedId: '0', maxId: '0', newRows: 0, latest: [] });
    noSecrets(r, String(pg.config.password));
  } finally {
    await db.drop();
  }
});

test('new rows after the confirmed id: exit 1, the count is exact, only the newest 5 are listed (newest first), the mark moves with maxId', async () => {
  const db = await createDb(pg, admin);
  try {
    await seed(db, 7);
    const ids = async (mark: string) => {
      const r = await run([mark], { [ENV]: ownerUrl(db) });
      return { code: r.code, n: r.json['newRows'], max: r.json['maxId'], ids: (r.json['latest'] as { id: string }[] | undefined)?.map((x) => x.id), stderr: r.stderr };
    };
    assert.deepEqual((({ stderr: _s, ...x }) => x)(await ids('0')), { code: 1, n: 7, max: '7', ids: ['7', '6', '5', '4', '3'] });
    assert.deepEqual((({ stderr: _s, ...x }) => x)(await ids('2')), { code: 1, n: 5, max: '7', ids: ['7', '6', '5', '4', '3'] });
    const five = await ids('5');
    assert.deepEqual((({ stderr: _s, ...x }) => x)(five), { code: 1, n: 2, max: '7', ids: ['7', '6'] });
    assert.match(five.stderr, /2 new audit_log row\(s\) after id 5/);
    assert.deepEqual((({ stderr: _s, ...x }) => x)(await ids('7')), { code: 0, n: 0, max: '7', ids: [] }, 'run again with the printed maxId: clean');
    const row = ((await run(['6'], { [ENV]: ownerUrl(db) })).json['latest'] as Record<string, unknown>[])[0];
    assert.deepEqual(row && { ...row, ns: 'x', loggedAt: 'x' }, { id: '7', ns: 'x', kind: 'resync_cleared', height: null, blockHash: null, oldValue: 'RESYNC_REQUIRED', newValue: 'row 7', dbUser: String(pg.config.user), loggedAt: 'x' });
  } finally {
    await db.drop();
  }
});

test('a confirmed id ABOVE the newest audit_log id is refused (exit 2), never reported as clean: wrong database or wrong mark', async () => {
  const db = await createDb(pg, admin);
  try {
    await seed(db, 3);
    const r = await run(['4'], { [ENV]: ownerUrl(db) });
    assert.equal(r.code, 2);
    assert.equal(r.json['error'], 'usage');
    assert.match(String(r.json['message']), /above the newest audit_log id 3/);
    const empty = await createDb(pg, admin);
    try {
      assert.equal((await run(['1'], { [ENV]: ownerUrl(empty) })).code, 2, 'an empty log has no id 1');
    } finally {
      await empty.drop();
    }
  } finally {
    await db.drop();
  }
});

test('end to end with the real trigger: a writer hiding a canonical block leaves a canonical_flip row that the check reports (exit 1)', async () => {
  const db = await createDb(pg, admin);
  try {
    const ns = await addNamespace(db.owner);
    for (const h of [10, 11, 12]) await addBlock(db.owner, ns, { hash: h * 10, height: h, parent: (h - 1) * 10 });
    assert.equal((await run(['0'], { [ENV]: ownerUrl(db) })).code, 0, 'clean before');
    const w = await db.asRole('indexer_writer');
    await w.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND height = 12', [ns]);
    const r = await run(['0'], { [ENV]: ownerUrl(db) });
    assert.equal(r.code, 1);
    assert.equal(r.json['newRows'], 1);
    const row = (r.json['latest'] as Record<string, unknown>[])[0];
    assert.equal(row?.['kind'], 'canonical_flip');
    assert.equal(row?.['height'], '12');
    assert.equal(row?.['dbUser'], 'indexer_writer');
    assert.equal(row?.['oldValue'], 'true');
    assert.equal(row?.['newValue'], 'false');
  } finally {
    await db.drop();
  }
});

test('the connection string and the password are never printed, on success or on any failure', async () => {
  const db = await createDb(pg, admin);
  try {
    await seed(db, 1);
    const pw = String(pg.config.password);
    noSecrets(await run(['0'], { [ENV]: ownerUrl(db) }), pw, String(pg.config.host + ':' + pg.config.port));

    const wrong = await run(['0'], { [ENV]: ownerUrl(db, 'not-the-password-zzz') });
    assert.equal(wrong.code, 3);
    assert.equal(wrong.json['ok'], false);
    noSecrets(wrong, pw, 'not-the-password-zzz');

    const garbage = await run(['0'], { [ENV]: 'postgres://u:secret-marker-qqq@:::notaport/x?y' });
    assert.equal(garbage.code, 3);
    noSecrets(garbage, 'secret-marker-qqq');

    // a refused connection: the driver's own message names the host and port, so those must stay out of the output
    const refused = await run(['0'], { [ENV]: 'postgres://u:secret-marker-qqq@127.0.0.1:1/none' });
    assert.equal(refused.code, 3);
    assert.equal(refused.json['ok'], false);
    noSecrets(refused, 'secret-marker-qqq', '127.0.0.1');

    const notPg = await run(['0'], { [ENV]: 'https://u:secret-marker-qqq@example.invalid/x' });
    assert.equal(notPg.code, 2);
    // the usage message itself names the expected scheme ("postgres://"), so only the given value is checked here
    for (const s of ['secret-marker-qqq', 'example.invalid', 'https://']) assert.ok(!(notPg.stdout + notPg.stderr).includes(s), 'the given URL was echoed');
  } finally {
    await db.drop();
  }
});

test('an application role gets nothing: api_reader has no access to audit_log (42501, exit 3), so no new privilege was needed or added', async () => {
  const db = await createDb(pg, admin);
  try {
    await seed(db, 1);
    for (const role of ['api_reader', 'indexer_writer'] as const) {
      const url = db.urlFor(role);
      const r = await run(['0'], { [ENV]: url });
      assert.equal(r.code, 3, role);
      assert.equal(r.json['code'], '42501', role);
      noSecrets(r, url.split(':')[2]?.split('@')[0] ?? 'no-secret-found');
    }
  } finally {
    await db.drop();
  }
});

test('usage errors exit 2 without touching the database: missing env, bad or missing confirmed id, extra arguments', async () => {
  const env = { [ENV]: 'postgres://nobody:secret-marker-qqq@127.0.0.1:1/none' };
  const cases: [string[], Record<string, string>][] = [
    [['0'], {}],
    [['0'], { [ENV]: '' }],
    [[], env],
    [['', ], env],
    [['-1'], env],
    [['abc'], env],
    [['1.5'], env],
    [['0x10'], env],
    [['1234567890123456789'], env], // 19 digits
    [['0', '1'], env],
  ];
  for (const [args, e] of cases) {
    const r = await run(args, e);
    assert.equal(r.code, 2, JSON.stringify(args));
    assert.equal(r.json['error'], 'usage', JSON.stringify(args));
    noSecrets(r, 'secret-marker-qqq');
  }
});

test('source guard: the session is READ ONLY and the script contains no statement that writes (behaviourally invisible, so checked in the source)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /'BEGIN READ ONLY'/);
  const sql = [...src.matchAll(/`([^`]*)`|'((?:SELECT|INSERT|UPDATE|DELETE|BEGIN|ROLLBACK|COMMIT)[^']*)'/g)].map((m) => m[1] ?? m[2] ?? '');
  assert.ok(sql.length >= 3);
  for (const s of sql) assert.ok(!/\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|CREATE|GRANT|COMMIT)\b/i.test(s), `write statement in the script: ${s.slice(0, 40)}`);
});
