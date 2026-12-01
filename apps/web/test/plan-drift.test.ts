import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessMaxDrift } from '../src/lib/planDrift.ts';
import { STRINGS } from '../src/i18n/strings.ts';

/**
 * rvb-05 (Review B, B-I5). The mint the user previewed and the mint rebuilt at click time can differ when the pool
 * price moved in between. If either token's maximum differs by more than the slippage, the new maximum is shown
 * and a second click is required before the wallet opens.
 */
const bps = 50n; // 0.5 %

test('B-I5: identical maxima are not drift', () => {
  assert.deepEqual(assessMaxDrift({ max0: 1000n, max1: 2000n }, { max0: 1000n, max1: 2000n }, bps), { drifted: false });
});

test('B-I5: the threshold is the slippage, per token, strictly greater (exactly 0.5 % passes, one unit more drifts)', () => {
  // 0.5 % of 10_000 = 50
  assert.equal(assessMaxDrift({ max0: 10_000n, max1: 1n }, { max0: 10_050n, max1: 1n }, bps).drifted, false);
  assert.equal(assessMaxDrift({ max0: 10_000n, max1: 1n }, { max0: 9_950n, max1: 1n }, bps).drifted, false);
  assert.equal(assessMaxDrift({ max0: 10_000n, max1: 1n }, { max0: 10_051n, max1: 1n }, bps).drifted, true);
  assert.equal(assessMaxDrift({ max0: 10_000n, max1: 1n }, { max0: 9_949n, max1: 1n }, bps).drifted, true);
});

test('B-I5: either token drifting is enough, and the result carries both shown and rebuilt values', () => {
  const r = assessMaxDrift({ max0: 10_000n, max1: 10_000n }, { max0: 10_000n, max1: 12_000n }, bps);
  assert.deepEqual(r, { drifted: true, shown: { max0: 10_000n, max1: 10_000n }, rebuilt: { max0: 10_000n, max1: 12_000n } });
});

test('B-I5: a token that was 0 and is no longer 0 (or the other way round) is drift, never a division by zero', () => {
  assert.equal(assessMaxDrift({ max0: 0n, max1: 5n }, { max0: 1n, max1: 5n }, bps).drifted, true);
  assert.equal(assessMaxDrift({ max0: 100n, max1: 5n }, { max0: 0n, max1: 5n }, bps).drifted, true);
  assert.equal(assessMaxDrift({ max0: 0n, max1: 0n }, { max0: 0n, max1: 0n }, bps).drifted, false);
});

test('B-I5: a larger slippage widens the threshold (5 % tolerates 4 %)', () => {
  assert.equal(assessMaxDrift({ max0: 10_000n, max1: 10_000n }, { max0: 10_400n, max1: 10_000n }, 500n).drifted, false);
  assert.equal(assessMaxDrift({ max0: 10_000n, max1: 10_000n }, { max0: 10_400n, max1: 10_000n }, 50n).drifted, true);
});

test('B-I5: notice strings exist in VI and EN, mention the new maximum and that nothing was sent', () => {
  for (const key of ['mint.drift.title', 'mint.drift.body', 'mint.drift.raw', 'mint.submit.confirmDrift'] as const) {
    assert.ok(STRINGS[key].vi.length > 0 && STRINGS[key].en.length > 0, key);
  }
  assert.match(STRINGS['mint.drift.body'].vi, /\{new0\}/);
  assert.match(STRINGS['mint.drift.body'].en, /\{new1\}/);
  assert.match(STRINGS['mint.drift.body'].vi, /chưa gửi/i);
  assert.match(STRINGS['mint.drift.body'].en, /nothing (was )?sent/i);
});

// ------------------------------------------------------------------ R-09: increase / decrease / burn use the same gate

test('R-09: the amount-pair gate is the B-I5 rule (threshold = slippage, strictly greater, either token, 0 <-> non-0)', async () => {
  const { assessAmountDrift } = await import('../src/lib/planDrift.ts');
  const p = (amount0: bigint, amount1: bigint) => ({ amount0, amount1 });
  assert.deepEqual(assessAmountDrift(p(10_000n, 7n), p(10_050n, 7n), bps), { drifted: false });
  assert.deepEqual(assessAmountDrift(p(10_000n, 7n), p(9_949n, 7n), bps), { drifted: true, shown: p(10_000n, 7n), rebuilt: p(9_949n, 7n) });
  assert.equal(assessAmountDrift(p(5n, 10_000n), p(5n, 10_051n), bps).drifted, true);
  assert.equal(assessAmountDrift(p(0n, 5n), p(1n, 5n), bps).drifted, true);
  assert.equal(assessAmountDrift(p(0n, 0n), p(0n, 0n), bps).drifted, false);
  // the same answer as the mint gate for the same numbers
  for (const [a, b] of [[10_000n, 10_051n], [10_000n, 10_050n], [0n, 1n], [3n, 3n]] as const)
    assert.equal(assessAmountDrift(p(a, 1n), p(b, 1n), bps).drifted, assessMaxDrift({ max0: a, max1: 1n }, { max0: b, max1: 1n }, bps).drifted);
});
test('R-09: nothing shown -> nothing to compare; a shown preview is compared with the rebuilt plan', async () => {
  const { gateRebuilt } = await import('../src/lib/planDrift.ts');
  const p = (amount0: bigint, amount1: bigint) => ({ amount0, amount1 });
  assert.deepEqual(gateRebuilt(undefined, p(1n, 2n), bps), { drifted: false });
  assert.equal(gateRebuilt(p(10_000n, 10_000n), p(10_000n, 10_000n), bps).drifted, false);
  assert.equal(gateRebuilt(p(10_000n, 10_000n), p(9_000n, 11_000n), bps).drifted, true);
});
test('R-09: VI/EN strings for the increase / decrease / burn notice exist, with no MEV claim', () => {
  for (const k of ['lp.drift.title.max', 'lp.drift.title.min', 'lp.drift.body', 'lp.drift.raw', 'lp.act.confirmDrift']) {
    const e = (STRINGS as Record<string, { vi: string; en: string } | undefined>)[k];
    assert.ok(e !== undefined, k);
    for (const l of ['vi', 'en'] as const) assert.doesNotMatch(e[l], /MEV/i, k);
  }
});
