import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fmt, fmtCeil } from '../src/lib/format.ts';

/**
 * P7-6c-3 G2: a token amount that is NOT zero but below the smallest shown step must never read "0". The Owner saw "Uncollected fees: 0 MockUSDC +
 * 0 mWETH" while the position held 95,954,606,205 wei of mWETH (about 9.6e-8). fmt now shows "< 0.000001" (the step for its `max` fraction digits);
 * exactly zero still reads "0", and every other value is shown as before (cut, never rounded up).
 */
const WETH = 18; // mWETH
const USDC = 6; // MockUSDC

test('zero is "0" for 18 and 6 decimals', () => {
  assert.equal(fmt(0n, WETH), '0');
  assert.equal(fmt(0n, USDC), '0');
  assert.equal(fmt(0n, WETH, 2), '0');
});

test('1 wei (18 decimals) and the Owner\'s fee 95954606205 wei read "< 0.000001", not "0"', () => {
  assert.equal(fmt(1n, WETH), '< 0.000001');
  assert.equal(fmt(95_954_606_205n, WETH), '< 0.000001');
  assert.equal(fmt(999_999_999_999n, WETH), '< 0.000001'); // one wei below the step
  assert.equal(fmt(1_000_000_000_000n, WETH), '0.000001'); // exactly the step
});

test('the "<" step follows max: 2 digits -> "< 0.01", 8 digits -> "< 0.00000001"', () => {
  assert.equal(fmt(1n, WETH, 2), '< 0.01');
  assert.equal(fmt(10n ** 16n, WETH, 2), '0.01');
  assert.equal(fmt(1n, WETH, 8), '< 0.00000001');
  assert.equal(fmt(10n ** 10n, WETH, 8), '0.00000001');
});

test('6-decimal MockUSDC: 1 base unit is shown exactly as "0.000001" (nothing is hidden, so no "<")', () => {
  assert.equal(fmt(1n, USDC), '0.000001');
  assert.equal(fmt(1n, USDC, 8), '0.000001');
  assert.equal(fmt(1n, USDC, 2), '< 0.01'); // fewer digits than decimals: hidden again
});

test('normal values are unchanged: cut to max digits, trailing zeros dropped', () => {
  assert.equal(fmt(10n ** 18n, WETH), '1');
  assert.equal(fmt(1_234_567_890_000_000_000n, WETH), '1.234567');
  assert.equal(fmt(1_500_000n, USDC), '1.5');
  assert.equal(fmt(123_456_789n, USDC), '123.456789');
  assert.equal(fmt(1_000_000_000_000_000_001n, WETH), '1'); // a non-zero integer part is never replaced by "<"
  assert.equal(fmt(2_501_230_000_000_000_000_000n, WETH, 2), '2501.23');
});

test('a tiny negative value reads "> -0.000001", never "-0" or "0"', () => {
  assert.equal(fmt(-1n, WETH), '> -0.000001');
  assert.equal(fmt(-(10n ** 18n), WETH), '-1');
});

test('fmtCeil (maxima) is unchanged: a tiny positive maximum rounds UP to the step', () => {
  assert.equal(fmtCeil(1n, WETH), '0.000001');
  assert.equal(fmtCeil(0n, WETH), '0');
  assert.equal(fmtCeil(1_000_000_000_001n, WETH), '0.000002');
});

test('the uncollected-fee row formats both tokens with fmt (so a tiny fee can never read "0")', () => {
  const src = readFileSync(join(import.meta.dirname, '..', 'src', 'features', 'liquidity', 'PositionItem.tsx'), 'utf8');
  assert.match(src, /fmt\(p\.uncollectedFees\.amount0, t0\.decimals[^)]*\)/);
  assert.match(src, /fmt\(p\.uncollectedFees\.amount1, t1\.decimals[^)]*\)/);
});
