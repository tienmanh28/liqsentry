#!/usr/bin/env node
// FB-2 item 4 (Review A-01): INDEPENDENT reference vectors for the TradeGuard ghost model.
//
// The invariant ghost (test/tradeguard/invariant/TradeGuardHandler.sol) prices the pool with
// FixturePrice.canonicalPrice18, the same floor-mulDiv primitive as the hook's PriceMath. This
// script re-derives every expected verdict from the DEFINITIONS in Master Spec §6.8.1/§8.2.1 with
// exact JavaScript BigInt rationals. It imports nothing from src/ or test/ and uses no mulDiv:
//
//   price of ONE whole WETH in quote units, as an exact fraction num/den:
//     WETH = currency0: raw1/raw0 = S^2 / 2^192, so P = (S^2 / 2^192) * 10^(dW - dQ)
//     WETH = currency1: raw1/raw0 = WETH per quote, so P = (2^192 / S^2) * 10^(dW - dQ)
//   P18 = the largest integer k with k * den <= P * 1e18 * den (checked both ways below).
//   Domain: MIN_SQRT_PRICE <= S <= 2^128 - 1 and 1 <= P18 <= 2^192 - 1; outside it the side is
//   the side the exact price lies on, and the side is "certain" only when EVERY price that side
//   can hold is strictly beyond O (extreme computed from the exact fraction at the domain edge).
//   Deviation tier: ceil(|P18 - O18| * 10000 / O18) bps; guard M = 200 bps; fees 1000/3000/6000
//   pips at <= 50 / <= 200 / above; an improving swap pays 1000 (F-02); a saturated improving
//   swap is allowed at 1000, a saturated worsening one is blocked with a 0 / 2^256-1 sentinel.
//
// Usage: node test/tradeguard/reference/ghost_vectors.mjs          -> writes the JSON fixture
//        node test/tradeguard/reference/ghost_vectors.mjs --check  -> exit 1 if the file differs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'vectors', 'ghost-model.json');

const DW = 18n; // WETH decimals
const DQ = 6n; // MockUSDC decimals
const M_BPS = 200n; // MAX_DEV of the fixture hooks
const TWO192 = 2n ** 192n;
const MIN_SQRT = 4295128739n; // v4 TickMath.MIN_SQRT_PRICE (the published constant)
const MAX_SQRT = 1461446703485210103287273052203988822378723970342n; // TickMath.MAX_SQRT_PRICE
const S_CAP = 2n ** 128n - 1n;
const P_MAX = 2n ** 192n - 1n;
const UINT_MAX = 2n ** 256n - 1n;

/** Exact price of one WETH times 1e18, as a fraction [num, den]. */
function price18(wethIs0, s) {
  const sq = s * s;
  const k = 10n ** (DW - DQ) * 10n ** 18n;
  return wethIs0 ? [sq * k, TWO192] : [TWO192 * k, sq];
}

/** floor(num/den), verified against the definition of floor. */
function floorDiv([num, den]) {
  const q = num / den;
  if (!(q * den <= num && num < (q + 1n) * den)) throw new Error('floor check');
  return q;
}

const cmpFrac = ([a, b], [c, d]) => (a * d < c * b ? -1 : a * d > c * b ? 1 : 0);

/** side: 'below' | 'inside' | 'above'; p18 only for inside. */
function classify(wethIs0, s) {
  if (s < MIN_SQRT || s > S_CAP) {
    // P rises with S iff WETH = c0 (S^2 in the numerator).
    const high = s > S_CAP;
    return { side: high === wethIs0 ? 'above' : 'below', p18: null };
  }
  const p18 = floorDiv(price18(wethIs0, s));
  if (p18 === 0n) return { side: 'below', p18: null };
  if (p18 > P_MAX) return { side: 'above', p18: null };
  return { side: 'inside', p18 };
}

/**
 * Is every price on `side` strictly beyond O18? Uses the exact extreme of that side.
 * above: inf over (S >= 2^128 when P rises with S) and (P18 > P_MAX, i.e. P*1e18 >= 2^192) — the
 *        S < MIN branch is unreachable in v4 (slot0 never goes below MIN) and is not counted.
 * below: sup over (S >= 2^128 when P falls with S) and (P18 == 0, i.e. P*1e18 < 1).
 */
function certain(wethIs0, side, o18) {
  const edge = price18(wethIs0, 2n ** 128n); // price at the first S beyond the cap
  if (side === 'above') {
    const lows = [[P_MAX + 1n, 1n]];
    if (wethIs0) lows.push(edge);
    const inf = lows.reduce((a, b) => (cmpFrac(a, b) <= 0 ? a : b));
    return cmpFrac([o18, 1n], inf) < 0; // O < every above price (the inf is attained)
  }
  const highs = [[1n, 1n]]; // P*1e18 < 1: supremum 1, not attained, so O >= 1 is enough
  if (!wethIs0) highs.push(edge);
  const sup = highs.reduce((a, b) => (cmpFrac(a, b) >= 0 ? a : b));
  return wethIs0 ? o18 >= 1n : cmpFrac([o18, 1n], sup) > 0;
}

/** Expected hook verdict for selling (wethIn) or buying WETH at spot S with oracle O18. */
function verdict(wethIs0, s, o18, wethIn) {
  const { side, p18 } = classify(wethIs0, s);
  const lowersP = wethIn; // selling WETH into the pool lowers quote-per-WETH
  if (side !== 'inside') {
    if (!certain(wethIs0, side, o18)) return { kind: 'uncertain', fee: 0n, p: 0n };
    const improving = side === 'above' ? lowersP : !lowersP;
    if (improving) return { kind: 'allow', fee: 1000n, p: 0n };
    return { kind: 'worsening', fee: 0n, p: side === 'above' ? UINT_MAX : 0n };
  }
  const delta = p18 > o18 ? p18 - o18 : o18 - p18;
  const improving = lowersP ? p18 > o18 : p18 < o18;
  const within = delta * 10000n <= M_BPS * o18;
  if (!improving && !within) return { kind: 'worsening', fee: 0n, p: p18 };
  if (improving) return { kind: 'allow', fee: 1000n, p: p18 };
  const bps = (delta * 10000n + o18 - 1n) / o18; // ceil
  return { kind: 'allow', fee: bps <= 50n ? 1000n : bps <= 200n ? 3000n : 6000n, p: p18 };
}

/** Integer sqrt (Newton), for placing S at a chosen human price. */
function isqrt(n) {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  if (!(x * x <= n && n < (x + 1n) * (x + 1n))) throw new Error('isqrt check');
  return x;
}

/** S for a human price (quote per WETH), rounded down. */
function sqrtFor(wethIs0, usdcPerWeth) {
  const scale = 10n ** (DW - DQ);
  // c0: S^2/2^192 = P / 10^(dW-dQ); c1: S^2/2^192 = 10^(dW-dQ) / P
  return wethIs0 ? isqrt((usdcPerWeth * TWO192) / scale) : isqrt((scale * TWO192) / usdcPerWeth);
}

const ceilDiv = (a, b) => (a + b - 1n) / b;
const vectors = [];
function add(label, wethIs0, s, o18) {
  for (const wethIn of [true, false]) {
    const v = verdict(wethIs0, s, o18, wethIn);
    vectors.push({
      label: `${label} / ${wethIn ? 'sell' : 'buy'} WETH`,
      wethIs0: String(wethIs0),
      sqrtPriceX96: s.toString(),
      o18: o18.toString(),
      wethIn: String(wethIn),
      kind: v.kind,
      fee: v.fee.toString(),
      // 2^256-1 sentinel spelled out, so no 64+ digit run lands in a tracked file.
      p18: v.p === UINT_MAX ? 'UINT256_MAX' : v.p.toString(),
    });
  }
}

for (const w0 of [true, false]) {
  const tag = w0 ? 'c0' : 'c1';
  for (const human of [3000n, 1n, 123456789n]) {
    const s = sqrtFor(w0, human);
    const p = classify(w0, s).p18;
    add(`${tag} P~${human} O=P`, w0, s, p);
    add(`${tag} P~${human} O=P-1`, w0, s, p - 1n);
    add(`${tag} P~${human} O=P+1`, w0, s, p + 1n);
    // tier 50 bps: |P-O|*10000 <= 50*O
    add(`${tag} P~${human} O below P, 50 bps exact`, w0, s, ceilDiv(p * 10000n, 10050n));
    add(`${tag} P~${human} O below P, just past 50 bps`, w0, s, ceilDiv(p * 10000n, 10050n) - 1n);
    add(`${tag} P~${human} O above P, 50 bps exact`, w0, s, (p * 10000n) / 9950n);
    add(`${tag} P~${human} O above P, just past 50 bps`, w0, s, (p * 10000n) / 9950n + 1n);
    // guard M = 200 bps
    add(`${tag} P~${human} O below P, M exact`, w0, s, ceilDiv(p * 10000n, 10200n));
    add(`${tag} P~${human} O below P, just past M`, w0, s, ceilDiv(p * 10000n, 10200n) - 1n);
    add(`${tag} P~${human} O above P, M exact`, w0, s, (p * 10000n) / 9800n);
    add(`${tag} P~${human} O above P, just past M`, w0, s, (p * 10000n) / 9800n + 1n);
    add(`${tag} P~${human} O = 2P`, w0, s, 2n * p);
  }
  // Saturation edges (TH-025) with O at the certainty edge and one unit inside it.
  const edgeC0 = (2n ** 64n) * 10n ** 30n; // c0 above: P*1e18 at S = 2^128
  const edgeC1 = 10n ** 30n / 2n ** 64n; // c1 below: floor(P*1e18) at S = 2^128
  for (const [what, s] of [['S=MIN', MIN_SQRT], ['S=2^128-1', S_CAP], ['S=2^128', S_CAP + 1n], ['S=MAX-1', MAX_SQRT - 1n]]) {
    for (const o of [3000n * 10n ** 18n, edgeC0 - 1n, edgeC0, edgeC1, edgeC1 + 1n, 1n]) {
      add(`${tag} ${what} O=${o}`, w0, s, o);
    }
  }
}

const json = `${JSON.stringify({ note: 'generated by test/tradeguard/reference/ghost_vectors.mjs; do not edit', decimals: { weth: 18, quote: 6 }, maxDeviationBps: 200, count: vectors.length, vectors }, null, 1)}\n`;
if (process.argv.includes('--check')) {
  const cur = readFileSync(OUT, 'utf8');
  if (cur !== json) {
    console.error('ghost-model.json differs from the generator output');
    process.exit(1);
  }
  console.log(`ghost-model.json MATCH (${vectors.length} vectors)`);
} else {
  writeFileSync(OUT, json);
  const kinds = vectors.reduce((a, v) => ((a[v.kind] = (a[v.kind] ?? 0) + 1), a), {});
  console.log(`wrote ${OUT}: ${vectors.length} vectors`, kinds);
}
