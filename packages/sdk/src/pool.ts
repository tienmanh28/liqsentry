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
 * Hooked-pool opt-in (P4 G10; F-03 fix p4-11). A hooked key is accepted ONLY if it equals, field
 * by field, one of `allowedHookedPools` — full PoolKeys taken from a verified deployment manifest.
 * That is the same 5-field identity LiqSentryHook._isSupported enforces on-chain, so the SDK never
 * builds a key the hook would reject (e.g. same hook, other tickSpacing or pair: initialize/LP are
 * not gated by a beforeSwap-only hook, so such a pool could take deposits yet never swap). The SDK
 * never trusts a hook just because a PoolKey (or a `hook` argument) names it.
 */
export type PoolKeyOptions = { readonly allowedHookedPools?: readonly PoolKey[] };

/** TradeGuard key shape: sorted ERC-20 pair, fee = DYNAMIC_FEE_FLAG, low 14 hook bits = 0x0080. */
function tradeGuardShape(key: PoolKey, code: 'INVALID_POOL' | 'INVALID_INPUT', what: string): PoolKey {
  const { currency0, currency1, fee, tickSpacing, hooks } = key; // read each field once (R2-I4b)
  const c0 = checksum(currency0, `${what}.currency0`);
  const c1 = checksum(currency1, `${what}.currency1`);
  if (BigInt(c0) >= BigInt(c1)) fail(code, `${what}: currency0 must be strictly lower than currency1`, { c0, c1 });
  if (!Number.isInteger(tickSpacing) || tickSpacing < MIN_TICK_SPACING || tickSpacing > MAX_TICK_SPACING) {
    fail(code, `${what}: tickSpacing out of range`, { tickSpacing });
  }
  if (fee !== DYNAMIC_FEE_FLAG) {
    fail(code, `${what}: TradeGuard pools must use the dynamic-fee flag 0x800000`, { fee });
  }
  const hook = checksum(hooks, `${what}.hooks`);
  if ((BigInt(hook) & ALL_HOOK_MASK) !== TRADEGUARD_HOOK_FLAGS) {
    fail(code, `${what}: hook permission bits must be exactly beforeSwap (0x0080)`, { hooks: hook });
  }
  return { currency0: c0, currency1: c1, fee: DYNAMIC_FEE_FLAG, tickSpacing, hooks: hook };
}

/** Own property only: an inherited (prototype-polluted) allowlist is ignored (R2-I4a). */
function ownAllowlist(opts: object): unknown {
  return Object.hasOwn(opts, 'allowedHookedPools')
    ? (opts as { allowedHookedPools?: unknown }).allowedHookedPools
    : undefined;
}

/**
 * Forwards `allowedHookedPools` from a caller's params/options object to validatePoolKey (P5 Phase 2,
 * Owner decision A, 19/11/2026). Same own-property rule as validatePoolKey: an inherited value is
 * ignored, and the value is passed through unchanged so validatePoolKey alone normalizes or rejects
 * it. Absent => {} => hooked keys stay rejected exactly as before (additive, backward compatible).
 */
export function hookedPoolOptions(p: object): PoolKeyOptions {
  return Object.hasOwn(p, 'allowedHookedPools')
    ? ({ allowedHookedPools: ownAllowlist(p) } as PoolKeyOptions)
    : {};
}

/** Normalizes the allowlist; every entry must itself be a well-formed TradeGuard key. */
function normalizeAllowlist(list: unknown): readonly PoolKey[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) fail('INVALID_INPUT', 'allowedHookedPools must be an array of PoolKeys');
  return list.map((entry, i) => {
    if (typeof entry !== 'object' || entry === null) {
      fail('INVALID_INPUT', 'allowedHookedPools entries must be PoolKeys', { index: i });
    }
    return tradeGuardShape(entry as PoolKey, 'INVALID_INPUT', `allowedHookedPools[${i}]`);
  });
}

function sameKey(a: PoolKey, b: PoolKey): boolean {
  return (
    a.currency0 === b.currency0 &&
    a.currency1 === b.currency1 &&
    a.fee === b.fee &&
    a.tickSpacing === b.tickSpacing &&
    a.hooks === b.hooks
  );
}

/**
 * Validates a PoolKey against v4-core rules and this SDK's scope: ERC-20 currencies only, strictly
 * sorted. Without options: static LP fee and no hook (unchanged pre-P4 behaviour). A hooked key
 * must have the LiqSentry TradeGuard shape — fee = DYNAMIC_FEE_FLAG (the hook returns the LP fee
 * per swap), hook address low 14 bits exactly 0x0080 (beforeSwap only) — AND equal an entry of
 * `allowedHookedPools` on all five fields.
 */
export function validatePoolKey(key: PoolKey, opts: PoolKeyOptions = {}): PoolKey {
  // Snapshot: every field is read exactly once and only the snapshot is checked and returned (R2-I4b).
  const { currency0, currency1, fee, tickSpacing, hooks } = key;
  const c0 = checksum(currency0, 'currency0');
  const c1 = checksum(currency1, 'currency1');
  if (BigInt(c0) >= BigInt(c1)) {
    fail('INVALID_POOL', 'currency0 must be strictly lower than currency1', { c0, c1 });
  }
  if (!Number.isInteger(fee) || fee < 0) fail('INVALID_POOL', 'fee must be a non-negative integer');
  if (!Number.isInteger(tickSpacing) || tickSpacing < MIN_TICK_SPACING || tickSpacing > MAX_TICK_SPACING) {
    fail('INVALID_POOL', 'tickSpacing out of range', { tickSpacing });
  }
  if (hooks === zeroAddress) {
    if (fee === DYNAMIC_FEE_FLAG) {
      fail('UNSUPPORTED_OPERATION', 'dynamic-fee pools without a hook are out of SDK scope', { fee });
    }
    if (fee > MAX_LP_FEE) fail('INVALID_POOL', 'fee above 100%', { fee });
    return { currency0: c0, currency1: c1, fee, tickSpacing, hooks: zeroAddress };
  }
  const allowed = normalizeAllowlist(ownAllowlist(opts));
  if (allowed.length === 0) {
    fail('UNSUPPORTED_OPERATION', 'hooked pool requires a verified allowlist (allowedHookedPools)', { hooks });
  }
  const k = tradeGuardShape({ currency0, currency1, fee, tickSpacing, hooks }, 'INVALID_POOL', 'poolKey');
  if (!allowed.some((a) => sameKey(a, k))) {
    fail('UNSUPPORTED_OPERATION', 'hooked pool key is not in the verified allowlist', { hooks: k.hooks });
  }
  return k;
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

/**
 * Hooked TradeGuard key: sorted pair, DYNAMIC_FEE_FLAG, spacing, hook — accepted only if that exact
 * key is in `allowedHookedPools` (verified manifest). The `hook` argument never allowlists itself.
 */
export function createHookedPoolKey(input: {
  tokenA: string;
  tokenB: string;
  tickSpacing: number;
  hook: string;
  allowedHookedPools: readonly PoolKey[];
}): PoolKey {
  const [currency0, currency1] = sortCurrencies(input.tokenA, input.tokenB);
  const list = ownAllowlist(input) as readonly PoolKey[] | undefined;
  return validatePoolKey(
    { currency0, currency1, fee: DYNAMIC_FEE_FLAG, tickSpacing: input.tickSpacing, hooks: input.hook as Address },
    list === undefined ? {} : { allowedHookedPools: list },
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
