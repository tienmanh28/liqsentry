import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { encodeErrorResult, encodeAbiParameters, parseAbi, zeroAddress, type Hex } from 'viem';
import { A, B, C, throwsCode } from './helpers.ts';
import {
  createHookedPoolKey,
  amountsForLiquidity,
  assertDeadline,
  classifyRevert,
  createPoolKey,
  decodeRevert,
  defineDeployment,
  directionFor,
  getSqrtPriceAtTick,
  liquidityForAmounts,
  maxWithSlippage,
  minWithSlippage,
  poolId,
  sortCurrencies,
  validatePoolKey,
  validateTickRange,
} from '../src/index.ts';

test('currencies are sorted numerically and must differ', () => {
  assert.deepEqual(sortCurrencies(B, A), [
    '0x1111111111111111111111111111111111111111',
    '0x2222222222222222222222222222222222222222',
  ]);
  throwsCode(() => sortCurrencies(A, A.toUpperCase().replace('0X', '0x')), 'INVALID_POOL');
  throwsCode(() => sortCurrencies(A, 'not-an-address'), 'INVALID_INPUT');
  throwsCode(() => sortCurrencies(A, zeroAddress), 'INVALID_INPUT');
});

test('PoolKey validation: order, fee, dynamic fee, spacing, hooks', () => {
  const k = createPoolKey({ tokenA: B, tokenB: A, fee: 3000, tickSpacing: 60 });
  assert.equal(k.currency0.toLowerCase(), A);
  throwsCode(() => validatePoolKey({ ...k, currency0: k.currency1, currency1: k.currency0 }), 'INVALID_POOL');
  throwsCode(() => validatePoolKey({ ...k, fee: 1_000_001 }), 'INVALID_POOL');
  throwsCode(() => validatePoolKey({ ...k, fee: 0x800000 }), 'UNSUPPORTED_OPERATION');
  throwsCode(() => validatePoolKey({ ...k, tickSpacing: 0 }), 'INVALID_POOL');
  throwsCode(() => validatePoolKey({ ...k, tickSpacing: 32768 }), 'INVALID_POOL');
  throwsCode(() => validatePoolKey({ ...k, hooks: C }), 'UNSUPPORTED_OPERATION');
  assert.equal(validatePoolKey({ ...k, fee: 1_000_000 }).fee, 1_000_000);
});

test('G10 hooked TradeGuard key: allowlist + dynamic fee + exact beforeSwap bits', () => {
  // Low 14 bits 0x0080 => beforeSwap only (same shape as the mined LiqSentryHook).
  const H = '0x6f39075f8ff660fa3a2b37625bd2640a73ec4080';
  const K = { currency0: A, currency1: B, fee: 0x800000, tickSpacing: 60, hooks: H } as const;
  const allow = [K];
  const k = createHookedPoolKey({ tokenA: B, tokenB: A, tickSpacing: 60, hook: H, allowedHookedPools: allow });
  assert.equal(k.fee, 0x800000);
  assert.equal(k.hooks.toLowerCase(), H);
  assert.equal(k.currency0.toLowerCase(), A);
  // Default (no allowlist): hooked keys stay rejected everywhere the SDK validates.
  throwsCode(() => validatePoolKey(k), 'UNSUPPORTED_OPERATION');
  throwsCode(() => validatePoolKey(k, { allowedHookedPools: [{ ...K, hooks: '0x1234567890abcdef1234567890abcdef12340080' }] }), 'UNSUPPORTED_OPERATION');
  // Allowlisted hook but static fee, or permission bits other than exactly 0x0080.
  throwsCode(() => validatePoolKey({ ...k, fee: 3000 }, { allowedHookedPools: allow }), 'INVALID_POOL');
  const afterSwapToo = '0x6f39075f8ff660fa3a2b37625bd2640a73ec40c0';
  throwsCode(() => validatePoolKey({ ...k, hooks: afterSwapToo }, { allowedHookedPools: allow }), 'INVALID_POOL');
  // Dynamic fee without a hook stays out of scope.
  throwsCode(() => validatePoolKey({ ...k, hooks: zeroAddress }), 'UNSUPPORTED_OPERATION');
  // PoolId of the hooked key matches an independent cast encoding.
  const enc = execFileSync('cast', [
    'abi-encode', 'f(address,address,uint24,int24,address)', A, B, String(0x800000), '60', H,
  ]).toString().trim();
  assert.equal(poolId(k, { allowedHookedPools: allow }), execFileSync('cast', ['keccak', enc]).toString().trim());
});

test('F-03 (p4-11) createHookedPoolKey: allowlist is separate from `hook` and pins the full key', () => {
  // Allowlist = full PoolKeys from a verified manifest (same 5 fields LiqSentryHook._isSupported
  // checks on-chain). `hook` alone never authorizes itself.
  const H = '0x6f39075f8ff660fa3a2b37625bd2640a73ec4080'; // low 14 bits 0x0080
  const H2 = '0x1234567890abcdef1234567890abcdef12340080'; // other valid-looking TradeGuard hook
  const H3 = '0x6f39075f8ff660fa3a2b37625bd2640a73ed4080'; // one nibble off H, bits still 0x0080
  const K = { currency0: A, currency1: B, fee: 0x800000, tickSpacing: 60, hooks: H } as const;
  const allow = [K];
  const mk = (over: Record<string, unknown>) =>
    createHookedPoolKey({ tokenA: B, tokenB: A, tickSpacing: 60, hook: H, allowedHookedPools: allow, ...over } as never);

  // Bypass attempts that MUST fail.
  throwsCode(() => mk({ allowedHookedPools: undefined }), 'UNSUPPORTED_OPERATION'); // no allowlist
  throwsCode(() => mk({ allowedHookedPools: [] }), 'UNSUPPORTED_OPERATION'); // empty allowlist
  throwsCode(() => mk({ hook: H2 }), 'UNSUPPORTED_OPERATION'); // other hook, valid bits
  throwsCode(() => mk({ hook: H3 }), 'UNSUPPORTED_OPERATION'); // near-identical address
  throwsCode(() => mk({ tickSpacing: 10 }), 'UNSUPPORTED_OPERATION'); // allowlisted hook, other spacing
  throwsCode(() => mk({ tokenA: C }), 'UNSUPPORTED_OPERATION'); // allowlisted hook, other pair
  throwsCode(() => mk({ allowedHookedPools: H }), 'INVALID_INPUT'); // not an array
  throwsCode(() => mk({ allowedHookedPools: [H] }), 'INVALID_INPUT'); // address, not a key
  throwsCode(() => mk({ allowedHookedPools: [{ ...K, fee: 3000 }] }), 'INVALID_INPUT'); // bad entry
  throwsCode(() => mk({ allowedHookedPools: [{ ...K, hooks: H.replace(/80$/, 'c0') }] }), 'INVALID_INPUT');
  throwsCode(() => mk({ allowedHookedPools: [{ ...K, currency0: B, currency1: A }] }), 'INVALID_INPUT');
  // The pre-fix option (bare hook addresses) no longer authorizes anything.
  throwsCode(() => validatePoolKey(K, { allowedHooks: [H] } as never), 'UNSUPPORTED_OPERATION');
  // Allowlisted key but fee flag variants / unsorted currencies are still rejected by shape.
  for (const fee of [0x800bb8, 0xc00000, 0x400000, 3000]) {
    throwsCode(() => validatePoolKey({ ...K, fee }, { allowedHookedPools: allow }), 'INVALID_POOL');
  }
  throwsCode(
    () => validatePoolKey({ ...K, currency0: B, currency1: A }, { allowedHookedPools: allow }),
    'INVALID_POOL',
  );

  // Legit spellings of the SAME key are accepted and normalized (checksummed, sorted).
  for (const hook of [H, H.toUpperCase().replace('0X', '0x'), H.toLowerCase()]) {
    for (const [tokenA, tokenB] of [[A, B], [B, A]]) {
      const k = mk({ hook, tokenA, tokenB });
      assert.equal(k.hooks.toLowerCase(), H);
      assert.equal(k.currency0.toLowerCase(), A);
      assert.equal(k.fee, 0x800000);
    }
  }
  const upperAllow = [{ ...K, hooks: H.toUpperCase().replace('0X', '0x'), currency0: A.toUpperCase().replace('0X', '0x') }];
  assert.equal(mk({ allowedHookedPools: upperAllow }).hooks.toLowerCase(), H);
});

test('R2-I4a (p4-15) an inherited allowedHookedPools (prototype pollution) never allowlists a hook', () => {
  // Defence in depth: if the host app already has a prototype-pollution bug, a polluted
  // Object.prototype.allowedHookedPools must not become the allowlist of calls that pass no options.
  const EVIL = '0x00000000000000000000000000000000000b0080'; // valid TradeGuard bits, not allowlisted
  const evilKey = { currency0: A, currency1: B, fee: 0x800000, tickSpacing: 60, hooks: EVIL } as const;
  const proto = Object.prototype as Record<string, unknown>;
  proto.allowedHookedPools = [evilKey];
  try {
    throwsCode(() => validatePoolKey(evilKey), 'UNSUPPORTED_OPERATION');
    throwsCode(() => validatePoolKey(evilKey, {}), 'UNSUPPORTED_OPERATION');
    throwsCode(() => poolId(evilKey), 'UNSUPPORTED_OPERATION');
    throwsCode(
      () => createHookedPoolKey({ tokenA: A, tokenB: B, tickSpacing: 60, hook: EVIL } as never),
      'UNSUPPORTED_OPERATION',
    );
  } finally {
    delete proto.allowedHookedPools;
  }
  // An OWN allowlist still works as before.
  assert.equal(validatePoolKey(evilKey, { allowedHookedPools: [evilKey] }).hooks.toLowerCase(), EVIL);
});

test('R2-I4b (p4-15) each PoolKey field is read once: a getter cannot change the key after the checks', () => {
  // A caller-supplied object with getters (JSON cannot produce one) used to be re-read after the
  // checks, so validatePoolKey could return tickSpacing 0. The result must be the checked snapshot.
  let reads: Record<string, number> = {};
  const flip = (name: string, first: unknown, later: unknown) => ({
    get() {
      reads[name] = (reads[name] ?? 0) + 1;
      return reads[name] === 1 ? first : later;
    },
    enumerable: true,
  });
  const staticKey = Object.defineProperties({ currency0: A, currency1: B, hooks: zeroAddress }, {
    fee: flip('fee', 3000, 0x800000),
    tickSpacing: flip('tickSpacing', 60, 0),
  }) as never;
  const k = validatePoolKey(staticKey);
  assert.equal(k.tickSpacing, 60);
  assert.equal(k.fee, 3000);
  assert.deepEqual(reads, { fee: 1, tickSpacing: 1 });

  const H = '0x6f39075f8ff660fa3a2b37625bd2640a73ec4080';
  const K = { currency0: A, currency1: B, fee: 0x800000, tickSpacing: 60, hooks: H } as const;
  reads = {};
  const hookedKey = Object.defineProperties({ currency0: A, currency1: B, fee: 0x800000 }, {
    tickSpacing: flip('tickSpacing', 60, 10),
    hooks: flip('hooks', H, '0x00000000000000000000000000000000000b0080'),
  }) as never;
  const hk = validatePoolKey(hookedKey, { allowedHookedPools: [K] });
  assert.equal(hk.tickSpacing, 60);
  assert.equal(hk.hooks.toLowerCase(), H);
  assert.deepEqual(reads, { tickSpacing: 1, hooks: 1 });
});

test('poolId equals keccak256(abi.encode(PoolKey)) computed independently by cast', () => {
  const k = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
  const enc = execFileSync('cast', ['abi-encode', 'f(address,address,uint24,int24,address)', A, B, '3000', '60', zeroAddress])
    .toString()
    .trim();
  const expected = execFileSync('cast', ['keccak', enc]).toString().trim();
  assert.equal(poolId(k), expected);
});

test('direction follows the input currency', () => {
  const k = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
  assert.equal(directionFor(k, A).zeroForOne, true);
  assert.equal(directionFor(k, B).zeroForOne, false);
  throwsCode(() => directionFor(k, C), 'INVALID_POOL');
});

test('tick range: bounds, alignment, order', () => {
  validateTickRange(-887220, 887220, 60);
  throwsCode(() => validateTickRange(-60, -60, 60), 'INVALID_TICK_RANGE');
  throwsCode(() => validateTickRange(120, 60, 60), 'INVALID_TICK_RANGE');
  throwsCode(() => validateTickRange(-61, 60, 60), 'INVALID_TICK_RANGE');
  throwsCode(() => validateTickRange(-887280, 0, 60), 'INVALID_TICK_RANGE');
  throwsCode(() => validateTickRange(0.5, 60, 60), 'INVALID_TICK_RANGE');
});

test('TickMath port: canonical values', () => {
  assert.equal(getSqrtPriceAtTick(0), 1n << 96n);
  assert.equal(getSqrtPriceAtTick(-887272), 4295128739n);
  assert.equal(getSqrtPriceAtTick(887272), 1461446703485210103287273052203988822378723970342n);
  throwsCode(() => getSqrtPriceAtTick(887273), 'INVALID_TICK_RANGE');
});

test('principal golden vector = P3-00 Foundry and P3-02 Anvil mint (cross-language)', () => {
  const r = amountsForLiquidity({
    liquidity: 20_000_000_000_000_000n,
    sqrtPriceX96: 4339505179874779489431521n,
    tickLower: -202260,
    tickUpper: -190260,
    roundUp: true,
  });
  assert.equal(r.amount0, 94586344862601315430n);
  assert.equal(r.amount1, 284055422128n);
  const down = amountsForLiquidity({ ...{ liquidity: 1n, sqrtPriceX96: 4339505179874779489431521n, tickLower: -202260, tickUpper: -190260 }, roundUp: false });
  assert.ok(down.amount0 <= 5000n && down.amount1 <= 1n);
  // out of range: one-sided
  const below = amountsForLiquidity({ liquidity: 10n ** 18n, sqrtPriceX96: getSqrtPriceAtTick(-210000), tickLower: -202260, tickUpper: -190260, roundUp: false });
  assert.ok(below.amount0 > 0n && below.amount1 === 0n);
});

test('slippage helpers round in the user-protective direction and are bounded', () => {
  assert.equal(minWithSlippage(10_000n, 50n), 9_950n);
  assert.equal(minWithSlippage(9_999n, 50n), 9_949n); // floor
  assert.equal(maxWithSlippage(9_999n, 50n), 10_049n); // ceil
  throwsCode(() => minWithSlippage(1n, 1_001n), 'SLIPPAGE_CONSTRAINT');
  throwsCode(() => minWithSlippage(1n, -1n), 'SLIPPAGE_CONSTRAINT');
  throwsCode(() => minWithSlippage(0n, 10n), 'INVALID_INPUT');
});

test('deadline must be in the future and bounded', () => {
  assertDeadline(1_001n, 1_000n);
  throwsCode(() => assertDeadline(1_000n, 1_000n), 'EXPIRED_DEADLINE');
  throwsCode(() => assertDeadline(999n, 1_000n), 'EXPIRED_DEADLINE');
  throwsCode(() => assertDeadline(1_000n + 3_601n, 1_000n), 'INVALID_INPUT');
});

test('deployment config: checksum, non-zero, distinct, chain id', () => {
  throwsCode(
    () => defineDeployment({ chainId: 1, poolManager: A, positionManager: A, permit2: B, universalRouter: C, stateView: '0x00000000000000000000000000000000000000a5' }),
    'INVALID_INPUT',
  );
  throwsCode(
    () => defineDeployment({ chainId: 0, poolManager: A, positionManager: B, permit2: C, universalRouter: '0x00000000000000000000000000000000000000a4', stateView: '0x00000000000000000000000000000000000000a5' }),
    'INVALID_INPUT',
  );
});

// ------------------------------------------------------------------ revert decoding

const errAbi = parseAbi([
  'error NotApproved(address caller)',
  'error V4TooLittleReceived(uint256 minAmountOutReceived, uint256 amountReceived)',
  'error InsufficientAllowance(uint256 amount)',
  'error WrappedError(address target, bytes4 selector, bytes reason, bytes details)',
  'error Error(string)',
]);

test('revert classification needs evidence and keeps raw data', () => {
  const na = encodeErrorResult({ abi: errAbi, errorName: 'NotApproved', args: [A] });
  const d = decodeRevert(na);
  assert.equal(d.name, 'NotApproved');
  assert.equal(classifyRevert(d), 'UNAUTHORIZED_POSITION');
  assert.equal(d.data, na);
  const slip = decodeRevert(encodeErrorResult({ abi: errAbi, errorName: 'V4TooLittleReceived', args: [10n, 9n] }));
  assert.equal(classifyRevert(slip), 'SLIPPAGE_CONSTRAINT');
  // Unknown selector: never guessed as slippage.
  const unknown = decodeRevert('0xdeadbeef00000000000000000000000000000000000000000000000000000001');
  assert.equal(unknown.name, undefined);
  assert.equal(classifyRevert(unknown), 'SIMULATION_REVERTED');
  // solmate TRANSFER_FROM_FAILED is ambiguous (allowance OR balance): stays generic.
  const tff = decodeRevert(encodeErrorResult({ abi: errAbi, errorName: 'Error', args: ['TRANSFER_FROM_FAILED'] }));
  assert.equal(classifyRevert(tff), 'SIMULATION_REVERTED');
  assert.equal(classifyRevert(decodeRevert(encodeErrorResult({ abi: errAbi, errorName: 'Error', args: ['NOT_MINTED'] }))), 'POSITION_NOT_FOUND');
  // Wrapped external-call failure is classified by its inner reason.
  const inner = encodeErrorResult({ abi: errAbi, errorName: 'InsufficientAllowance', args: [5n] });
  const wrapped = encodeErrorResult({ abi: errAbi, errorName: 'WrappedError', args: [B, '0x23b872dd', inner, '0x12345678'] });
  const w = decodeRevert(wrapped);
  assert.equal(w.inner?.name, 'InsufficientAllowance');
  assert.equal(classifyRevert(w), 'INSUFFICIENT_ALLOWANCE');
  assert.equal(decodeRevert('0x').name, undefined);
  void encodeAbiParameters;
  void ({} as Hex);
});

test('liquidityForAmounts never needs more than the budget (round trip with amountsForLiquidity)', () => {
  const sp = 4339505179874779489431521n;
  const r = { tickLower: -202260, tickUpper: -190260 };
  const budget = { amount0: 10n ** 18n, amount1: 3_000n * 10n ** 6n };
  const l = liquidityForAmounts({ sqrtPriceX96: sp, ...r, ...budget });
  assert.ok(l > 0n);
  const need = amountsForLiquidity({ liquidity: l, sqrtPriceX96: sp, ...r, roundUp: true });
  assert.ok(need.amount0 <= budget.amount0 + 1n && need.amount1 <= budget.amount1 + 1n, 'fits the budget (ceil rounding <= 1 unit)');
  const more = amountsForLiquidity({ liquidity: l + l / 1000n, sqrtPriceX96: sp, ...r, roundUp: true });
  assert.ok(more.amount0 > budget.amount0 || more.amount1 > budget.amount1, 'binding side is tight');
  // out of range: one-sided
  const below = liquidityForAmounts({ sqrtPriceX96: getSqrtPriceAtTick(-210000), ...r, amount0: 10n ** 18n, amount1: 0n });
  assert.ok(below > 0n);
  assert.equal(liquidityForAmounts({ sqrtPriceX96: getSqrtPriceAtTick(-180000), ...r, amount0: 10n ** 18n, amount1: 0n }), 0n);
  throwsCode(() => liquidityForAmounts({ sqrtPriceX96: sp, tickLower: 60, tickUpper: 60, amount0: 1n, amount1: 1n }), 'INVALID_TICK_RANGE');
});
