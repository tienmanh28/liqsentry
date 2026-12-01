// FB-2 item 2 (Review A2-05): the pool's hook contract is never a valid recipient, even with both
// confirmations (foreign + contract). A hook that has no withdraw path would keep the funds forever.
import assert from 'node:assert/strict';
import test from 'node:test';
import { getAddress, zeroAddress } from 'viem';
import {
  LiqSentryError,
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildExactInputSingle,
  buildExactOutputSingle,
  buildMintPosition,
  type PoolKey,
  type PositionContext,
} from '../src/index.ts';
import { A, B, deployment } from './helpers.ts';

const H = getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ec4080'); // TradeGuard-shaped hook (bits 0x0080)
const K: PoolKey = { currency0: getAddress(A), currency1: getAddress(B), fee: 0x800000, tickSpacing: 60, hooks: H };
const caller = getAddress('0x00000000000000000000000000000000000000c1');
const OTHER = getAddress('0x00000000000000000000000000000000000000d1'); // control: an unrelated contract
const T = { deadline: 1_300n, now: 1_000n, allowedHookedPools: [K] } as const;

const ctx: PositionContext = {
  chainId: deployment.chainId,
  tokenId: 7n,
  caller,
  owner: caller,
  approved: zeroAddress,
  callerIsOperator: false,
  role: 'owner',
  poolKey: K,
  tickLower: -600,
  tickUpper: 600,
  liquidity: 10n ** 15n,
  hasSubscriber: false,
  subscriber: zeroAddress,
  readAtBlock: 100n,
};

/** Fully confirmed foreign contract recipient: every opt-in the policy asks for is given. */
const to = (r: string) => ({
  recipient: r,
  acknowledgeForeignRecipient: true,
  recipientCheck: { address: getAddress(r), isContract: true },
  acknowledgeContractRecipient: true,
});

const CASES: [string, (r: string) => unknown][] = [
  ['buildExactInputSingle', (r) => buildExactInputSingle({ deployment, poolKey: K, tokenIn: A, caller, amountIn: 10n, minAmountOut: 9n, ...T, ...to(r) })],
  ['buildExactOutputSingle', (r) => buildExactOutputSingle({ deployment, poolKey: K, tokenIn: A, caller, amountOut: 10n, maxAmountIn: 11n, ...T, ...to(r) })],
  ['buildMintPosition', (r) => buildMintPosition({ deployment, poolKey: K, tickLower: -600, tickUpper: 600, liquidity: 1n, amount0Max: 5n, amount1Max: 5n, caller, ...T, ...to(r) })],
  ['buildDecreaseLiquidity', (r) => buildDecreaseLiquidity({ deployment, context: ctx, liquidity: 1n, amount0Min: 1n, amount1Min: 1n, ...T, ...to(r) })],
  ['buildCollectFees', (r) => buildCollectFees({ deployment, context: ctx, ...T, ...to(r) })],
  ['buildBurnPosition', (r) => buildBurnPosition({ deployment, context: ctx, amount0Min: 1n, amount1Min: 1n, ...T, ...to(r) })],
];

for (const [name, run] of CASES) {
  test(`A2-05 ${name}: control — a confirmed foreign contract recipient is still accepted`, () => {
    assert.doesNotThrow(() => run(OTHER));
  });

  test(`A2-05 ${name}: the pool's hook address is refused as recipient (UNSAFE_RECIPIENT)`, () => {
    assert.throws(
      () => run(H),
      (e: unknown) => e instanceof LiqSentryError && e.code === 'UNSAFE_RECIPIENT',
    );
    // Lower-case spelling of the same address is the same recipient.
    assert.throws(
      () => run(H.toLowerCase()),
      (e: unknown) => e instanceof LiqSentryError && e.code === 'UNSAFE_RECIPIENT',
    );
  });
}
