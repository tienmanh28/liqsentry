/** P6 G8-1a: the default CORS origin of the read API is the web dev server (127.0.0.1:5317), and a bad value is refused. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_API_ORIGIN, resolveApiOrigin, UsageError } from '../../src/bin/env.ts';

test('default origin is the web dev server on 5317 (not 5173)', () => {
  assert.equal(DEFAULT_API_ORIGIN, 'http://127.0.0.1:5317');
  assert.equal(resolveApiOrigin({}), 'http://127.0.0.1:5317');
  assert.equal(resolveApiOrigin({ LIQSENTRY_API_ORIGIN: undefined }), 'http://127.0.0.1:5317');
});

test('an explicit origin wins over the default (the preview server on 5318)', () => {
  assert.equal(resolveApiOrigin({ LIQSENTRY_API_ORIGIN: 'http://127.0.0.1:5318' }), 'http://127.0.0.1:5318');
});

test('a value that is not a bare origin is refused (path, wildcard, empty), and the message names the new default', () => {
  for (const bad of ['*', 'http://127.0.0.1:5317/', 'http://127.0.0.1:5317/x', 'ftp://x', '', 'http://a b']) {
    assert.throws(() => resolveApiOrigin({ LIQSENTRY_API_ORIGIN: bad }), (e: unknown) => e instanceof UsageError && e.message.includes('http://127.0.0.1:5317'), bad);
  }
});
