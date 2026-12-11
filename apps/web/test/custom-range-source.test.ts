import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editCustomRange, fieldText, plainDecimal, PRICE_FIELD_DIGITS, resolveCustomRangeText, switchCustomRangeInput, type CustomRangeText } from '../src/features/liquidity/customRangeText.ts';
import { parsePositivePrice, resolveCustomRange } from '../src/lib/ticks.ts';
import { tickToPrice } from '../src/app/lpView.ts';

/**
 * P7-D3B: the custom range's TICKS are the source of truth. A mode switch derives the field text from the
 * resolved ticks and never parses that text back; typed text keeps the outward rounding (lower floor, upper ceil).
 */
const PAIRS: readonly (readonly [number, number, number])[] = [
  [18, 6, 60],
  [18, 18, 60],
  [6, 18, 60],
  [18, 8, 10],
  [18, 6, 1],
  [18, 6, 200],
];
function* ranges() {
  for (const [d0, d1, sp] of PAIRS) {
    for (let lo = -200000; lo < 200000; lo += 997 * sp) {
      const tl = Math.round(lo / sp) * sp;
      yield { d0, d1, sp, tl, tu: tl + 10 * sp };
    }
  }
}
const ticksOf = (t: CustomRangeText, sp: number, d0: number, d1: number) => {
  const r = resolveCustomRangeText(t, sp, d0, d1);
  return r.ok ? [r.tickLower, r.tickUpper] : r.error.code;
};

test('switching mode twice (either start) never changes the ticks, for every (decimals, tickSpacing) pair of the probe', () => {
  let n = 0;
  for (const { d0, d1, sp, tl, tu } of ranges()) {
    // Start in Expert (ticks) -> Easy -> Expert -> Easy.
    let t: CustomRangeText = { input: 'ticks', lower: String(tl), upper: String(tu) };
    for (const to of ['price', 'ticks', 'price'] as const) {
      t = switchCustomRangeInput(t, to, sp, d0, d1);
      assert.deepEqual(ticksOf(t, sp, d0, d1), [tl, tu], `ticks start, -> ${to}, d0=${d0} d1=${d1} sp=${sp} ${tl}/${tu}`);
    }
    // Start in Easy with a typed price -> Expert -> Easy -> Expert: the outward-rounded ticks stay.
    const typed: CustomRangeText = { input: 'price', lower: String(tickToPrice(tl + sp / 3, d0, d1)), upper: String(tickToPrice(tu - sp / 3, d0, d1)) };
    const want = ticksOf(typed, sp, d0, d1);
    if (typeof want === 'string') continue; // a typed price outside parsePositivePrice (exponent) is an input error, not part of this property
    t = typed;
    for (const to of ['ticks', 'price', 'ticks'] as const) {
      t = switchCustomRangeInput(t, to, sp, d0, d1);
      assert.deepEqual(ticksOf(t, sp, d0, d1), want, `price start, -> ${to}, d0=${d0} d1=${d1} sp=${sp}`);
    }
    n++;
  }
  assert.ok(n > 300, `enough typed-price cases ran (${n})`);
});

test('a price below 1e-6: switching to Easy gives a plain decimal field, no PRICE_INVALID, same ticks', () => {
  const cases: [number, number, number, number][] = [
    [18, 18, 60, -199980], // 2.07e-9 (failed before P7-D3B)
    [18, 18, 60, -140160], // 8.19e-7 (failed before P7-D3B)
    [6, 18, 60, -199980], // 2.07e-21
    [18, 6, 60, -799980], // 1.8e-23 (the screenshot case)
  ];
  for (const [d0, d1, sp, tl] of cases) {
    const tu = tl + 10 * sp;
    assert.ok(tickToPrice(tu, d0, d1) < 1e-6);
    const t = switchCustomRangeInput({ input: 'ticks', lower: String(tl), upper: String(tu) }, 'price', sp, d0, d1);
    const r = resolveCustomRangeText(t, sp, d0, d1);
    assert.ok(r.ok, `no error for ${tl}/${tu}: ${JSON.stringify(r)}`);
    assert.deepEqual([r.tickLower, r.tickUpper], [tl, tu]);
    assert.equal(r.rounded, false, '"no rounding needed" as before: the shown range is the used range');
    for (const s of [t.lower, t.upper]) {
      assert.doesNotMatch(s, /e/i, s);
      assert.ok(parsePositivePrice(s) !== undefined, `the field stays a valid entry if the user edits it: ${s}`);
    }
  }
});

test('typed text (no switch) resolves exactly as resolveCustomRange did: outward rounding kept', () => {
  for (const { d0, d1, sp, tl, tu } of ranges()) {
    for (const input of ['ticks', 'price'] as const) {
      const lower = input === 'ticks' ? String(tl) : String(tickToPrice(tl + 0.4 * sp, d0, d1));
      const upper = input === 'ticks' ? String(tu) : String(tickToPrice(tu - 0.4 * sp, d0, d1));
      const a = resolveCustomRangeText({ input, lower, upper }, sp, d0, d1);
      assert.deepEqual(a, resolveCustomRange({ input, lower, upper, spacing: sp, decimals0: d0, decimals1: d1 }));
      if (a.ok) assert.ok(a.tickLower <= a.requestedLower && a.tickUpper >= a.requestedUpper, 'the used range covers the typed one');
    }
  }
});

test('editing one side after a switch parses that side only; the other side keeps its tick', () => {
  const [d0, d1, sp, tl] = [18, 6, 60, -199980];
  const tu = tl + 10 * sp;
  const t = switchCustomRangeInput({ input: 'ticks', lower: String(tl), upper: String(tu) }, 'price', sp, d0, d1);
  // The user types a lower price a little inside tick tl + 2*sp: it rounds DOWN to tl + 2*sp (outward).
  const e = editCustomRange(t, 'lower', String(tickToPrice(tl + 2 * sp + 7, d0, d1)));
  const r = resolveCustomRangeText(e, sp, d0, d1);
  assert.ok(r.ok);
  assert.deepEqual([r.tickLower, r.tickUpper], [tl + 2 * sp, tu]);
  assert.equal(e.upper, t.upper, 'the derived upper text is untouched');
  // Editing both sides drops every pin: plain typed text again.
  const both = editCustomRange(e, 'upper', '2300');
  assert.equal(both.pin, undefined);
});

test('pins hold only for the spacing/decimals they came from (another pool re-reads the text)', () => {
  const t = switchCustomRangeInput({ input: 'ticks', lower: '-199980', upper: '-199380' }, 'price', 60, 18, 6);
  assert.deepEqual(resolveCustomRangeText(t, 10, 18, 6), resolveCustomRange({ input: 'price', lower: t.lower, upper: t.upper, spacing: 10, decimals0: 18, decimals1: 6 }));
  assert.deepEqual(resolveCustomRangeText(t, 60, 18, 8), resolveCustomRange({ input: 'price', lower: t.lower, upper: t.upper, spacing: 60, decimals0: 18, decimals1: 8 }));
});

test('plainDecimal: never an exponent; equals String(Number(toPrecision)) where that has none', () => {
  for (const n of [1e-30, 1.81571238287e-23, 2.0673460232e-9, 8.189e-7, 1e-6, 0.5, 1, 2824.2704157, 1e9, 1.23456789e12, 3.4e38, 1e50]) {
    for (const sig of [6, 12]) {
      const s = plainDecimal(n, sig);
      assert.doesNotMatch(s, /e/i, `${n} @${sig}: ${s}`);
      assert.ok(Math.abs(Number(s) / n - 1) < 10 ** (1 - sig), `${n} @${sig} -> ${s}`);
      if (!n.toPrecision(sig).includes('e')) assert.equal(s, String(Number(n.toPrecision(sig))));
    }
  }
  assert.equal(plainDecimal(1.81571238287e-23, 6), '0.0000000000000000000000181571');
  assert.equal(plainDecimal(1.23456789e12, 6), '1234570000000');
  assert.equal(fieldText('ticks', -199980, 18, 6), '-199980');
  assert.equal(fieldText('price', -199980, 18, 6), plainDecimal(tickToPrice(-199980, 18, 6), PRICE_FIELD_DIGITS));
});
