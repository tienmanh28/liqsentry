import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RpcRequestError } from 'viem';
import { LiqSentryError } from '../../../packages/sdk/src/index.ts';
import { errorText, sdkErrorText } from '../src/lib/errors.ts';

/** P7-6c-1 G1: an SDK error is shown once as "CODE: message" (no repeated "[CODE]") and keeps a short form of its cause. */

const pruned = (): RpcRequestError =>
  new RpcRequestError({ body: { method: 'eth_getLogs' }, error: { code: 4444, message: 'pruned history unavailable' }, url: 'https://rpc.sepolia.example' });

test('sdkErrorText: the code prefix is not repeated', () => {
  const text = sdkErrorText(new LiqSentryError('INVALID_INPUT', 'budget too small for this range'), 'x');
  assert.equal(text, 'INVALID_INPUT: budget too small for this range');
  assert.doesNotMatch(text, /\[INVALID_INPUT\]/);
});

test('sdkErrorText: an RPC cause is shown short, with its JSON-RPC code (the pruned-history case of P7-6c)', () => {
  const e = new LiqSentryError('MISSING_REQUIRED_DATA', 'getLogs failed for blocks 12262775-12264774; index kept up to none', { from: 1n, to: 2n }, pruned());
  const text = sdkErrorText(e, 'x');
  assert.equal(text, 'MISSING_REQUIRED_DATA: getLogs failed for blocks 12262775-12264774; index kept up to none (RPC: pruned history unavailable (4444))');
  assert.doesNotMatch(text, /https?:\/\//, 'the RPC URL is not repeated in the text');
  assert.doesNotMatch(text, /\n/);
});

test('sdkErrorText: a plain Error cause keeps its first line only, capped; no cause adds nothing', () => {
  const e = new LiqSentryError('MISSING_REQUIRED_DATA', 'x failed', {}, new Error(`fetch failed\nstack-ish second line ${'y'.repeat(50)}`));
  assert.equal(sdkErrorText(e, 'f'), 'MISSING_REQUIRED_DATA: x failed (fetch failed)');
  const long = new LiqSentryError('MISSING_REQUIRED_DATA', 'x failed', {}, new Error('z'.repeat(500)));
  assert.ok(sdkErrorText(long, 'f').length < 'MISSING_REQUIRED_DATA: x failed'.length + 140);
  assert.equal(sdkErrorText(new LiqSentryError('MISSING_REQUIRED_DATA', 'x failed', {}, 'not an error'), 'f'), 'MISSING_REQUIRED_DATA: x failed');
});

test('errorText: SDK errors go through the same short form; non-SDK values unchanged', () => {
  assert.equal(errorText(new LiqSentryError('INVALID_INPUT', 'bad'), 'f'), 'INVALID_INPUT: bad');
  assert.equal(errorText(new Error('plain'), 'f'), 'plain');
  assert.equal(errorText(42, 'f'), 'f');
});
