/** P6 G5: the error table (code -> status, retryable) and the sanitised body. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, errorBody, httpStatus, internalBody, type ErrorCode } from '../../src/api/errors.ts';

const TABLE: Record<ErrorCode, [number, boolean]> = {
  INVALID_INPUT: [400, false], SCOPE_MISMATCH: [400, false], CURSOR_SCOPE_MISMATCH: [400, false],
  UNSUPPORTED_POOL: [404, false], NOT_FOUND: [404, false], METHOD_NOT_ALLOWED: [405, false],
  STALE_CURSOR: [409, false], URI_TOO_LONG: [414, false], HEADERS_TOO_LARGE: [431, false],
  RATE_LIMITED: [429, true], NOT_READY: [503, true], RESYNC_REQUIRED: [503, true], INDEX_INCOMPLETE: [503, true], INTERNAL: [500, false],
};

test('every code has the documented HTTP status and retryable flag', () => {
  for (const [code, [status, retryable]] of Object.entries(TABLE) as [ErrorCode, [number, boolean]][]) {
    const e = new ApiError(code, 'm');
    assert.equal(httpStatus(code), status, code);
    assert.equal(e.retryable, retryable, code);
  }
});

test('error body: code, message, requestId, retryable, details; meta kept beside it', () => {
  const e = new ApiError('INVALID_INPUT', 'bad value', { field: 'limit', reason: 'out_of_range' });
  assert.deepEqual(errorBody(e, 'req-1', { apiVersion: 'v1' }), {
    error: { code: 'INVALID_INPUT', message: 'bad value', requestId: 'req-1', retryable: false, details: { field: 'limit', reason: 'out_of_range' } },
    meta: { apiVersion: 'v1' },
  });
});

test('an unexpected exception becomes INTERNAL with no message, stack, SQL or path', () => {
  const sneaky = new Error('relation "indexer.swaps" does not exist at /home/tienm/x.ts:3 SELECT * FROM swaps');
  const b = internalBody('req-2', { apiVersion: 'v1' });
  const text = JSON.stringify(b);
  assert.equal(b.error.code, 'INTERNAL');
  assert.equal(b.error.requestId, 'req-2');
  assert.equal(b.error.retryable, false);
  assert.ok(!text.includes(sneaky.message) && !/SELECT|\/home|\.ts|stack/i.test(text), text);
});
