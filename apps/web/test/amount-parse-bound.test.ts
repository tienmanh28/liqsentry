import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTokenAmount } from '../src/app/swap.ts';

/**
 * TH-011 (P7-F5a): the amount parser's upper bound. A value must fit in uint128 (the SDK and the v4 core
 * refuse 2^128 and above), so the parser accepts 2^128 - 1 base units and refuses 2^128, for 18 and 6
 * decimals. The decimal strings are written out by hand from 2^128 = 340282366920938463463374607431768211456,
 * not produced with parseUnits, so they are independent vectors for the boundary.
 */
const MAX = 340282366920938463463374607431768211455n; // 2^128 - 1

test('TH-011 parser bound, 18 decimals: 2^128 - 1 base units accepted, 2^128 refused as too large', () => {
  assert.equal(MAX, 2n ** 128n - 1n);
  assert.deepEqual(parseTokenAmount('340282366920938463463.374607431768211455', 18), { ok: true, value: MAX });
  assert.deepEqual(parseTokenAmount('340282366920938463463.374607431768211456', 18), { ok: false, error: 'amount too large' });
  assert.deepEqual(parseTokenAmount('340282366920938463464', 18), { ok: false, error: 'amount too large' });
});

test('TH-011 parser bound, 6 decimals: 2^128 - 1 base units accepted, 2^128 refused as too large', () => {
  assert.deepEqual(parseTokenAmount('340282366920938463463374607431768.211455', 6), { ok: true, value: MAX });
  assert.deepEqual(parseTokenAmount('340282366920938463463374607431768.211456', 6), { ok: false, error: 'amount too large' });
  // The same text read with 18 decimals instead of 6 is 10^12 times larger and lands above the bound.
  assert.deepEqual(parseTokenAmount('340282366920938463463374607431768.211455', 18), { ok: false, error: 'amount too large' });
});
