/**
 * P7-3b part B (H1a): tests for scripts/repin-math.ts.
 *
 *   node --test scripts/repin-math.test.ts
 *
 * Independence: the expected sqrtPriceX96 / tick values come from scripts/repin-vectors.json, which
 * scripts/gen_repin_vectors.py derives from exact rationals (not from the formulas of the module).
 * A second, algorithmically different reference (largest s with s^2 * den <= num, by binary search)
 * covers a deterministic sweep. The mutation tests prove the vectors catch the three classic bugs.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  BPS,
  DEFAULT_NOOP_BPS,
  MAX_SQRT_PRICE,
  MAX_TICK,
  MIN_SQRT_PRICE,
  MIN_TICK,
  P_MAX,
  Q192,
  Q96,
  canonicalPrice18,
  deviationBps,
  getSqrtPriceAtTick,
  getTickAtSqrtPrice,
  isqrt,
  planRepin,
  scaleFor,
  targetSqrtPriceX96,
  tickMathConstants,
  wethIsCurrency0,
  type Orientation,
} from './repin-math.ts';

interface Vector {
  label: string;
  price18: string;
  wethDecimals: number;
  quoteDecimals: number;
  wethIsCurrency0: boolean;
  sqrtPriceX96: string;
  tickApprox?: number;
}
const file = JSON.parse(
  readFileSync(new URL('./repin-vectors.json', import.meta.url), 'utf8'),
) as { vectors: Vector[]; mustThrow: Vector[] };
const orient = (v: Vector): Orientation => ({
  wethIsCurrency0: v.wethIsCurrency0,
  wethDecimals: v.wethDecimals,
  quoteDecimals: v.quoteDecimals,
});

// --- the vectors ---------------------------------------------------------------------------------

test('vector file: at least 12 vectors, both token orders, several decimals pairs', () => {
  assert.ok(file.vectors.length >= 12, `only ${file.vectors.length} vectors`);
  assert.ok(file.vectors.some((v) => v.wethIsCurrency0));
  assert.ok(file.vectors.some((v) => !v.wethIsCurrency0));
  const pairs = new Set(file.vectors.map((v) => `${v.wethDecimals}/${v.quoteDecimals}`));
  assert.ok(pairs.has('18/6') && pairs.size >= 3, `decimals pairs: ${[...pairs].join(',')}`);
  // the 18/6 pair (the Sepolia demo) must appear with BOTH orders
  assert.ok(file.vectors.some((v) => v.wethDecimals === 18 && v.quoteDecimals === 6 && v.wethIsCurrency0));
  assert.ok(file.vectors.some((v) => v.wethDecimals === 18 && v.quoteDecimals === 6 && !v.wethIsCurrency0));
});

function mismatches(target: (price18: bigint, o: Orientation) => bigint): string[] {
  const bad: string[] = [];
  for (const v of file.vectors) {
    let got: string;
    try {
      got = target(BigInt(v.price18), orient(v)).toString();
    } catch (e) {
      got = `throws ${(e as Error).name}`;
    }
    if (got !== v.sqrtPriceX96) bad.push(`${v.label}: got ${got}, want ${v.sqrtPriceX96}`);
  }
  return bad;
}

test('targetSqrtPriceX96 equals every independent vector (both token orders)', () => {
  assert.deepEqual(mismatches(targetSqrtPriceX96), []);
});

test('tick: the port agrees with the 80-digit logarithm anchor and with its own definition', () => {
  for (const v of file.vectors) {
    const s = BigInt(v.sqrtPriceX96);
    const tick = getTickAtSqrtPrice(s);
    assert.equal(tick, v.tickApprox, v.label);
    assert.ok(getSqrtPriceAtTick(tick) <= s, `${v.label}: lower bound`);
    assert.ok(tick === MAX_TICK || getSqrtPriceAtTick(tick + 1) > s, `${v.label}: upper bound`);
  }
});

test('round trip: PriceMath-style price of the target is within 1 bp of the oracle (floor only)', () => {
  for (const v of file.vectors) {
    const o18 = BigInt(v.price18);
    const s = targetSqrtPriceX96(o18, orient(v));
    const { domain, p18 } = canonicalPrice18(s, orient(v));
    // sqrt is floored, so S is slightly low. For WETH=c0 that makes P slightly low, for WETH=c1
    // slightly high. Either way the error is at most ~2/S relative: far below 1 bp. The exception
    // is a price with no resolution (O18 of a few wei): P18 floors to 0 there, which is the
    // hook's own 'below' domain; at the other end (O18 within a hair of P_MAX) the floored S can
    // push P18 just past P_MAX, the 'above' domain. Only 1e10 <= O18 <= P_MAX/2 (one unit of an
    // 8-decimals feed .. far above any real price) is held to the 1 bp round trip; the edge
    // vectors still have to match the target exactly (previous test).
    if (o18 >= 10n ** 10n && o18 <= P_MAX / 2n) {
      assert.equal(domain, 'inside', v.label);
      assert.ok(deviationBps(p18, o18) <= 1n, `${v.label}: ${deviationBps(p18, o18)} bps`);
    }
  }
});

test('targets outside (MIN_SQRT_PRICE, 2^128-1] throw instead of being clamped', () => {
  assert.ok(file.mustThrow.length >= 3);
  for (const v of file.mustThrow) {
    assert.throws(() => targetSqrtPriceX96(BigInt(v.price18), orient(v)), RangeError, v.label);
  }
  for (const bad of [0n, -1n, P_MAX + 1n]) {
    assert.throws(() => targetSqrtPriceX96(bad, ORI_W0), RangeError);
  }
});

// --- second reference: a deterministic sweep with a different algorithm ---------------------------

const ORI_W0: Orientation = { wethIsCurrency0: true, wethDecimals: 18, quoteDecimals: 6 };
const ORI_W1: Orientation = { wethIsCurrency0: false, wethDecimals: 18, quoteDecimals: 6 };

/** Largest s with s^2 * den <= num, by binary search on the DEFINITION (no Newton, no isqrt). */
function bsearchSqrtRatio(num: bigint, den: bigint): bigint {
  let lo = 0n;
  let hi = 1n << 200n;
  while (lo < hi) {
    const mid = (lo + hi + 1n) >> 1n;
    if (mid * mid * den <= num) lo = mid;
    else hi = mid - 1n;
  }
  return lo;
}

test('sweep of 300 deterministic prices: isqrt path == binary-search path, both orders', () => {
  let x = 0x9e3779b97f4a7c15n; // fixed seed, xorshift-style generator (no Math.random)
  const next = (): bigint => {
    x ^= (x << 13n) & ((1n << 64n) - 1n);
    x ^= x >> 7n;
    x ^= (x << 17n) & ((1n << 64n) - 1n);
    return x;
  };
  for (let i = 0; i < 300; i++) {
    // O18 = answer(8 decimals) * 1e10, answer between 1e3 (10 USD) and ~1e13 (100 000 USD)
    const answer = 1_000n + (next() % 10_000_000_000_000n);
    const p18 = answer * 10n ** 10n;
    const scale = scaleFor(ORI_W0);
    assert.equal(targetSqrtPriceX96(p18, ORI_W0), bsearchSqrtRatio(p18 * Q192, scale), `w0 ${p18}`);
    assert.equal(targetSqrtPriceX96(p18, ORI_W1), bsearchSqrtRatio(Q192 * scale, p18), `w1 ${p18}`);
  }
});

test('isqrt: perfect squares, neighbours and large values', () => {
  for (const n of [0n, 1n, 2n, 3n, 4n, 15n, 16n, 17n, 10n ** 40n, 10n ** 40n - 1n, 2n ** 192n, 2n ** 192n + 1n]) {
    const r = isqrt(n);
    assert.ok(r * r <= n && (r + 1n) * (r + 1n) > n, `isqrt(${n})`);
  }
  assert.throws(() => isqrt(-1n), RangeError);
});

// --- token order by address ------------------------------------------------------------------------

test('wethIsCurrency0 is decided by address value, case-insensitive, never by symbol', () => {
  const lo = '0x1000000000000000000000000000000000000001';
  const hi = '0xF000000000000000000000000000000000000002';
  assert.equal(wethIsCurrency0(lo, hi), true);
  assert.equal(wethIsCurrency0(hi, lo), false);
  assert.equal(wethIsCurrency0(lo.toUpperCase().replace('0X', '0x'), hi.toLowerCase()), true);
  assert.throws(() => wethIsCurrency0(lo, lo), RangeError);
  assert.throws(() => wethIsCurrency0('0x1234', hi), RangeError);
});

// --- TickMath port ---------------------------------------------------------------------------------

test('TickMath: known anchors', () => {
  assert.equal(getSqrtPriceAtTick(0), Q96);
  assert.equal(getSqrtPriceAtTick(MIN_TICK), MIN_SQRT_PRICE);
  assert.equal(getSqrtPriceAtTick(MAX_TICK), MAX_SQRT_PRICE);
  assert.equal(getTickAtSqrtPrice(MIN_SQRT_PRICE), MIN_TICK);
  assert.equal(getTickAtSqrtPrice(MAX_SQRT_PRICE - 1n), MAX_TICK - 1);
  assert.throws(() => getSqrtPriceAtTick(MAX_TICK + 1), RangeError);
  assert.throws(() => getTickAtSqrtPrice(MIN_SQRT_PRICE - 1n), RangeError);
  assert.throws(() => getTickAtSqrtPrice(MAX_SQRT_PRICE), RangeError);
});

test('TickMath: every single-bit tick is close to sqrt(1.0001^t) * 2^96 (catches a wrong constant)', () => {
  for (let b = 0; b < 20; b++) {
    for (const t of [1 << b, -(1 << b)]) {
      if (Math.abs(t) > MAX_TICK) continue;
      const exact = Math.exp((t * Math.log(1.0001)) / 2) * 2 ** 96; // float64: ~1e-13 relative
      const got = Number(getSqrtPriceAtTick(t));
      assert.ok(Math.abs(got / exact - 1) < 1e-9, `tick ${t}: ${got} vs ${exact}`);
    }
  }
});

test('TickMath: the constants equal the ones in the pinned Solidity source, digit for digit', () => {
  const sol = readFileSync(
    new URL('../lib/v4-periphery/lib/v4-core/src/libraries/TickMath.sol', import.meta.url),
    'utf8',
  );
  const re = /absTick & (0x[0-9a-f]+) != 0\) price = \(price \* (0x[0-9a-f]+)\) >> 128/g;
  const found = [...sol.matchAll(re)].map((m) => [BigInt(m[1]!), BigInt(m[2]!)] as const);
  assert.equal(found.length, 19);
  assert.deepEqual(found, tickMathConstants.TICK_BITS.map(([a, b]) => [a, b] as const));
  const m0 = /price := xor\(shl\(128, 1\), mul\(xor\(shl\(128, 1\), (0x[0-9a-f]+)\)/.exec(sol);
  assert.ok(m0, 'bit-0 constant not found');
  assert.equal(BigInt(m0[1]!), tickMathConstants.TICK_BIT0);
});

// --- deviation and decision ------------------------------------------------------------------------

test('deviationBps rounds UP and the boundary is exact (ceil(x) <= T  <=>  x <= T)', () => {
  const o = 2_500n * 10n ** 18n;
  assert.equal(deviationBps(o, o), 0n);
  assert.equal(deviationBps(o + (o * 20n) / BPS, o), 20n); // exactly 20.0 bps
  assert.equal(deviationBps(o + (o * 20n) / BPS + 1n, o), 21n); // 20.0000...04 bps -> 21
  assert.equal(deviationBps(o - (o * 20n) / BPS, o), 20n); // symmetric below
  assert.equal(deviationBps(o + 1n, o), 1n); // any non-zero gap is at least 1
  assert.throws(() => deviationBps(0n, o), RangeError);
  assert.throws(() => deviationBps(o, 0n), RangeError);
});

/** A pool spot whose canonical price is `p18` (approximately; exact enough for a bps decision). */
function spotFor(p18: bigint, o: Orientation): bigint {
  return targetSqrtPriceX96(p18, o);
}

for (const [name, o] of [['WETH=currency0', ORI_W0], ['WETH=currency1', ORI_W1]] as const) {
  test(`planRepin ${name}: no-op within 20 bps, pull beyond, direction toward the oracle`, () => {
    const oracle = 2_500n * 10n ** 18n;
    const target = targetSqrtPriceX96(oracle, o);
    // pool exactly at the oracle, and 19 bps either side: no-op
    for (const pct of [0n, 19n, -19n]) {
      const plan = planRepin(oracle, spotFor(oracle + (oracle * pct) / BPS, o), o);
      assert.equal(plan.action, 'noop', `${pct} bps`);
      assert.equal(plan.targetSqrtPriceX96, target);
      assert.equal(plan.targetTick, getTickAtSqrtPrice(target));
    }
    // pool 25 bps and 5% either side: pull, and the swap must move the pool TOWARD the target
    for (const pct of [25n, -25n, 500n, -500n]) {
      const poolSqrt = spotFor(oracle + (oracle * pct) / BPS, o);
      const plan = planRepin(oracle, poolSqrt, o);
      assert.equal(plan.action, 'pull', `${pct} bps`);
      // DeviationMath.decreasesCanonical: decreases <=> (wethIsCurrency0 == zeroForOne). A canonical
      // price ABOVE the oracle must be pulled DOWN, one BELOW it UP.
      const mustDecrease = pct > 0n;
      assert.equal(plan.zeroForOne, mustDecrease === o.wethIsCurrency0, `${pct} bps direction`);
      assert.equal(plan.zeroForOne, target < poolSqrt, `${pct} bps: toward the target`);
      assert.ok(plan.deviationBps !== null && plan.deviationBps > DEFAULT_NOOP_BPS);
    }
    // canonical price too HIGH: WETH=c0 needs S to fall (zeroForOne), WETH=c1 needs S to rise
    const high = planRepin(oracle, spotFor(oracle * 2n, o), o);
    assert.equal(high.zeroForOne, o.wethIsCurrency0);
    const low = planRepin(oracle, spotFor(oracle / 2n, o), o);
    assert.equal(low.zeroForOne, !o.wethIsCurrency0);
  });
}

test('planRepin: threshold is a parameter, 20 bps boundary is exact', () => {
  const oracle = 2_500n * 10n ** 18n;
  const o = ORI_W0;
  // build a pool spot whose own price is 20.0 bps / just above, using the canonical price of S
  const at20 = spotFor(oracle + (oracle * 20n) / BPS, o);
  const p20 = canonicalPrice18(at20, o).p18;
  const dev20 = deviationBps(p20, oracle);
  assert.ok(dev20 === 20n || dev20 === 21n, `floor of sqrt may move the spot by < 1 wei-bp: ${dev20}`);
  assert.equal(planRepin(oracle, at20, o, dev20).action, 'noop');
  assert.equal(planRepin(oracle, at20, o, dev20 - 1n).action, 'pull');
  assert.throws(() => planRepin(oracle, at20, o, -1n), RangeError);
  assert.throws(() => planRepin(oracle, at20, o, BPS), RangeError);
});

test('planRepin: a pool pinned at MIN+1 / MAX-1 (R2-L3, empty pool) is always pulled, deviation saturated', () => {
  const oracle = 2_500n * 10n ** 18n;
  for (const o of [ORI_W0, ORI_W1]) {
    for (const pinned of [MIN_SQRT_PRICE + 1n, MAX_SQRT_PRICE - 1n]) {
      const plan = planRepin(oracle, pinned, o);
      assert.equal(plan.action, 'pull');
      assert.equal(plan.deviationBps, null, 'outside the hook price domain: saturated, no bps value');
      assert.equal(plan.zeroForOne, pinned === MAX_SQRT_PRICE - 1n); // from MAX swap down, from MIN up
    }
  }
});

test('planRepin: pool exactly at the target is a no-op even if outside the hook domain', () => {
  const oracle = 2_500n * 10n ** 18n;
  const t = targetSqrtPriceX96(oracle, ORI_W0);
  assert.equal(planRepin(oracle, t, ORI_W0).action, 'noop');
});

test('planRepin: an uninitialised pool (sqrtPriceX96 = 0) or a spot beyond v4 range is an error', () => {
  const oracle = 2_500n * 10n ** 18n;
  assert.throws(() => planRepin(oracle, 0n, ORI_W0), RangeError);
  assert.throws(() => planRepin(oracle, MAX_SQRT_PRICE, ORI_W0), RangeError);
  assert.throws(() => planRepin(oracle, MIN_SQRT_PRICE - 1n, ORI_W0), RangeError);
});

test('there is no way to pass a target price: planRepin takes the oracle price only', () => {
  // 4 parameters at most (oracle, pool, orientation, threshold bps); none of them is a target.
  assert.ok(planRepin.length <= 3, `declared required parameters: ${planRepin.length}`);
});

// --- mutations: the vectors must turn red ----------------------------------------------------------

function ceilTarget(price18: bigint, o: Orientation): bigint {
  const scale = scaleFor(o);
  const ratio = o.wethIsCurrency0 ? (price18 * Q192) / scale : (Q192 * scale) / price18;
  const s = isqrt(ratio);
  return s * s < ratio ? s + 1n : s; // wrong rounding direction
}

const MUTANTS: ReadonlyArray<readonly [string, (p: bigint, o: Orientation) => bigint]> = [
  ['swapped token order', (p, o) => targetSqrtPriceX96(p, { ...o, wethIsCurrency0: !o.wethIsCurrency0 })],
  [
    'swapped decimals',
    (p, o) => targetSqrtPriceX96(p, { ...o, wethDecimals: o.quoteDecimals, quoteDecimals: o.wethDecimals }),
  ],
  ['rounding up instead of down', ceilTarget],
  ['price not scaled (decimals ignored)', (p, o) => targetSqrtPriceX96(p, { ...o, wethDecimals: 18, quoteDecimals: 18 })],
];

for (const [name, mutant] of MUTANTS) {
  test(`mutation turns the vectors red: ${name}`, () => {
    assert.deepEqual(mismatches(targetSqrtPriceX96), [], 'sanity: the real function is green');
    const bad = mismatches(mutant);
    assert.ok(bad.length > 0, `mutant "${name}" survived all ${file.vectors.length} vectors`);
  });
}

test('mutation: deviation rounded DOWN misses the 20 bps boundary', () => {
  const o = 2_500n * 10n ** 18n;
  const floorDev = (p: bigint, q: bigint): bigint => ((p > q ? p - q : q - p) * BPS) / q;
  const p = o + (o * 20n) / BPS + 1n; // 20.0000000000000004 bps: must NOT count as <= 20
  assert.ok(floorDev(p, o) <= 20n, 'the mutant would call it a no-op');
  assert.ok(deviationBps(p, o) > 20n, 'the real function does not');
});
