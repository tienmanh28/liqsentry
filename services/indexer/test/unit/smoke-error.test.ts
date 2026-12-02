/**
 * P7-2b S14: how neon-smoke reports a fatal error (src/db/smoke-error.ts). No database: the function is pure.
 * SQLSTATE 42501 gets one static hint line; nothing else changes, and nothing from the server or the URL is ever echoed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { UsageError } from '../../src/bin/usage-error.ts';
import { MigrationError } from '../../src/db/migrate.ts';
import { describeFatal, HINT_42501 } from '../../src/db/smoke-error.ts';
import { SERVICE_ROOT } from '../helpers/db-fixture.ts';

/** what node-postgres throws for a failed ALTER FUNCTION: the server message names roles, schema, even a host in some cases */
const pgError = (code: string, message: string): Error => Object.assign(new Error(message), { name: 'error', code, severity: 'ERROR', detail: 'secret-detail-zzz' });
const LEAKY = 'permission denied for schema indexer; connect postgres://app:pw-marker-zzz@db.example.invalid:5432/liq host=ep-quiet-xyz.neon.tech password=pw-marker-zzz';

test('SQLSTATE 42501: exit 3, error name and code as before, plus exactly the one static hint', () => {
  const f = describeFatal(pgError('42501', LEAKY));
  assert.equal(f.exit, 3);
  assert.deepEqual(f.json, { ok: false, error: 'error', code: '42501' });
  assert.equal(f.hint, HINT_42501);
});

test('the hint is one line, fixed text, and points at the README section that exists', () => {
  assert.ok(!HINT_42501.includes('\n'));
  assert.equal(HINT_42501, 'hint: SQLSTATE 42501 (insufficient privilege) while migrating a hosted Postgres: see services/indexer/README.md, section "Hosted Postgres bootstrap (verified on Neon, 02/12/2026)".');
  for (const bad of ['@', '://', 'neon.tech', 'password']) assert.ok(!HINT_42501.includes(bad), bad);
  const readme = readFileSync(join(SERVICE_ROOT, 'README.md'), 'utf8');
  assert.ok(readme.split('\n').includes('### Hosted Postgres bootstrap (verified on Neon, 02/12/2026)'), 'README heading named by the hint is missing');
});

test('nothing from the server message, detail, URL, host or password reaches the output', () => {
  const f = describeFatal(pgError('42501', LEAKY));
  const all = JSON.stringify(f);
  for (const s of ['pw-marker-zzz', 'secret-detail-zzz', 'neon.tech', 'db.example.invalid', 'postgres://', 'permission denied', 'ep-quiet']) assert.ok(!all.includes(s), s);
});

test('other SQLSTATEs and errors without one: no hint, same JSON as before', () => {
  for (const code of ['42P01', '28P01', '3F000', '42501 ', '42502', '', 'ECONNREFUSED']) {
    const f = describeFatal(pgError(code, LEAKY));
    assert.equal(f.hint, undefined, code);
    assert.equal(f.exit, 3);
    assert.deepEqual(f.json, { ok: false, error: 'error', ...(code === '' ? { code: '' } : { code }) });
  }
  const plain = describeFatal(new TypeError(LEAKY));
  assert.deepEqual(plain, { exit: 3, json: { ok: false, error: 'TypeError' } });
});

test('a number 42501 is not the SQLSTATE: no hint (the JSON keeps what the script always printed)', () => {
  const f = describeFatal(Object.assign(new Error(LEAKY), { code: 42501 }));
  assert.equal(f.hint, undefined);
  assert.deepEqual(f.json, { ok: false, error: 'Error', code: 42501 });
});

test('UsageError stays exit 2 and MigrationError stays exit 3 with their own message, no hint', () => {
  assert.deepEqual(describeFatal(new UsageError('LIQSENTRY_OWNER_DATABASE_URL is required')), { exit: 2, json: { ok: false, error: 'usage', message: 'LIQSENTRY_OWNER_DATABASE_URL is required' } });
  const m = describeFatal(new MigrationError('checksum mismatch for applied migration 0008_definer_hardening: file changed after it was applied'));
  assert.deepEqual(m, { exit: 3, json: { ok: false, error: 'MigrationError', message: 'checksum mismatch for applied migration 0008_definer_hardening: file changed after it was applied' } });
});

test('anything thrown that is not an Error still gives exit 3 and no hint (string, null, undefined, a number)', () => {
  for (const v of ['boom', null, undefined, 42, {}]) {
    assert.deepEqual(describeFatal(v), { exit: 3, json: { ok: false, error: 'Error' } }, String(v));
  }
  // an object that merely looks like a pg error is treated like one
  assert.equal(describeFatal({ name: 'error', code: '42501' }).hint, HINT_42501);
});
