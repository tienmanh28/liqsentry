import { encodeAbiParameters, keccak256, zeroAddress, type Address, type Hex } from 'viem';
import { poolKeyComponents } from './abis.ts';
import { checksum } from './config.ts';
import {
  ALL_HOOK_MASK,
  DYNAMIC_FEE_FLAG,
  MAX_LP_FEE,
  MAX_TICK,
  MAX_TICK_SPACING,
  MIN_TICK,
  MIN_TICK_SPACING,
  TRADEGUARD_HOOK_FLAGS,
} from './constants.ts';
import { fail } from './errors.ts';

/** v4-core PoolKey. Currencies are ERC-20 addresses; native ETH (address 0) is not supported. */
export type PoolKey = {
  readonly currency0: Address;
  readonly currency1: Address;
  readonly fee: number;
  readonly tickSpacing: number;
  readonly hooks: Address;
};

export function sortCurrencies(a: string, b: string): readonly [Address, Address] {
  const x = checksum(a, 'tokenA');
  const y = checksum(b, 'tokenB');
  if (x === y) fail('INVALID_POOL', 'a pool needs two different currencies', { token: x });
  return BigInt(x) < BigInt(y) ? [x, y] : [y, x];
}

/**
 * Hooked-pool opt-in (P4 G10, minimal). A hooked key is accepted ONLY if the caller lists the
 * hook explicitly (e.g. from a verified deployment manifest); the SDK never trusts a hook just
 * because a PoolKey names it.
 */
export type PoolKeyOptions = { readonly allowedHooks?: readonly string[] };

/**
 * Validates a PoolKey against v4-core rules and this SDK's scope: ERC-20 currencies only, strictly
 * sorted. Without options: static LP fee and no hook (unchanged pre-P4 behaviour). With an
 * allowlisted hook: the LiqSentry TradeGuard shape only — fee = DYNAMIC_FEE_FLAG (the hook returns
 * the LP fee per swap) and hook address low 14 bits exactly 0x0080 (beforeSwap only).
 */
export function validatePoolKey(key: PoolKey, opts: PoolKeyOptions = {}): PoolKey {
  const c0 = checksum(key.currency0, 'currency0');
  const c1 = checksum(key.currency1, 'currency1');
  if (BigInt(c0) >= BigInt(c1)) {
    fail('INVALID_POOL', 'currency0 must be strictly lower than currency1', { c0, c1 });
  }
  if (!Number.isInteger(key.fee) || key.fee < 0) fail('INVALID_POOL', 'fee must be a non-negative integer');
  if (
    !Number.isInteger(key.tickSpacing) ||
    key.tickSpacing < MIN_TICK_SPACING ||
    key.tickSpacing > MAX_TICK_SPACING
  ) {
    fail('INVALID_POOL', 'tickSpacing out of range', { tickSpacing: key.tickSpacing });
  }
  if (key.hooks === zeroAddress) {
    if (key.fee === DYNAMIC_FEE_FLAG) {
      fail('UNSUPPORTED_OPERATION', 'dynamic-fee pools without a hook are out of SDK scope', { fee: key.fee });
    }
    if (key.fee > MAX_LP_FEE) fail('INVALID_POOL', 'fee above 100%', { fee: key.fee });
    return { currency0: c0, currency1: c1, fee: key.fee, tickSpacing: key.tickSpacing, hooks: zeroAddress };
  }
  const hook = checksum(key.hooks, 'hooks');
  const allowed = (opts.allowedHooks ?? []).map((h) => checksum(h, 'allowedHooks'));
  if (!allowed.includes(hook)) {
    fail('UNSUPPORTED_OPERATION', 'hooked pool requires an explicitly allowlisted hook', { hooks: hook });
  }
  if (key.fee !== DYNAMIC_FEE_FLAG) {
    fail('INVALID_POOL', 'TradeGuard pools must use the dynamic-fee flag 0x800000', { fee: key.fee });
  }
  if ((BigInt(hook) & ALL_HOOK_MASK) !== TRADEGUARD_HOOK_FLAGS) {
    fail('INVALID_POOL', 'hook permission bits must be exactly beforeSwap (0x0080)', { hooks: hook });
  }
  return { currency0: c0, currency1: c1, fee: DYNAMIC_FEE_FLAG, tickSpacing: key.tickSpacing, hooks: hook };
}

export function createPoolKey(input: {
  tokenA: string;
  tokenB: string;
  fee: number;
  tickSpacing: number;
}): PoolKey {
  const [currency0, currency1] = sortCurrencies(input.tokenA, input.tokenB);
  return validatePoolKey({
    currency0,
    currency1,
    fee: input.fee,
    tickSpacing: input.tickSpacing,
    hooks: zeroAddress,
  });
}

/** Hooked TradeGuard key: sorted pair, DYNAMIC_FEE_FLAG, spacing, the allowlisted hook. */
export function createHookedPoolKey(input: {
  tokenA: string;
  tokenB: string;
  tickSpacing: number;
  hook: string;
}): PoolKey {
  const [currency0, currency1] = sortCurrencies(input.tokenA, input.tokenB);
  return validatePoolKey(
    { currency0, currency1, fee: DYNAMIC_FEE_FLAG, tickSpacing: input.tickSpacing, hooks: input.hook as Address },
    { allowedHooks: [input.hook] },
  );
}

/** PoolId = keccak256(abi.encode(PoolKey)). */
export function poolId(key: PoolKey, opts: PoolKeyOptions = {}): Hex {
  const k = validatePoolKey(key, opts);
  return keccak256(
    encodeAbiParameters(poolKeyComponents, [k.currency0, k.currency1, k.fee, k.tickSpacing, k.hooks]),
  );
}

export function poolKeyTuple(k: PoolKey) {
  return {
    currency0: k.currency0,
    currency1: k.currency1,
    fee: k.fee,
    tickSpacing: k.tickSpacing,
    hooks: k.hooks,
  } as const;
}

/** zeroForOne for a swap that pays `tokenIn`. */
export function directionFor(key: PoolKey, tokenIn: string): {
  zeroForOne: boolean;
  currencyIn: Address;
  currencyOut: Address;
} {
  const t = checksum(tokenIn, 'tokenIn');
  if (t === key.currency0) return { zeroForOne: true, currencyIn: key.currency0, currencyOut: key.currency1 };
  if (t === key.currency1) return { zeroForOne: false, currencyIn: key.currency1, currencyOut: key.currency0 };
  return fail('INVALID_POOL', 'tokenIn is not a currency of this pool', { tokenIn: t });
}

/** v4-core Pool.checkTicks + TickBitmap alignment as enforced on-chain. */
export function validateTickRange(tickLower: number, tickUpper: number, tickSpacing: number): void {
  for (const [name, t] of [
    ['tickLower', tickLower],
    ['tickUpper', tickUpper],
  ] as const) {
    if (!Number.isInteger(t)) fail('INVALID_TICK_RANGE', `${name} must be an integer`, { [name]: t });
    if (t < MIN_TICK || t > MAX_TICK) fail('INVALID_TICK_RANGE', `${name} out of bounds`, { [name]: t });
    if (t % tickSpacing !== 0) {
      fail('INVALID_TICK_RANGE', `${name} not aligned to tickSpacing`, { [name]: t, tickSpacing });
    }
  }
  if (tickLower >= tickUpper) {
    fail('INVALID_TICK_RANGE', 'tickLower must be < tickUpper', { tickLower, tickUpper });
  }
}
