import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { decodeFunctionData, type Address } from 'viem';
import { parseRuntimeConfig, type PoolConfig } from '../src/config/runtime.ts';
import { planBurn, planCollect, planDecrease, planIncrease, planMint } from '../src/app/positions.ts';
import { planSwap } from '../src/app/swap.ts';
import { DEFAULT_TTL_SECONDS, planTiming, timingBase } from '../src/lib/chainTime.ts';
import type { IndexClient, QuoteResult } from '../../../packages/sdk/src/index.ts';
import { permit2Abi, positionManagerAbi, universalRouterAbi } from '../../../packages/sdk/src/abis.ts';

/**
 * Lỗi 1 (p5fix-04): deadline and Permit2 expiration must not be anchored on an OLD latest block.
 * Base = max(latest block timestamp, wall clock) + 300 s, from ONE helper used by swap and every LP plan.
 */
const WALL = 2_000_000_000n; // fixed wall clock (unix s) for these tests
mock.timers.enable({ apis: ['Date'], now: Number(WALL) * 1000 });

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
const u24 = (n: number) => BigInt(n < 0 ? n + 0x1000000 : n);
const positionInfo = (u24(600) << 32n) | (u24(-600) << 8n);

function clientAt(headTimestamp: bigint): IndexClient {
  return {
    getChainId: async () => 31337,
    getBlock: async () => ({ number: 10n, timestamp: headTimestamp }),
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
}

const quoteAt = (ts: bigint): QuoteResult =>
  ({
    chainId: 31337,
    poolId: `0x${'cd'.repeat(32)}`,
    poolKey: pool.key,
    currencyIn: pool.key.currency0 as Address,
    currencyOut: pool.key.currency1 as Address,
    zeroForOne: true,
    gasEstimate: 1n,
    blockNumber: 10n,
    blockTimestamp: ts,
    quoter: cfg.quoter,
    slippageBps: 50n,
    warnings: [],
    mode: 'EXACT_INPUT',
    specifiedAmount: 10n ** 18n,
    quotedAmount: 3_000_000_000n,
    limit: { minAmountOut: 2_985_000_000n },
  }) as QuoteResult;

/** Outer deadline of the plan's calldata (UniversalRouter.execute / PositionManager.modifyLiquidities). */
function deadlineOf(data: `0x${string}`): bigint {
  try {
    const d = decodeFunctionData({ abi: universalRouterAbi, data });
    return d.args[2] as bigint;
  } catch {
    const d = decodeFunctionData({ abi: positionManagerAbi, data });
    return d.args[1] as bigint;
  }
}

/** Every plan builder the UI uses for a swap or an LP action, run against a chain whose latest block has `ts`. */
async function allPlans(ts: bigint) {
  const c = clientAt(ts);
  const swap = await planSwap(c, cfg, user, quoteAt(ts), { number: 10n, timestamp: ts });
  const mint = await planMint(c, cfg, user, { pool, preset: 'MEDIUM', budget0: 10n ** 18n, budget1: 10n ** 18n, slippageBps: 50n });
  const increase = await planIncrease(c, cfg, user, TOKEN_ID, 10n ** 17n, 10n ** 17n, 50n);
  const decrease = await planDecrease(c, cfg, user, TOKEN_ID, 50, 50n);
  const collect = await planCollect(c, cfg, user, TOKEN_ID);
  const burn = await planBurn(c, cfg, user, TOKEN_ID, 50n);
  return { swap, mint, increase, decrease, collect, burn };
}

const permit2Expirations = (steps: readonly { to: string; data: `0x${string}` }[]) =>
  steps
    .filter((p) => p.to.toLowerCase() === cfg.deployment.permit2.toLowerCase())
    .map((p) => BigInt(decodeFunctionData({ abi: permit2Abi, data: p.data }).args?.[3] as number));

test('helper: base = max(block time, wall clock); deadline = base + 300 s', () => {
  assert.equal(DEFAULT_TTL_SECONDS, 300n);
  assert.equal(timingBase(WALL - 600n), WALL);
  assert.equal(timingBase(WALL + 50n), WALL + 50n);
  assert.deepEqual(planTiming(WALL - 600n, 31337), { now: WALL, deadline: WALL + 300n });
  assert.deepEqual(planTiming(WALL + 50n, 31337), { now: WALL + 50n, deadline: WALL + 350n });
});

test('(a) latest block 10 min old: every deadline is still > the current time (real bug: block 49 + 300 s expired at block 50)', async () => {
  const stale = WALL - 600n;
  const f = await allPlans(stale);
  for (const [name, r] of Object.entries(f)) {
    const d = deadlineOf(r.main.data);
    assert.equal(d, WALL + 300n, `${name}: deadline = wall clock + 300 s`);
    assert.ok(d > WALL, `${name}: deadline after now`);
    assert.ok(d > stale + 300n, `${name}: later than the old block-anchored deadline, which would already be ${WALL - 300n}`);
  }
});

test('(a) Permit2 expiration is also anchored on the same base and keeps its length (+600 s)', async () => {
  const f = await allPlans(WALL - 600n);
  for (const [name, r] of Object.entries({ swap: f.swap, mint: f.mint, increase: f.increase })) {
    const ex = permit2Expirations(r.approvals);
    assert.ok(ex.length > 0, `${name}: fixture needs a Permit2 approval`);
    for (const e of ex) assert.equal(e, WALL + 600n, `${name}: Permit2 expiration = base + 600 s`);
  }
});

test('(b) chain time ahead of the wall clock: deadline stays > the block timestamp', async () => {
  const ahead = WALL + 7_200n;
  const f = await allPlans(ahead);
  for (const [name, r] of Object.entries(f)) {
    const d = deadlineOf(r.main.data);
    assert.equal(d, ahead + 300n, `${name}: deadline = block time + 300 s`);
    assert.ok(d > ahead, `${name}: deadline after the block timestamp`);
  }
  for (const e of permit2Expirations(f.swap.approvals)) assert.equal(e, ahead + 600n);
});

test('(c) swap and every LP plan use the same helper: identical deadline for the same chain/wall-clock state', async () => {
  for (const ts of [WALL - 600n, WALL, WALL + 90n]) {
    const f = await allPlans(ts);
    const expected = planTiming(ts, 31337).deadline;
    for (const [name, r] of Object.entries(f)) {
      assert.equal(deadlineOf(r.main.data), expected, `${name} @ ${ts}`);
    }
    assert.equal(f.swap.deadline, expected);
    assert.equal(f.mint.preview.deadline, expected);
    assert.equal(f.collect.preview.deadline, expected);
  }
});

test('(c) static guard: no module computes a deadline from a block timestamp itself', () => {
  for (const dir of ['src/app', 'src/features/swap', 'src/features/liquidity']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
      if (!/\.tsx?$/.test(f)) continue;
      const text = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8');
      assert.ok(!/timestamp\s*\+\s*DEFAULT_TTL_SECONDS/.test(text), `${dir}/${f} must use planTiming()`);
      assert.ok(!/now:\s*head\.timestamp/.test(text), `${dir}/${f} must use planTiming()`);
    }
  }
});
