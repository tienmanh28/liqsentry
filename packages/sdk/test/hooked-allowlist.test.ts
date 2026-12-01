/**
 * P5 Phase 2, Owner decision A (19/11/2026): OPTIONAL `allowedHookedPools` forwarded to
 * validatePoolKey by every read/quote/swap/LP entry point. For EACH function:
 *  (a) no allowlist + hooked key            -> UNSUPPORTED_OPERATION (unchanged behaviour)
 *  (b) allowlist holding exactly that key   -> accepted
 *  (c) allowlist key differing in ONE field -> rejected (table over all 5 PoolKey fields)
 *  (d) empty / undefined / malicious list   -> rejected (inherited, non-array, bad entries)
 *  (e) unhooked key                         -> identical result with or without an allowlist
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, encodeFunctionResult, getAddress, zeroAddress, type Address, type Hex } from 'viem';
import {
  LiqSentryError,
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildExactInputSingle,
  buildExactOutputSingle,
  buildIncreaseLiquidity,
  buildMintPosition,
  createPoolKey,
  poolId,
  prepareExactInputSwap,
  prepareExactOutputSwap,
  quoteExactInputSingle,
  quoteExactOutputSingle,
  readPoolState,
  readPosition,
  v4QuoterAbi,
  type LiqSentryErrorCode,
  type PoolKey,
  type PositionContext,
  type ReadClient,
} from '../src/index.ts';
import { A, B, deployment } from './helpers.ts';

const H = getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ec4080'); // low 14 bits 0x0080
const H2 = getAddress('0x1234567890abcdef1234567890abcdef12340080'); // other hook, valid bits
const K: PoolKey = { currency0: getAddress(A), currency1: getAddress(B), fee: 0x800000, tickSpacing: 60, hooks: H };
const PLAIN = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const quoter = getAddress('0x00000000000000000000000000000000000000b7');
const caller = getAddress('0x00000000000000000000000000000000000000c1');
const T = { deadline: 1_300n, now: 1_000n } as const;

/** Fake node: StateView, PositionManager and V4Quoter reads for `key`; every other call succeeds. */
function client(key: PoolKey): ReadClient {
  const tl = -600;
  const tu = 600;
  const info = (BigInt(tu & 0xffffff) << 32n) | (BigInt(tl & 0xffffff) << 8n);
  const reads: Record<string, unknown> = {
    getSlot0: [2n ** 96n, 0, 0, 0],
    getLiquidity: 10n ** 18n,
    ownerOf: caller,
    getApproved: zeroAddress,
    getPoolAndPositionInfo: [key, info],
    getPositionLiquidity: 10n ** 15n,
    getPositionInfo: [10n ** 15n, 0n, 0n],
    getFeeGrowthInside: [0n, 0n],
    // V4Quoter.poolManager(): quotes verify the quoter by default (FB-2, A2-03).
    poolManager: deployment.poolManager,
  };
  return {
    getChainId: async () => deployment.chainId,
    getBlock: async () => ({ number: 100n, timestamp: 1_000n, hash: '0x01' }),
    getCode: async () => '0x01',
    estimateGas: async () => 1n,
    readContract: async ({ functionName }: { functionName: string }) => {
      assert.ok(functionName in reads, functionName);
      return reads[functionName];
    },
    call: async ({ to, data }: { to: Address; data: Hex }) => {
      if (to !== quoter) return { data: '0x' };
      const { functionName } = decodeFunctionData({ abi: v4QuoterAbi, data });
      return { data: encodeFunctionResult({ abi: v4QuoterAbi, functionName, result: [1_000n, 90_000n] }) };
    },
  } as unknown as ReadClient;
}

const ctx = (key: PoolKey): PositionContext => ({
  chainId: deployment.chainId,
  tokenId: 7n,
  caller,
  owner: caller,
  approved: zeroAddress,
  callerIsOperator: false,
  role: 'owner',
  poolKey: key,
  tickLower: -600,
  tickUpper: 600,
  liquidity: 10n ** 15n,
  hasSubscriber: false,
  subscriber: zeroAddress,
  readAtBlock: 100n,
});

/** `wrap` turns the function's base params/options into the object that may carry the allowlist. */
type Wrap = <O extends object>(base: O) => O;
/** byTokenId: the plan addresses the position by tokenId only, so the key is not in its calldata. */
type Case = { name: string; byTokenId?: true; run: (key: PoolKey, wrap: Wrap) => Promise<unknown> };

const swapBase = (key: PoolKey) => ({ deployment, poolKey: key, tokenIn: A, caller, ...T });
const CASES: Case[] = [
  { name: 'readPoolState', run: (k, w) => readPoolState(client(k), deployment, k, w({})) },
  { name: 'readPosition', run: (k, w) => readPosition(client(k), deployment, 7n, w({ blockNumber: 100n })) },
  {
    name: 'quoteExactInputSingle',
    run: (k, w) => quoteExactInputSingle(client(k), deployment, w({ quoter, poolKey: k, tokenIn: A, amountIn: 10n, slippageBps: 50n })),
  },
  {
    name: 'quoteExactOutputSingle',
    run: (k, w) => quoteExactOutputSingle(client(k), deployment, w({ quoter, poolKey: k, tokenIn: A, amountOut: 10n, slippageBps: 50n })),
  },
  { name: 'buildExactInputSingle', run: async (k, w) => buildExactInputSingle(w({ ...swapBase(k), amountIn: 10n, minAmountOut: 9n })) },
  { name: 'buildExactOutputSingle', run: async (k, w) => buildExactOutputSingle(w({ ...swapBase(k), amountOut: 10n, maxAmountIn: 11n })) },
  {
    name: 'prepareExactInputSwap',
    run: (k, w) =>
      prepareExactInputSwap(w({ client: client(k), deployment, quoter, poolKey: k, tokenIn: A, caller, slippageBps: 50n, ttlSeconds: 300n, amountIn: 10n })),
  },
  {
    name: 'prepareExactOutputSwap',
    run: (k, w) =>
      prepareExactOutputSwap(w({ client: client(k), deployment, quoter, poolKey: k, tokenIn: A, caller, slippageBps: 50n, ttlSeconds: 300n, amountOut: 10n })),
  },
  {
    name: 'buildMintPosition',
    run: async (k, w) =>
      buildMintPosition(w({ deployment, poolKey: k, tickLower: -600, tickUpper: 600, liquidity: 1n, amount0Max: 5n, amount1Max: 5n, caller, ...T })),
  },
  {
    name: 'buildIncreaseLiquidity',
    byTokenId: true,
    run: async (k, w) => buildIncreaseLiquidity(w({ deployment, context: ctx(k), liquidity: 1n, amount0Max: 5n, amount1Max: 5n, ...T })),
  },
  {
    name: 'buildDecreaseLiquidity',
    byTokenId: true,
    run: async (k, w) => buildDecreaseLiquidity(w({ deployment, context: ctx(k), liquidity: 1n, amount0Min: 1n, amount1Min: 1n, ...T })),
  },
  { name: 'buildCollectFees', byTokenId: true, run: async (k, w) => buildCollectFees(w({ deployment, context: ctx(k), ...T })) },
  { name: 'buildBurnPosition', byTokenId: true, run: async (k, w) => buildBurnPosition(w({ deployment, context: ctx(k), amount0Min: 1n, amount1Min: 1n, ...T })) },
];

const none: Wrap = (base) => ({ ...base });
const own = (list: unknown): Wrap => (base) => ({ ...base, allowedHookedPools: list }) as typeof base;
const inherited = (list: unknown): Wrap => (base) => Object.assign(Object.create({ allowedHookedPools: list }), base);

async function rejects(p: Promise<unknown>, code: LiqSentryErrorCode, label: string): Promise<void> {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof LiqSentryError, `${label}: not a LiqSentryError: ${String(e)}`);
    assert.equal(e.code, code, `${label}: ${e.message}`);
    return true;
  });
}

const ONE_FIELD_OFF: readonly [string, PoolKey, LiqSentryErrorCode][] = [
  ['currency0', { ...K, currency0: getAddress('0x1111111111111111111111111111111111111112') }, 'UNSUPPORTED_OPERATION'],
  ['currency1', { ...K, currency1: getAddress('0x2222222222222222222222222222222222222223') }, 'UNSUPPORTED_OPERATION'],
  ['fee (static 3000: not a TradeGuard entry)', { ...K, fee: 3000 }, 'INVALID_INPUT'],
  ['fee (0x800bb8)', { ...K, fee: 0x800bb8 }, 'INVALID_INPUT'],
  ['tickSpacing', { ...K, tickSpacing: 10 }, 'UNSUPPORTED_OPERATION'],
  ['hooks (other TradeGuard-shaped hook)', { ...K, hooks: H2 }, 'UNSUPPORTED_OPERATION'],
  ['hooks (one nibble off)', { ...K, hooks: getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ed4080') }, 'UNSUPPORTED_OPERATION'],
];

const MALICIOUS: readonly [string, Wrap, LiqSentryErrorCode][] = [
  ['undefined', own(undefined), 'UNSUPPORTED_OPERATION'],
  ['empty array', own([]), 'UNSUPPORTED_OPERATION'],
  ['inherited (prototype) allowlist', inherited([K]), 'UNSUPPORTED_OPERATION'],
  ['non-array (hook address)', own(H), 'INVALID_INPUT'],
  ['array of bare hook addresses', own([H]), 'INVALID_INPUT'],
  ['null entry', own([null]), 'INVALID_INPUT'],
  ['entry with unsorted currencies', own([{ ...K, currency0: K.currency1, currency1: K.currency0 }]), 'INVALID_INPUT'],
  ['entry with extra permission bits', own([{ ...K, hooks: getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ec40c0') }]), 'INVALID_INPUT'],
  ['array-like object', own({ 0: K, length: 1 }), 'INVALID_INPUT'],
];

for (const c of CASES) {
  test(`allowlist ${c.name}: (a) default rejects, (b) exact key accepted, (c) one field off rejected, (d) malicious rejected`, async () => {
    await rejects(c.run(K, none), 'UNSUPPORTED_OPERATION', `${c.name} (a)`);
    const ok = await c.run(K, own([K]));
    const okLower = await c.run(K, own([{ ...K, hooks: H.toLowerCase() }]));
    assert.deepEqual(okLower, ok, `${c.name} (b) spelling-insensitive`);
    const json = JSON.stringify(ok, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)).toLowerCase();
    assert.equal(json.includes(H.slice(2).toLowerCase()), c.byTokenId !== true, `${c.name} (b) hooked key in result iff key-addressed`);
    if (typeof ok === 'object' && ok !== null && 'poolId' in ok) {
      assert.equal(ok.poolId, poolId(K, { allowedHookedPools: [K] }), `${c.name} (b) poolId of the hooked key`);
    }
    for (const [field, entry, code] of ONE_FIELD_OFF) {
      await rejects(c.run(K, own([entry])), code, `${c.name} (c) ${field}`);
    }
    for (const [what, wrap, code] of MALICIOUS) {
      await rejects(c.run(K, wrap), code, `${c.name} (d) ${what}`);
    }
  });

  test(`allowlist ${c.name}: (e) unhooked pool behaves the same with or without an allowlist`, async () => {
    const plain = await c.run(PLAIN, none);
    assert.deepEqual(await c.run(PLAIN, own([K])), plain);
    assert.deepEqual(await c.run(PLAIN, own([])), plain);
  });
}
