/** P6 G5: keyset cursor = base64url JSON, scope-bound, at most 512 chars, no secret (so it proves scope, not identity). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../../src/api/errors.ts';
import { MAX_CURSOR_CHARS, decodeCursor, encodeCursor, scopeDigest, type CursorBody } from '../../src/api/cursor.ts';

const H = '0x' + 'ab'.repeat(32);
const body = (over: Partial<CursorBody> = {}): CursorBody => ({ v: 1, ns: '7', scopeDigest: scopeDigest('swaps', { poolId: H }), rev: '3', asOfHeight: '120', asOfHash: H, last: [118, 2, 5], ...over });
const expectCode = (f: () => unknown, code: string, field = 'cursor') =>
  assert.throws(f, (e: unknown) => e instanceof ApiError && e.code === code && (code === 'CURSOR_SCOPE_MISMATCH' || e.details?.field === field));

test('round trip, base64url alphabet, within the size limit', () => {
  const c = encodeCursor(body());
  assert.match(c, /^[A-Za-z0-9_-]+$/);
  assert.ok(c.length <= MAX_CURSOR_CHARS);
  assert.deepEqual(decodeCursor(c, { ns: '7', scope: scopeDigest('swaps', { poolId: H }) }), body());
});

test('scope digest depends on route and on every filter (order of keys does not matter)', () => {
  const a = scopeDigest('swaps', { poolId: H, from: 5 });
  assert.equal(a, scopeDigest('swaps', { from: 5, poolId: H }));
  assert.notEqual(a, scopeDigest('activity', { poolId: H, from: 5 }));
  assert.notEqual(a, scopeDigest('swaps', { poolId: H, from: 6 }));
  assert.notEqual(a, scopeDigest('swaps', { poolId: H }));
  assert.equal(a, scopeDigest('swaps', { poolId: H, from: 5, to: undefined }), 'an absent filter does not count');
  assert.match(a, /^[0-9a-f]{16}$/);
});

test('a cursor made for another namespace or another query is CURSOR_SCOPE_MISMATCH (400)', () => {
  const c = encodeCursor(body());
  expectCode(() => decodeCursor(c, { ns: '8', scope: scopeDigest('swaps', { poolId: H }) }), 'CURSOR_SCOPE_MISMATCH');
  expectCode(() => decodeCursor(c, { ns: '7', scope: scopeDigest('swaps', { poolId: '0x' + 'cd'.repeat(32) }) }), 'CURSOR_SCOPE_MISMATCH');
});

test('forged, truncated, oversized and wrongly shaped cursors are INVALID_INPUT', () => {
  const ok = { ns: '7', scope: scopeDigest('swaps', { poolId: H }) };
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const good = encodeCursor(body());
  for (const c of ['', 'not base64 !!', good.slice(0, 20), good + 'A', 'A'.repeat(MAX_CURSOR_CHARS + 1), enc('str'), enc(null), enc([]), enc({}), '%%%', enc({ ...body(), v: 2 }), enc({ ...body(), last: [1, 2] }), enc({ ...body(), last: [-1, 0, 0] }),
    enc({ ...body(), last: [1, 2, -3] }), enc({ ...body(), last: ['1', 2, 3] }), enc({ ...body(), last: [1.5, 2, 3] }), enc({ ...body(), asOfHash: 'zz' }), enc({ ...body(), asOfHeight: '-1' }), enc({ ...body(), rev: 'x' }),
    enc({ ...body(), scopeDigest: 'nothex' }), enc({ ...body(), extra: 1 }), enc({ ...body(), ns: 7 })]) {
    expectCode(() => decodeCursor(c, ok), 'INVALID_INPUT');
  }
});

test('only the canonical encoding is accepted (no alternative spellings of the same bytes), and padding cannot get past the size limit', () => {
  let tried = 0;
  for (const ns of ['7', '77', '777', '7777']) {
    const good = encodeCursor(body({ ns }));
    const bytes = Buffer.from(good, 'base64url');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (const ch of alphabet) {
      const alt = good.slice(0, -1) + ch;
      if (alt !== good && Buffer.from(alt, 'base64url').equals(bytes)) {
        tried++;
        expectCode(() => decodeCursor(alt, { ns, scope: body().scopeDigest }), 'INVALID_INPUT');
      }
    }
  }
  assert.ok(tried >= 3, `alternative spellings exercised (${tried})`);
  const padded = Buffer.from(JSON.stringify(body()).replace('{', '{' + ' '.repeat(600))).toString('base64url');
  assert.ok(padded.length > MAX_CURSOR_CHARS);
  expectCode(() => decodeCursor(padded, { ns: '7', scope: body().scopeDigest }), 'INVALID_INPUT');
});
