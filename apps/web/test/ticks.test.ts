import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignedBounds, MAX_TICK, MIN_TICK, parsePositivePrice, priceToTickExact, rangeWarnings, resolveCustomRange, type CustomRangeInput } from '../src/lib/ticks.ts';
import { tickToPrice } from '../src/app/lpView.ts';
import { MAX_TICK as SDK_MAX, MIN_TICK as SDK_MIN } from '../../../packages/sdk/src/constants.ts';
import { validateTickRange } from '../../../packages/sdk/src/pool.ts';

/** P5 L1: custom tick range — pure helpers (validation, rounding, price<->tick, warnings). */
const base = { spacing: 60, decimals0: 18, decimals1: 6 } as const;
const ticks = (lower: string, upper: string, spacing = 60): CustomRangeInput => ({ ...base, spacing, input: 'ticks', lower, upper });
const price = (lower: string, upper: string, spacing = 60, d0 = 18, d1 = 6): CustomRangeInput => ({ ...base, spacing, decimals0: d0, decimals1: d1, input: 'price', lower, upper });
const err = (i: CustomRangeInput) => {
  const r = resolveCustomRange(i);
  return r.ok ? 'OK' : r.error.code;
};

test('tick bounds match the SDK constants', () => {
  assert.equal(MIN_TICK, SDK_MIN);
  assert.equal(MAX_TICK, SDK_MAX);
});

test('tick input: valid and invalid table', () => {
  const rows: [string, string, string][] = [
    ['-120', '180', 'OK'],
    ['0', '60', 'OK'],
    ['', '60', 'EMPTY'],
    ['0', '  ', 'EMPTY'],
    ['1.5', '60', 'NOT_INTEGER'],
    ['abc', '60', 'NOT_INTEGER'],
    ['10', '60', 'NOT_ALIGNED'],
    ['0', '65', 'NOT_ALIGNED'],
    ['60', '60', 'LOWER_GE_UPPER'],
    ['120', '60', 'LOWER_GE_UPPER'],
    ['-887272', '0', 'OUT_OF_BOUNDS'], // -887272 is not a multiple of 60 and below the aligned minimum
    ['0', '887272', 'OUT_OF_BOUNDS'],
    ['-887220', '887220', 'OK'], // aligned extremes for spacing 60
    ['-887280', '0', 'OUT_OF_BOUNDS'],
  ];
  for (const [l, u, want] of rows) assert.equal(err(ticks(l, u)), want, `${l},${u}`);
  assert.deepEqual(alignedBounds(60), { min: -887220, max: 887220 });
  assert.deepEqual(alignedBounds(1), { min: MIN_TICK, max: MAX_TICK });
  assert.equal(err(ticks(String(MIN_TICK), String(MAX_TICK), 1)), 'OK');
});

test('every accepted range passes the SDK validateTickRange', () => {
  for (const [l, u, sp] of [['-120', '180', 60], ['-887220', '887220', 60], [String(MIN_TICK), String(MAX_TICK), 1], ['10', '200', 10]] as const) {
    const r = resolveCustomRange(ticks(l, u, sp));
    assert.ok(r.ok);
    if (r.ok) validateTickRange(r.tickLower, r.tickUpper, sp);
  }
});

test('price input: not a positive number is rejected', () => {
  for (const bad of ['0', '-1', 'abc', '1e3', '1.2.3', '', ' ', '0.0']) {
    const r = err(price(bad, '2000'));
    assert.ok(r === 'EMPTY' || r === 'PRICE_INVALID', `${bad} -> ${r}`);
  }
  assert.equal(parsePositivePrice('1850,5'), 1850.5);
  assert.equal(parsePositivePrice('0.5'), 0.5);
  assert.equal(parsePositivePrice('0'), undefined);
  assert.equal(err(price('2000', '1800')), 'LOWER_GE_UPPER');
  assert.equal(err(price('1800', '1800')), 'LOWER_GE_UPPER');
});

test('rounding always COVERS the typed range (lower floors, upper ceils)', () => {
  for (const [lo, hi, sp, d0, d1] of [['1500.5', '2500.25', 60, 18, 6], ['0.9', '1.1', 10, 18, 18], ['1', '1.0001', 60, 6, 6], ['3000', '3001', 200, 18, 6]] as const) {
    const r = resolveCustomRange(price(lo, hi, sp, d0, d1));
    assert.ok(r.ok, `${lo}-${hi}`);
    if (!r.ok) continue;
    assert.ok(r.tickLower % sp === 0);
    assert.ok(r.tickUpper % sp === 0);
    assert.ok(r.tickLower <= r.requestedLower + 1e-6 && r.tickUpper >= r.requestedUpper - 1e-6);
    assert.ok(r.tickUpper > r.tickLower);
    assert.ok(tickToPrice(r.tickLower, d0, d1) <= Number(lo) * (1 + 1e-9));
    assert.ok(tickToPrice(r.tickUpper, d0, d1) >= Number(hi) * (1 - 1e-9));
    assert.equal(r.rounded, true);
  }
});

test('round-trip price <-> tick with 18/6 and equal decimals', () => {
  for (const [d0, d1] of [[18, 6], [6, 18], [18, 18], [6, 6]] as const) {
    for (const tick of [-200000, -60, 0, 60, 12345, 190000]) {
      const p = tickToPrice(tick, d0, d1);
      if (!Number.isFinite(p) || p <= 0) continue;
      assert.ok(Math.abs(priceToTickExact(p, d0, d1) - tick) < 1e-4, `${d0}/${d1} @${tick}`);
    }
  }
  // A price typed exactly at an aligned tick is not rounded away (float-noise snap).
  const p = tickToPrice(-199980, 18, 6);
  const r = resolveCustomRange({ ...base, input: 'price', lower: String(p), upper: String(tickToPrice(-199800, 18, 6)) });
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.tickLower <= -199980 && r.tickLower >= -200040);
});

test('price bounds: absurd prices are out of bounds, not silently clamped', () => {
  assert.equal(err(price('0.000000000000000000000000000000000000001', '2', 60, 18, 18)), 'OUT_OF_BOUNDS');
  assert.equal(err(price('1', '9'.repeat(60), 60, 18, 18)), 'OUT_OF_BOUNDS');
});

test('warnings: out of range, narrow (< 3 spacing), full range; never blocking', () => {
  assert.deepEqual(rangeWarnings(60, 600, 60, 0), ['OUT_OF_RANGE_BELOW']);
  assert.deepEqual(rangeWarnings(-600, -60, 60, 0), ['OUT_OF_RANGE_ABOVE']);
  assert.deepEqual(rangeWarnings(-600, 600, 60, 0), []);
  assert.deepEqual(rangeWarnings(0, 60, 60, 30), ['NARROW']);
  assert.deepEqual(rangeWarnings(0, 120, 60, 30), ['NARROW']);
  assert.deepEqual(rangeWarnings(0, 180, 60, 30), []); // exactly 3 spacing: not narrow
  assert.deepEqual(rangeWarnings(-887220, 887220, 60, 0), ['FULL_RANGE']);
  assert.deepEqual(rangeWarnings(60, 600, 60, undefined), []);
  // tick == tickUpper is out of range (v4: tickLower <= tick < tickUpper)
  assert.deepEqual(rangeWarnings(-600, 600, 60, 600), ['OUT_OF_RANGE_ABOVE']);
});
