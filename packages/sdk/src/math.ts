import { BPS, MAX_DEADLINE_SECONDS, MAX_SLIPPAGE_BPS, MAX_TICK, MAX_UINT128, MIN_TICK } from './constants.ts';
import { fail } from './errors.ts';

const Q96 = 1n << 96n;

const ceilDiv = (a: bigint, b: bigint): bigint => (a + b - 1n) / b;

/**
 * Exact bigint port of v4-core TickMath.getSqrtPriceAtTick (pinned core 59d3ecf5); the constants
 * are diffed against the Solidity source in test/abi.test.ts.
 */
export const TICK_MATH_CONSTANTS: readonly bigint[] = [
  0xfffcb933bd6fad37aa2d162d1a594001n,
  0xfff97272373d413259a46990580e213an,
  0xfff2e50f5f656932ef12357cf3c7fdccn,
  0xffe5caca7e10e4e61c3624eaa0941cd0n,
  0xffcb9843d60f6159c9db58835c926644n,
  0xff973b41fa98c081472e6896dfb254c0n,
  0xff2ea16466c96a3843ec78b326b52861n,
  0xfe5dee046a99a2a811c461f1969c3053n,
  0xfcbe86c7900a88aedcffc83b479aa3a4n,
  0xf987a7253ac413176f2b074cf7815e54n,
  0xf3392b0822b70005940c7a398e4b70f3n,
  0xe7159475a2c29b7443b29c7fa6e889d9n,
  0xd097f3bdfd2022b8845ad8f792aa5825n,
  0xa9f746462d870fdf8a65dc1f90e061e5n,
  0x70d869a156d2a1b890bb3df62baf32f7n,
  0x31be135f97d08fd981231505542fcfa6n,
  0x9aa508b5b7a84e1c677de54f3e99bc9n,
  0x5d6af8dedb81196699c329225ee604n,
  0x2216e584f5fa1ea926041bedfe98n,
  0x48a170391f7dc42444e8fa2n,
];

export function getSqrtPriceAtTick(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) {
    fail('INVALID_TICK_RANGE', 'tick out of bounds', { tick });
  }
  const abs = BigInt(Math.abs(tick));
  let ratio = abs & 1n ? (TICK_MATH_CONSTANTS[0] as bigint) : 1n << 128n;
  for (let i = 1; i < TICK_MATH_CONSTANTS.length; i++) {
    if (abs & (1n << BigInt(i))) ratio = (ratio * (TICK_MATH_CONSTANTS[i] as bigint)) >> 128n;
  }
  if (tick > 0) ratio = ((1n << 256n) - 1n) / ratio;
  return ceilDiv(ratio, 1n << 32n);
}

function amount0(l: bigint, pa: bigint, pb: bigint, roundUp: boolean): bigint {
  if (pa >= pb) return 0n;
  const n = l * Q96 * (pb - pa);
  const d = pb * pa;
  return roundUp ? ceilDiv(n, d) : n / d;
}

function amount1(l: bigint, pa: bigint, pb: bigint, roundUp: boolean): bigint {
  if (pa >= pb) return 0n;
  const n = l * (pb - pa);
  return roundUp ? ceilDiv(n, Q96) : n / Q96;
}

/**
 * Token amounts for `liquidity` in [tickLower, tickUpper] at sqrtPriceX96 (exact rational, same
 * rounding as v4: deposits rounded up, withdrawals rounded down). Out-of-range is one-sided.
 */
export function amountsForLiquidity(input: {
  liquidity: bigint;
  sqrtPriceX96: bigint;
  tickLower: number;
  tickUpper: number;
  roundUp: boolean;
}): { amount0: bigint; amount1: bigint } {
  if (input.liquidity < 0n || input.liquidity > MAX_UINT128) fail('INVALID_INPUT', 'liquidity out of range');
  const sa = getSqrtPriceAtTick(input.tickLower);
  const sb = getSqrtPriceAtTick(input.tickUpper);
  const p = input.sqrtPriceX96 < sa ? sa : input.sqrtPriceX96 > sb ? sb : input.sqrtPriceX96;
  return {
    amount0: amount0(input.liquidity, p, sb, input.roundUp),
    amount1: amount1(input.liquidity, sa, p, input.roundUp),
  };
}

export function assertSlippageBps(bps: bigint): void {
  if (bps < 0n || bps > MAX_SLIPPAGE_BPS) {
    fail('SLIPPAGE_CONSTRAINT', `slippage must be within 0..${MAX_SLIPPAGE_BPS} bps`, { bps });
  }
}

/** Minimum acceptable output from a trusted quote: floor(quote * (1 - bps)). */
export function minWithSlippage(quoted: bigint, bps: bigint): bigint {
  assertSlippageBps(bps);
  if (quoted <= 0n) fail('INVALID_INPUT', 'quoted amount must be positive', { quoted });
  return (quoted * (BPS - bps)) / BPS;
}

/** Maximum acceptable input from a trusted quote: ceil(quote * (1 + bps)). */
export function maxWithSlippage(quoted: bigint, bps: bigint): bigint {
  assertSlippageBps(bps);
  if (quoted <= 0n) fail('INVALID_INPUT', 'quoted amount must be positive', { quoted });
  return ceilDiv(quoted * (BPS + bps), BPS);
}

/** Deadline must be in the future relative to `now` (chain time) and not too far out. */
export function assertDeadline(deadline: bigint, now: bigint): void {
  if (deadline <= now) fail('EXPIRED_DEADLINE', 'deadline is not in the future', { deadline, now });
  if (deadline - now > MAX_DEADLINE_SECONDS) {
    fail('INVALID_INPUT', `deadline more than ${MAX_DEADLINE_SECONDS}s ahead`, { deadline, now });
  }
}

export function deadlineFromNow(now: bigint, ttlSeconds: bigint): bigint {
  if (ttlSeconds <= 0n || ttlSeconds > MAX_DEADLINE_SECONDS) {
    fail('INVALID_INPUT', 'ttl out of range', { ttlSeconds });
  }
  return now + ttlSeconds;
}

export function assertUint128(value: bigint, field: string, allowZero = false): void {
  if (value < (allowZero ? 0n : 1n) || value > MAX_UINT128) {
    fail('INVALID_INPUT', `${field} must be in ${allowZero ? 0 : 1}..2^128-1`, { [field]: value });
  }
}

/**
 * Largest liquidity whose deposit at sqrtPriceX96 does not exceed the given amounts (floor,
 * standard LiquidityAmounts formulas). Out of range only the relevant amount matters. Callers
 * still pass the rounded-UP deposit from amountsForLiquidity as amount0Max/amount1Max.
 */
export function liquidityForAmounts(input: {
  sqrtPriceX96: bigint;
  tickLower: number;
  tickUpper: number;
  amount0: bigint;
  amount1: bigint;
}): bigint {
  if (input.amount0 < 0n || input.amount1 < 0n) fail('INVALID_INPUT', 'amounts must be >= 0');
  const sa = getSqrtPriceAtTick(input.tickLower);
  const sb = getSqrtPriceAtTick(input.tickUpper);
  if (sa >= sb) fail('INVALID_TICK_RANGE', 'tickLower must be < tickUpper');
  const p = input.sqrtPriceX96;
  const l0 = (pa: bigint, pb: bigint) => (input.amount0 * pa * pb) / Q96 / (pb - pa);
  const l1 = (pa: bigint, pb: bigint) => (input.amount1 * Q96) / (pb - pa);
  let l: bigint;
  if (p <= sa) l = l0(sa, sb);
  else if (p >= sb) l = l1(sa, sb);
  else {
    const a = l0(p, sb);
    const b = l1(sa, p);
    l = a < b ? a : b;
  }
  return l > MAX_UINT128 ? MAX_UINT128 : l;
}
