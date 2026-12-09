import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { feeDigits, fmt } from '../src/lib/format.ts';

/**
 * P7-6c-4 G3: the "Uncollected fees" row of a position card showed token0 with 8 fraction digits and token1 with 6, whatever the token:
 * 8 digits mean nothing for MockUSDC (6 decimals), and an 18-decimal token1 got fewer digits than the same token as token0.
 * Each side now uses feeDigits(decimals) = min(8, decimals): never more digits than the token has.
 */
test('feeDigits: min(8, decimals), never above the token decimals', () => {
  assert.equal(feeDigits(6), 6); // MockUSDC
  assert.equal(feeDigits(18), 8); // mWETH
  assert.equal(feeDigits(8), 8);
  assert.equal(feeDigits(2), 2);
  assert.equal(feeDigits(0), 0);
  for (let d = 0; d <= 36; d++) assert.ok(feeDigits(d) <= d && feeDigits(d) <= 8, `decimals ${d}`);
});

test('fee amounts with the token\'s own digits: 6-decimal and 18-decimal tokens', () => {
  // 6 decimals (MockUSDC): the smallest unit is shown as is
  assert.equal(fmt(1n, 6, feeDigits(6)), '0.000001');
  assert.equal(fmt(1_234_567n, 6, feeDigits(6)), '1.234567');
  assert.equal(fmt(0n, 6, feeDigits(6)), '0');
  // 18 decimals (mWETH): 8 fraction digits, cut; below the 8-digit step reads "< 0.00000001"
  assert.equal(fmt(95_954_606_205n, 18, feeDigits(18)), '0.00000009');
  assert.equal(fmt(1_234_567_891_234_567_891n, 18, feeDigits(18)), '1.23456789');
  assert.equal(fmt(1n, 18, feeDigits(18)), '< 0.00000001');
  assert.equal(fmt(0n, 18, feeDigits(18)), '0');
});

test('PositionItem fee row: both sides use feeDigits of their own token, no hard-coded digit count', () => {
  const src = readFileSync(join(import.meta.dirname, '..', 'src', 'features', 'liquidity', 'PositionItem.tsx'), 'utf8');
  const start = src.indexOf("<Row label={t('lp.pos.fees')}");
  assert.ok(start > 0, 'fee row found');
  const row = src.slice(start, src.indexOf('</Row>', start));
  assert.ok(row.includes('fmt(p.uncollectedFees.amount0, t0.decimals, feeDigits(t0.decimals))'), row);
  assert.ok(row.includes('fmt(p.uncollectedFees.amount1, t1.decimals, feeDigits(t1.decimals))'), row);
  assert.doesNotMatch(row, /decimals, \d/, 'no literal digit count');
});
