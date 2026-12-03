/**
 * P7-3b part B (H1a): pure BigInt math for the Sepolia re-pin helper (no I/O, no dependency).
 *
 * TESTNET DEMO UTILITY. The re-pin pulls a pool price toward the ORACLE price and nowhere else:
 * the only price this module can turn into a swap limit is `targetSqrtPriceX96(oracle price18, ..)`.
 * There is no "target price" input on purpose (Owner decision, P7-3b part B).
 *
 * Definitions (same as src/tradeguard/libraries/PriceMath.sol and DeviationMath.sol, re-derived):
 *   canonical price P18 = floor(quote units per ONE whole WETH * 1e18)        (the oracle's unit)
 *   scale               = 10^(18 + wethDecimals - quoteDecimals)
 *   WETH = currency0    : P18 = floor(S^2 * scale / 2^192)   (P rises with S)
 *   WETH = currency1    : P18 = floor(2^192 * scale / S^2)   (P falls with S)
 *   target S (inverse)  : WETH = c0 -> S = floor(sqrt(P18 * 2^192 / scale))
 *                         WETH = c1 -> S = floor(sqrt(2^192 * scale / P18))
 *   deviation (bps)     : ceil(|P18_pool - O18| * 1e4 / O18)  (rounds UP, like DeviationMath)
 *
 * Independent check: scripts/repin-math.test.ts against scripts/repin-vectors.json, which
 * scripts/gen_repin_vectors.py derives from exact rationals, not from these formulas.
 */

export const Q96 = 1n << 96n;
export const Q192 = 1n << 192n;
export const MIN_TICK = -887272;
export const MAX_TICK = 887272;
/** TickMath.MIN_SQRT_PRICE / MAX_SQRT_PRICE (v4-core). A swap limit must lie strictly inside. */
export const MIN_SQRT_PRICE = 4295128739n;
export const MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970342n;
/** PriceMath: the hook's bounded domain. */
export const MAX_SQRT_PRICE_IN_DOMAIN = (1n << 128n) - 1n;
export const P_MAX = (1n << 192n) - 1n;
export const BPS = 10_000n;
/** Pool already this close to the oracle (or closer): do nothing. Owner decision: 20 bps. */
export const DEFAULT_NOOP_BPS = 20n;

export interface Orientation {
  /** true if WETH sorts below the quote token (WETH = currency0). Use `wethIsCurrency0()`. */
  readonly wethIsCurrency0: boolean;
  readonly wethDecimals: number;
  readonly quoteDecimals: number;
}

/** Token order in a v4 PoolKey is by address value (currency0 < currency1). Never by symbol. */
export function wethIsCurrency0(weth: string, quote: string): boolean {
  const w = parseAddress(weth);
  const q = parseAddress(quote);
  if (w === q) throw new RangeError('weth and quote are the same address');
  return w < q;
}

function parseAddress(a: string): bigint {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new RangeError('not a 20-byte hex address');
  return BigInt(a);
}

function checkDecimals(o: Orientation): void {
  for (const d of [o.wethDecimals, o.quoteDecimals]) {
    if (!Number.isInteger(d) || d < 0 || d > 18) throw new RangeError('decimals must be 0..18');
  }
}

/** 10^(18 + wethDecimals - quoteDecimals), exact (PriceMath.scaleFor). */
export function scaleFor(o: Orientation): bigint {
  checkDecimals(o);
  return 10n ** BigInt(18 + o.wethDecimals - o.quoteDecimals);
}

/** floor(sqrt(n)) by Newton's method on BigInt (n >= 0). */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('isqrt of a negative number');
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1); // >= sqrt(n)
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/**
 * The swap limit that stops the pool at the oracle price. P18 is the real oracle value
 * (adapter.latestPrice18). Throws if the result is not a legal v4 swap limit.
 */
export function targetSqrtPriceX96(price18: bigint, o: Orientation): bigint {
  if (price18 <= 0n || price18 > P_MAX) throw new RangeError('oracle price18 outside 1..2^192-1');
  const scale = scaleFor(o);
  const ratio = o.wethIsCurrency0 ? (price18 * Q192) / scale : (Q192 * scale) / price18;
  const s = isqrt(ratio);
  // Strictly inside the v4 swap-limit range AND inside the hook's S domain (S <= 2^128-1): a pool
  // pinned outside it is "saturated" for the hook, which is what the re-pin must undo, not cause.
  if (s <= MIN_SQRT_PRICE || s > MAX_SQRT_PRICE_IN_DOMAIN) {
    throw new RangeError('oracle price maps outside the hook price domain (MIN_SQRT_PRICE, 2^128-1]');
  }
  return s;
}

export type Domain = 'below' | 'inside' | 'above';

/** PriceMath.canonicalPrice18Saturating: P18 of a pool spot, or the side of the hook's domain. */
export function canonicalPrice18(
  sqrtPriceX96: bigint,
  o: Orientation,
): { domain: Domain; p18: bigint } {
  const scale = scaleFor(o);
  const w0 = o.wethIsCurrency0;
  if (sqrtPriceX96 < MIN_SQRT_PRICE) return { domain: w0 ? 'below' : 'above', p18: 0n };
  if (sqrtPriceX96 > MAX_SQRT_PRICE_IN_DOMAIN) return { domain: w0 ? 'above' : 'below', p18: 0n };
  const r = sqrtPriceX96 * sqrtPriceX96;
  const p18 = w0 ? (r * scale) / Q192 : (Q192 * scale) / r;
  if (p18 === 0n) return { domain: 'below', p18: 0n };
  if (p18 > P_MAX) return { domain: 'above', p18: 0n };
  return { domain: 'inside', p18 };
}

/** DeviationMath.deviationBps: ceil(|p - o| * 1e4 / o). Both in 1..2^192-1. */
export function deviationBps(p18: bigint, o18: bigint): bigint {
  if (p18 <= 0n || o18 <= 0n || p18 > P_MAX || o18 > P_MAX) {
    throw new RangeError('price outside the hook domain');
  }
  const delta = p18 > o18 ? p18 - o18 : o18 - p18;
  const n = delta * BPS;
  return n / o18 + (n % o18 === 0n ? 0n : 1n);
}

// --- TickMath (v4-core), BigInt port. Constants copied from TickMath.getSqrtPriceAtTick and checked
// --- against the Solidity source text by repin-math.test.ts. ----------------------------------------
const TICK_BITS: ReadonlyArray<readonly [bigint, bigint]> = [
  [0x2n, 0xfff97272373d413259a46990580e213an],
  [0x4n, 0xfff2e50f5f656932ef12357cf3c7fdccn],
  [0x8n, 0xffe5caca7e10e4e61c3624eaa0941cd0n],
  [0x10n, 0xffcb9843d60f6159c9db58835c926644n],
  [0x20n, 0xff973b41fa98c081472e6896dfb254c0n],
  [0x40n, 0xff2ea16466c96a3843ec78b326b52861n],
  [0x80n, 0xfe5dee046a99a2a811c461f1969c3053n],
  [0x100n, 0xfcbe86c7900a88aedcffc83b479aa3a4n],
  [0x200n, 0xf987a7253ac413176f2b074cf7815e54n],
  [0x400n, 0xf3392b0822b70005940c7a398e4b70f3n],
  [0x800n, 0xe7159475a2c29b7443b29c7fa6e889d9n],
  [0x1000n, 0xd097f3bdfd2022b8845ad8f792aa5825n],
  [0x2000n, 0xa9f746462d870fdf8a65dc1f90e061e5n],
  [0x4000n, 0x70d869a156d2a1b890bb3df62baf32f7n],
  [0x8000n, 0x31be135f97d08fd981231505542fcfa6n],
  [0x10000n, 0x9aa508b5b7a84e1c677de54f3e99bc9n],
  [0x20000n, 0x5d6af8dedb81196699c329225ee604n],
  [0x40000n, 0x2216e584f5fa1ea926041bedfe98n],
  [0x80000n, 0x48a170391f7dc42444e8fa2n],
];
const TICK_BIT0 = 0xfffcb933bd6fad37aa2d162d1a594001n;
const MAX_U256 = (1n << 256n) - 1n;

export const tickMathConstants = { TICK_BITS, TICK_BIT0 } as const;

/** TickMath.getSqrtPriceAtTick: sqrt(1.0001^tick) * 2^96, rounded up from Q128.128. */
export function getSqrtPriceAtTick(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) {
    throw new RangeError('tick outside MIN_TICK..MAX_TICK');
  }
  const abs = BigInt(tick < 0 ? -tick : tick);
  let price = (abs & 1n) !== 0n ? TICK_BIT0 : 1n << 128n;
  for (const [bit, mul] of TICK_BITS) {
    if ((abs & bit) !== 0n) price = (price * mul) >> 128n;
  }
  if (tick > 0) price = MAX_U256 / price;
  return (price + 0xffffffffn) >> 32n;
}

/**
 * TickMath.getTickAtSqrtPrice by its DEFINITION: the greatest tick with
 * getSqrtPriceAtTick(tick) <= sqrtPriceX96 (binary search over the monotone port above).
 */
export function getTickAtSqrtPrice(sqrtPriceX96: bigint): number {
  if (sqrtPriceX96 < MIN_SQRT_PRICE || sqrtPriceX96 >= MAX_SQRT_PRICE) {
    throw new RangeError('sqrtPriceX96 outside [MIN_SQRT_PRICE, MAX_SQRT_PRICE)');
  }
  let lo = MIN_TICK;
  let hi = MAX_TICK;
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (getSqrtPriceAtTick(mid) <= sqrtPriceX96) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// --- decision ----------------------------------------------------------------------------------

export interface RepinPlan {
  /** 'noop': pool within `thresholdBps` of the oracle. 'pull': a limit swap is needed. */
  readonly action: 'noop' | 'pull';
  /** The oracle-derived limit (always computed, also for a no-op, for the report). */
  readonly targetSqrtPriceX96: bigint;
  readonly targetTick: number;
  /** Pool deviation from the oracle in bps (ceil); null when the pool spot is outside the hook domain. */
  readonly deviationBps: bigint | null;
  /** Direction of the pulling swap: true sells currency0 (sqrtP falls). Meaningless for a no-op. */
  readonly zeroForOne: boolean;
}

/**
 * Decide from the REAL oracle price and the pool's slot0.sqrtPriceX96. The target is derived
 * inside, from the oracle price only. A pool spot outside the hook's price domain counts as
 * saturated (beyond every threshold, like the hook), so it is always pulled.
 */
export function planRepin(
  oraclePrice18: bigint,
  poolSqrtPriceX96: bigint,
  o: Orientation,
  thresholdBps: bigint = DEFAULT_NOOP_BPS,
): RepinPlan {
  if (thresholdBps < 0n || thresholdBps >= BPS) throw new RangeError('thresholdBps must be 0..9999');
  if (poolSqrtPriceX96 < MIN_SQRT_PRICE || poolSqrtPriceX96 >= MAX_SQRT_PRICE) {
    throw new RangeError('pool sqrtPriceX96 outside the v4 range (pool not initialised?)');
  }
  const target = targetSqrtPriceX96(oraclePrice18, o);
  const { domain, p18 } = canonicalPrice18(poolSqrtPriceX96, o);
  const dev = domain === 'inside' ? deviationBps(p18, oraclePrice18) : null;
  // ceil(x) <= T  <=>  x <= T (as in the hook); a pool exactly at the target has nothing to pull.
  const noop = poolSqrtPriceX96 === target || (dev !== null && dev <= thresholdBps);
  return {
    action: noop ? 'noop' : 'pull',
    targetSqrtPriceX96: target,
    targetTick: getTickAtSqrtPrice(target),
    deviationBps: dev,
    zeroForOne: target < poolSqrtPriceX96,
  };
}
