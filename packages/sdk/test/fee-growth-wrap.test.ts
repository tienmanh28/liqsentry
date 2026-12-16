import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAddress, zeroAddress } from 'viem';
import { createPoolKey, readPosition, type ReadClient } from '../src/index.ts';
import { A, B, deployment } from './helpers.ts';

/**
 * TH-029 (P7-F5a): uncollected fees are (feeGrowthInside - feeGrowthInsideLast) mod 2^256, times the core
 * liquidity, over 2^128. The v4 core lets fee growth wrap (unchecked uint256), so a position whose last
 * value sits just below 2^256 while the current inside value has wrapped to a small number is owed a small,
 * positive amount, never a negative one and never a near-2^256 one. Expected values are written out by hand
 * (k * L for a delta of k * 2^128), not recomputed with the SDK's own formula.
 */
const Q128 = 2n ** 128n;
const TWO_256 = 2n ** 256n;
const L = 10n ** 15n;
const owner = getAddress('0x00000000000000000000000000000000000000c1');
const KEY = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const info = (BigInt(600 & 0xffffff) << 32n) | (BigInt(-600 & 0xffffff) << 8n);

/** Fake node for one LP NFT: core position (L, last0, last1) and current fee growth inside (g0, g1). */
function client(last: readonly [bigint, bigint], inside: readonly [bigint, bigint]): ReadClient {
  const reads: Record<string, () => unknown> = {
    ownerOf: () => owner,
    getApproved: () => zeroAddress,
    getPoolAndPositionInfo: () => [KEY, info],
    getPositionLiquidity: () => L,
    getSlot0: () => [2n ** 96n, 0, 0, 0],
    getLiquidity: () => 10n ** 18n,
    getPositionInfo: () => [L, last[0], last[1]],
    getFeeGrowthInside: () => [inside[0], inside[1]],
  };
  return {
    getChainId: async () => deployment.chainId,
    getBlock: async () => ({ number: 100n, timestamp: 1_000n, hash: '0x01' }),
    readContract: async ({ functionName }: { functionName: string }) => {
      const f = reads[functionName];
      assert.ok(f !== undefined, functionName);
      return f();
    },
  } as unknown as ReadClient;
}

const fees = async (last: readonly [bigint, bigint], inside: readonly [bigint, bigint]) =>
  (await readPosition(client(last, inside), deployment, 1n, { blockNumber: 100n })).uncollectedFees;

test('TH-029 fee growth wrap-around: last just below 2^256, inside wrapped to a small value -> small positive fees', async () => {
  // token0: last = 2^256 - 3*2^128, inside = 2*2^128 -> delta mod 2^256 = 5*2^128 -> 5*L.
  // token1: last = 2^256 - 1, inside = 2^128 - 1 -> delta = 2^128 -> exactly L.
  const f = await fees([TWO_256 - 3n * Q128, TWO_256 - 1n], [2n * Q128, Q128 - 1n]);
  assert.equal(f.amount0, 5_000_000_000_000_000n);
  assert.equal(f.amount1, 1_000_000_000_000_000n);
  assert.equal(f.provenance, 'derived');
});

test('TH-029 control: no wrap gives the plain difference; equal values give zero; fees are never negative', async () => {
  const plain = await fees([Q128, 0n], [8n * Q128, 7n * Q128]);
  assert.equal(plain.amount0, 7_000_000_000_000_000n);
  assert.equal(plain.amount1, 7_000_000_000_000_000n);
  const none = await fees([TWO_256 - 1n, 123n], [TWO_256 - 1n, 123n]);
  assert.equal(none.amount0, 0n);
  assert.equal(none.amount1, 0n);
  // Sub-unit growth floors to 0, it does not round up and it does not go negative across the wrap.
  const tiny = await fees([TWO_256 - 1n, 0n], [0n, Q128 / L - 1n]);
  assert.equal(tiny.amount0, 0n);
  assert.equal(tiny.amount1, 0n);
});
