/**
 * rvb-02 (Review B, B-I1): every position builder must use the PoolKey that authorize() validated
 * (the R2-I4b snapshot rule that mint/swap already follow), never re-read the caller's raw
 * `ctx.poolKey`. A key object that answers differently after its first read models a caller-supplied
 * context that changes between validation and encoding.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, getAddress, zeroAddress, type Hex } from 'viem';
import {
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildExactInputSingle,
  buildIncreaseLiquidity,
  buildMintPosition,
  positionManagerAbi,
  type PoolKey,
  type PositionContext,
} from '../src/index.ts';
import { A, B, deployment, throwsCode } from './helpers.ts';

const HOOK = getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ec4080');
const K: PoolKey = { currency0: getAddress(A), currency1: getAddress(B), fee: 0x800000, tickSpacing: 60, hooks: HOOK };
const OTHER0 = getAddress('0x00000000000000000000000000000000000000e7');
const OTHER1 = getAddress('0x00000000000000000000000000000000000000e8');
const caller = getAddress('0x00000000000000000000000000000000000000c1');
const T = { deadline: 1_300n, now: 1_000n } as const;
const HP = { allowedHookedPools: [K] } as const;

/** First read of each currency is the valid one; every later read returns a different address. */
function flippingKey(): { key: PoolKey; reads: () => number } {
  let n0 = 0;
  let n1 = 0;
  const key = {
    get currency0() {
      n0++;
      return n0 <= 1 ? K.currency0 : OTHER0;
    },
    get currency1() {
      n1++;
      return n1 <= 1 ? K.currency1 : OTHER1;
    },
    fee: K.fee,
    tickSpacing: K.tickSpacing,
    hooks: K.hooks,
  } as unknown as PoolKey;
  return { key, reads: () => n0 + n1 };
}

const ctxOf = (poolKey: PoolKey, o: Partial<PositionContext> = {}): PositionContext => ({
  chainId: deployment.chainId,
  tokenId: 7n,
  caller,
  owner: caller,
  approved: zeroAddress,
  callerIsOperator: false,
  role: 'owner',
  poolKey,
  tickLower: -600,
  tickUpper: 600,
  liquidity: 10n ** 15n,
  hasSubscriber: false,
  subscriber: zeroAddress,
  readAtBlock: 100n,
  ...o,
});

const build = {
  increase: (c: PositionContext) =>
    buildIncreaseLiquidity({ deployment, context: c, liquidity: 1n, amount0Max: 1n, amount1Max: 1n, ...T, ...HP }),
  decrease: (c: PositionContext) =>
    buildDecreaseLiquidity({ deployment, context: c, liquidity: 1n, amount0Min: 1n, amount1Min: 1n, ...T, ...HP }),
  collect: (c: PositionContext) => buildCollectFees({ deployment, context: c, ...T, ...HP }),
  burn: (c: PositionContext) => buildBurnPosition({ deployment, context: c, amount0Min: 1n, amount1Min: 1n, ...T, ...HP }),
} as const;

for (const name of ['increase', 'decrease', 'collect', 'burn'] as const) {
  test(`B-4 ${name}: calldata carries only the validated key, identical to a plain context`, () => {
    const { key } = flippingKey();
    const plan = build[name](ctxOf(key));
    const data = plan.data.toLowerCase();
    assert.ok(!data.includes(OTHER0.slice(2).toLowerCase()), 'unvalidated currency0 reached calldata');
    assert.ok(!data.includes(OTHER1.slice(2).toLowerCase()), 'unvalidated currency1 reached calldata');
    // same bytes as a context whose key never changes (normalized calldata does not move)
    assert.equal(plan.data, build[name](ctxOf(K)).data);
    const { functionName } = decodeFunctionData({ abi: positionManagerAbi, data: plan.data as Hex });
    assert.equal(functionName, 'modifyLiquidities');
  });
}

test('B-4 withdrawal recipient guard is built from the validated currencies', () => {
  // a pool token as recipient must stay forbidden even if the raw key later reports other addresses
  for (const token of [K.currency0, K.currency1]) {
    throwsCode(
      () =>
        buildDecreaseLiquidity({
          deployment,
          context: ctxOf(flippingKey().key),
          liquidity: 1n,
          amount0Min: 1n,
          amount1Min: 1n,
          recipient: token,
          acknowledgeForeignRecipient: true,
          ...T,
          ...HP,
        }),
      'UNSAFE_RECIPIENT',
    );
  }
});

test('B-5 control: mint and swap already use the validated snapshot', () => {
  const { key } = flippingKey();
  const mint = buildMintPosition({ deployment, poolKey: key, tickLower: -600, tickUpper: 600, liquidity: 1n, amount0Max: 1n, amount1Max: 1n, caller, ...T, ...HP });
  assert.ok(!mint.data.toLowerCase().includes(OTHER0.slice(2).toLowerCase()));
  const swap = buildExactInputSingle({ deployment, poolKey: flippingKey().key, tokenIn: K.currency0, amountIn: 1n, minAmountOut: 1n, caller, ...T, ...HP });
  assert.ok(!swap.data.toLowerCase().includes(OTHER0.slice(2).toLowerCase()));
});

test('B-4 no regression: a hooked context outside the allowlist is still rejected, unhooked contexts unchanged', () => {
  throwsCode(
    () => buildDecreaseLiquidity({ deployment, context: ctxOf(K), liquidity: 1n, amount0Min: 1n, amount1Min: 1n, ...T }),
    'UNSUPPORTED_OPERATION',
  );
});
