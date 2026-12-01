import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatBpsPct, parseLpSlippage } from '../src/lib/slippage.ts';
import { translate } from '../src/i18n/strings.ts';
import { maxWithSlippage, minWithSlippage } from '../../../packages/sdk/src/math.ts';

/** P5 L3: LP slippage input. Default 0.5 %, allowed 0.05..5 %, warning above 1 %, refusal above 5 %. */
const ok = (t: string) => {
  const r = parseLpSlippage(t);
  assert.equal(r.ok, true, t);
  return r as Extract<typeof r, { ok: true }>;
};
const bad = (t: string) => {
  const r = parseLpSlippage(t);
  assert.equal(r.ok, false, t);
  return (r as Extract<typeof r, { ok: false }>).error;
};

test('valid values map to bps; the limits 0.05 % and 5 % are inclusive', () => {
  assert.equal(ok('0.5').bps, 50n);
  assert.equal(ok('0,5').bps, 50n);
  assert.equal(ok(' 1 ').bps, 100n);
  assert.equal(ok('0.05').bps, 5n);
  assert.equal(ok('5').bps, 500n);
  assert.equal(ok('5.00').bps, 500n);
  assert.equal(ok('0.25').bps, 25n);
});
test('warning only above 1 %, never at or below it', () => {
  assert.equal(ok('0.5').high, false);
  assert.equal(ok('1').high, false);
  assert.equal(ok('1.00').high, false);
  assert.equal(ok('1.01').high, true);
  assert.equal(ok('5').high, true);
});
test('refused: below 0.05 %, above 5 %, junk, negative, too many decimals', () => {
  assert.equal(bad('0'), 'TOO_LOW');
  assert.equal(bad('0.04'), 'TOO_LOW');
  assert.equal(bad('0.00'), 'TOO_LOW');
  assert.equal(bad('5.01'), 'TOO_HIGH');
  assert.equal(bad('10'), 'TOO_HIGH');
  for (const junk of ['', ' ', 'abc', '-1', '1e1', '0.5%', '0.555', '.5', '1.', '1..2', '0x10']) assert.equal(bad(junk), 'FORMAT', junk);
});
test('formatBpsPct round-trips every allowed bps value', () => {
  assert.equal(formatBpsPct(50n), '0.5');
  assert.equal(formatBpsPct(5n), '0.05');
  assert.equal(formatBpsPct(100n), '1');
  assert.equal(formatBpsPct(500n), '5');
  for (let bps = 5n; bps <= 500n; bps++) assert.equal(ok(formatBpsPct(bps)).bps, bps);
});
test('every allowed value is accepted by the SDK slippage maths, and the bound moves with the value', () => {
  const quoted = 1_000_000_000n;
  for (let bps = 5n; bps <= 500n; bps += 5n) {
    assert.equal(maxWithSlippage(quoted, bps) >= quoted + (quoted * bps) / 10_000n, true);
    assert.equal(minWithSlippage(quoted, bps) <= quoted - (quoted * bps) / 10_000n + 1n, true);
  }
  assert.ok(maxWithSlippage(quoted, 100n) > maxWithSlippage(quoted, 50n));
  assert.ok(minWithSlippage(quoted, 100n) < minWithSlippage(quoted, 50n));
});
test('VI and EN messages exist for every error, with no MEV claim', () => {
  for (const e of ['FORMAT', 'TOO_LOW', 'TOO_HIGH'] as const) for (const l of ['vi', 'en'] as const) assert.notEqual(translate(l, `lp.slip.err.${e}` as 'lp.slip.err.FORMAT'), `lp.slip.err.${e}`);
  for (const l of ['vi', 'en'] as const) assert.doesNotMatch(translate(l, 'lp.slip.warn'), /MEV/i);
});

// ------------------------------------------------------------------ R-08: Swap uses the same parser, range 0.1 %..5 %

test('R-08 swap slippage: 0.1 %..5 % inclusive, 0 and below 0.1 % refused, above 5 % refused, warning above 1 %', async () => {
  const { parseSwapSlippage, SWAP_SLIPPAGE_MIN_BPS, SLIPPAGE_WARN_BPS, SLIPPAGE_MAX_BPS } = await import('../src/lib/slippage.ts');
  assert.equal(SWAP_SLIPPAGE_MIN_BPS, 10n);
  assert.equal(SLIPPAGE_WARN_BPS, 100n);
  assert.equal(SLIPPAGE_MAX_BPS, 500n);
  const sw = (t: string) => parseSwapSlippage(t);
  assert.deepEqual(sw('0.5'), { ok: true, bps: 50n, pct: '0.5', high: false });
  assert.deepEqual(sw('0,1'), { ok: true, bps: 10n, pct: '0.1', high: false });
  assert.deepEqual(sw('5'), { ok: true, bps: 500n, pct: '5', high: true });
  assert.equal((sw('1') as { high: boolean }).high, false);
  assert.equal((sw('1.01') as { high: boolean }).high, true);
  for (const z of ['0', '0.00', '0.05', '0.09']) assert.deepEqual(sw(z), { ok: false, error: 'TOO_LOW' }, z);
  for (const h of ['5.01', '10', '25']) assert.deepEqual(sw(h), { ok: false, error: 'TOO_HIGH' }, h);
  for (const junk of ['', 'abc', '-1', '1e1', '0.555', '.5']) assert.deepEqual(sw(junk), { ok: false, error: 'FORMAT' }, junk);
  for (let bps = 10n; bps <= 500n; bps++) assert.equal((sw(formatBpsPct(bps)) as { bps: bigint }).bps, bps);
});
test('R-08 one parser: LP and Swap differ only in the lower bound (same format, max and warning)', async () => {
  const { parseSwapSlippage } = await import('../src/lib/slippage.ts');
  for (const t of ['0.1', '0.5', '1', '1.01', '2,5', '5', '5.01', 'abc', '', '0.555']) assert.deepEqual(parseSwapSlippage(t), parseLpSlippage(t), t);
  assert.deepEqual(parseSwapSlippage('0.05'), { ok: false, error: 'TOO_LOW' });
  assert.equal(parseLpSlippage('0.05').ok, true);
});
test('R-08 swap messages exist in VI and EN, name the 0.1 % floor, and make no MEV claim', () => {
  for (const l of ['vi', 'en'] as const) {
    assert.match(translate(l, 'swap.slip.err.TOO_LOW' as 'lp.slip.err.FORMAT'), /0[.,]1%/);
    assert.match(translate(l, 'swap.slip.help' as 'lp.slip.err.FORMAT'), /0[.,]1%/);
    assert.doesNotMatch(translate(l, 'swap.slip.help' as 'lp.slip.err.FORMAT'), /MEV/i);
  }
});
