import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData } from 'viem';
import { parseRuntimeConfig } from '../src/config/runtime.ts';
import type { PoolConfig } from '../src/config/runtime.ts';
import { planBurn, planCollect, planDecrease, planIncrease, planMint } from '../src/app/positions.ts';
import { buildExactInputSingle, type IndexClient } from '../../../packages/sdk/src/index.ts';
import { positionManagerAbi, universalRouterAbi } from '../../../packages/sdk/src/abis.ts';
import { NORMALIZED_DEADLINE, normalizeCalldata, normalizedHash } from './normalize.ts';

/**
 * P5 L2 (p5lp-05): normalised calldata hash per flow (swap, mint, increase, decrease, collect, burn).
 * The deadline is decoded and replaced by a constant, then the calldata is hashed. Fixed addresses,
 * block time and pool state make the hashes reproducible, so they are pinned as golden values: a
 * change in what the app builds (not in how it is displayed) turns this test red.
 */
const A = '0x1111111111111111111111111111111111111111';
const B = '0x2222222222222222222222222222222222222222';
const user = '0x00000000000000000000000000000000000a11ce' as const;
const cfg = parseRuntimeConfig({
  version: 1,
  chainId: 31337,
  rpcUrl: 'http://127.0.0.1:8545',
  deployment: {
    poolManager: '0x00000000000000000000000000000000000000a1',
    positionManager: '0x00000000000000000000000000000000000000a2',
    permit2: '0x00000000000000000000000000000000000000a3',
    universalRouter: '0x00000000000000000000000000000000000000a4',
    stateView: '0x00000000000000000000000000000000000000a5',
  },
  quoter: '0x00000000000000000000000000000000000000a6',
  deploymentBlock: '1',
  deploymentBlockHash: `0x${'11'.repeat(32)}`,
  tokens: [
    { address: A, symbol: 'WETH', decimals: 18 },
    { address: B, symbol: 'mUSDC-A', decimals: 18 },
  ],
  pools: [{ name: 'WETH / mUSDC-A', tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 }],
});
const pool0 = cfg.pools[0];
if (pool0 === undefined) throw new Error('fixture has no pool');
const pool: PoolConfig = pool0;
const TOKEN_ID = 7n;
const T_LOWER = -600;
const T_UPPER = 600;
const u24 = (n: number) => BigInt(n < 0 ? n + 0x1000000 : n);
const positionInfo = (u24(T_UPPER) << 32n) | (u24(T_LOWER) << 8n);

const fakeClient = {
  getChainId: async () => 31337,
  getBlock: async () => ({ number: 10n, timestamp: 1_000n }),
  readContract: async (p: { functionName: string; args?: readonly unknown[] }) => {
    switch (p.functionName) {
      case 'getSlot0': return [2n ** 96n, 0, 0, 3000];
      case 'getLiquidity': return 10n ** 20n;
      case 'balanceOf': return 10n ** 24n;
      case 'allowance': return p.args?.length === 2 ? 0n : [0n, 0, 0];
      case 'ownerOf': return user;
      case 'getApproved': return '0x0000000000000000000000000000000000000000';
      case 'isApprovedForAll': return false;
      case 'getPoolAndPositionInfo': return [pool.key, positionInfo];
      case 'getPositionLiquidity': return 10n ** 18n;
      case 'subscriber': return '0x0000000000000000000000000000000000000000';
      default: throw new Error(`unexpected read ${p.functionName}`);
    }
  },
} as unknown as IndexClient;

async function flows() {
  const swap = buildExactInputSingle({
    deployment: cfg.deployment,
    poolKey: pool.key,
    tokenIn: pool.key.currency0,
    amountIn: 10n ** 18n,
    minAmountOut: 9n * 10n ** 17n,
    caller: user,
    deadline: 1_300n,
    now: 1_000n,
  });
  return {
    swap,
    mint: (await planMint(fakeClient, cfg, user, { pool, preset: 'MEDIUM', budget0: 10n ** 18n, budget1: 10n ** 18n, slippageBps: 50n })).main,
    increase: (await planIncrease(fakeClient, cfg, user, TOKEN_ID, 10n ** 17n, 10n ** 17n, 50n)).main,
    decrease: (await planDecrease(fakeClient, cfg, user, TOKEN_ID, 50, 50n)).main,
    collect: (await planCollect(fakeClient, cfg, user, TOKEN_ID)).main,
    burn: (await planBurn(fakeClient, cfg, user, TOKEN_ID, 50n)).main,
  };
}

/** Golden normalised hashes for the fixed inputs above. */
const GOLDEN: Record<string, string> = {
  swap: '0x8d7d7394964b15aa228f8e989897a4c39647c7fd6be8e446a7ea977b9163d012',
  mint: '0x30fdea580d467a25f2ab64d72351c05ac71651fffd1636e97bec41793e25be57',
  increase: '0x93441c89733bc45fd152415f2202feb685a29e7b09d1122fe90975dc03e8d185',
  decrease: '0x9612a966eb65982fe936ff04fa383a710bdfc69479f0f41eac60de40515a6c51',
  collect: '0x340696ceaf96eac80edd682826d81b1b9543fd50dcf843a86a4cb47c02d9f85d',
  burn: '0xf1d23b6e466e6f50efdd6a21939fcdfc780cfac5b779238725a4c841901e34e3',
};

test('normalisation: only the outer deadline changes; the rest of the calldata is untouched', async () => {
  const f = await flows();
  for (const [name, plan] of Object.entries(f)) {
    const abi = name === 'swap' ? universalRouterAbi : positionManagerAbi;
    const before = decodeFunctionData({ abi, data: plan.data });
    const after = decodeFunctionData({ abi, data: normalizeCalldata(plan.data) });
    assert.equal(before.functionName, after.functionName, name);
    const b = before.args as readonly unknown[];
    const a = after.args as readonly unknown[];
    assert.equal(b[0], a[0], `${name}: first arg unchanged`);
    if (name === 'swap') assert.deepEqual(b[1], a[1], 'swap inputs unchanged');
    assert.equal(a[a.length - 1], NORMALIZED_DEADLINE);
    assert.equal(b[b.length - 1], 1_300n, `${name}: built deadline = block time + 300 s`);
  }
});

test('a different deadline gives the same normalised hash; a different amount does not', async () => {
  const f = await flows();
  const later = buildExactInputSingle({ deployment: cfg.deployment, poolKey: pool.key, tokenIn: pool.key.currency0, amountIn: 10n ** 18n, minAmountOut: 9n * 10n ** 17n, caller: user, deadline: 1_500n, now: 1_100n });
  assert.notEqual(later.data, f.swap.data);
  assert.equal(normalizedHash(later.data), normalizedHash(f.swap.data));
  const other = buildExactInputSingle({ deployment: cfg.deployment, poolKey: pool.key, tokenIn: pool.key.currency0, amountIn: 10n ** 18n + 1n, minAmountOut: 9n * 10n ** 17n, caller: user, deadline: 1_300n, now: 1_000n });
  assert.notEqual(normalizedHash(other.data), normalizedHash(f.swap.data));
});

test('golden normalised hashes (fixed inputs)', async () => {
  const f = await flows();
  const got = Object.fromEntries(Object.entries(f).map(([k, p]) => [k, normalizedHash(p.data)]));
  assert.deepEqual(got, GOLDEN);
});
