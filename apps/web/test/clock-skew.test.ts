import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, type Address } from 'viem';
import { parseRuntimeConfig, type PoolConfig, type RuntimeConfig } from '../src/config/runtime.ts';
import { planMint } from '../src/app/positions.ts';
import { planSwap } from '../src/app/swap.ts';
import * as chainTime from '../src/lib/chainTime.ts';
import { explainError } from '../src/lib/errors.ts';
import type { IndexClient, QuoteResult } from '../../../packages/sdk/src/index.ts';
import { positionManagerAbi } from '../../../packages/sdk/src/abis.ts';

/**
 * rvb-03 (Review B, B-L1). On a real network a browser clock that disagrees with the latest block by
 * more than one hour must block signing (it would push the deadline and the Permit2 expiry years away).
 * On the local Anvil chain (31337) nothing changes: its latest block is legitimately old.
 */
const WALL = 2_000_000_000n; // fixed wall clock (unix s)
mock.timers.enable({ apis: ['Date'], now: Number(WALL) * 1000 });
const HOUR = 3_600n;

const A = '0x1111111111111111111111111111111111111111';
const B = '0x2222222222222222222222222222222222222222';
const user = '0x00000000000000000000000000000000000a11ce' as const;
const base = parseRuntimeConfig({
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
/** The same deployment seen as another network (the app itself only loads 31337 today). */
const cfgOn = (chainId: number): RuntimeConfig => ({ ...base, chainId, deployment: { ...base.deployment, chainId } }) as RuntimeConfig;
const pool0 = base.pools[0];
if (pool0 === undefined) throw new Error('fixture has no pool');
const pool: PoolConfig = pool0;

function clientAt(chainId: number, headTimestamp: bigint): IndexClient {
  return {
    getChainId: async () => chainId,
    getBlock: async () => ({ number: 10n, timestamp: headTimestamp }),
    readContract: async (p: { functionName: string; args?: readonly unknown[] }) => {
      switch (p.functionName) {
        case 'getSlot0': return [2n ** 96n, 0, 0, 3000];
        case 'getLiquidity': return 10n ** 20n;
        case 'balanceOf': return 10n ** 24n;
        case 'allowance': return p.args?.length === 2 ? 0n : [0n, 0, 0];
        default: throw new Error(`unexpected read ${p.functionName}`);
      }
    },
  } as unknown as IndexClient;
}

const quote = (chainId: number, ts: bigint): QuoteResult =>
  ({
    chainId,
    poolId: `0x${'cd'.repeat(32)}`,
    poolKey: pool.key,
    currencyIn: pool.key.currency0 as Address,
    currencyOut: pool.key.currency1 as Address,
    zeroForOne: true,
    gasEstimate: 1n,
    blockNumber: 10n,
    blockTimestamp: ts,
    quoter: base.quoter,
    slippageBps: 50n,
    warnings: [],
    mode: 'EXACT_INPUT',
    specifiedAmount: 10n ** 18n,
    quotedAmount: 3_000_000_000n,
    limit: { minAmountOut: 2_985_000_000n },
  }) as QuoteResult;

const mint = (chainId: number, head: bigint) =>
  planMint(clientAt(chainId, head), cfgOn(chainId), user, { pool, preset: 'MEDIUM', budget0: 10n ** 18n, budget1: 10n ** 18n, slippageBps: 50n });
const swap = (chainId: number, head: bigint) =>
  planSwap(clientAt(chainId, head), cfgOn(chainId), user, quote(chainId, head), { number: 10n, timestamp: head });

const isSkew = (e: unknown) => e instanceof Error && /\bCLOCK_SKEW\b/.test(e.message);
const deadlineOfMint = (data: `0x${string}`) => decodeFunctionData({ abi: positionManagerAbi, data }).args[1] as bigint;

// ---------------------------------------------------------------- real network: blocked

test('real network: a browser clock 2 days ahead of the latest block blocks every plan (nothing to sign)', async () => {
  const head = WALL - 2n * 24n * HOUR;
  await assert.rejects(mint(1, head), isSkew);
  await assert.rejects(swap(1, head), isSkew);
});

test('real network: a browser clock 2 days BEHIND the chain is blocked as well (clocks disagree, either way)', async () => {
  const head = WALL + 2n * 24n * HOUR;
  await assert.rejects(mint(1, head), isSkew);
  await assert.rejects(swap(1, head), isSkew);
});

test('real network: threshold is 1 hour (3600 s passes, 3601 s is blocked), either direction', async () => {
  for (const sign of [1n, -1n]) {
    const ok = await mint(1, WALL - sign * HOUR);
    assert.ok(deadlineOfMint(ok.main.data) > 0n);
    await assert.rejects(mint(1, WALL - sign * (HOUR + 1n)), isSkew);
  }
});

test('real network: a normal clock (a few seconds apart) still builds plans with the usual deadline', async () => {
  const head = WALL - 12n;
  const m = await mint(1, head);
  assert.equal(deadlineOfMint(m.main.data), WALL + 300n);
  assert.equal((await swap(1, head)).deadline, WALL + 300n);
});

// ---------------------------------------------------------------- Anvil: unchanged

test('Anvil 31337: an old chain (days) or a chain ahead still builds plans exactly as before', async () => {
  for (const head of [WALL - 2n * 24n * HOUR, WALL - 600n, WALL + 7_200n, WALL + 2n * 24n * HOUR]) {
    const expectedNow = head > WALL ? head : WALL;
    const m = await mint(31337, head);
    assert.equal(deadlineOfMint(m.main.data), expectedNow + 300n, `mint @ ${head}`);
    assert.equal((await swap(31337, head)).deadline, expectedNow + 300n, `swap @ ${head}`);
  }
});

// ---------------------------------------------------------------- helper API

test('helper: assessClock is local-chain aware and symmetric around the threshold', () => {
  const nowMs = Number(WALL) * 1000;
  assert.equal(chainTime.MAX_CLOCK_SKEW_SECONDS, HOUR);
  assert.deepEqual(chainTime.assessClock(31337, WALL - 99n * HOUR, nowMs), { ok: true });
  assert.deepEqual(chainTime.assessClock(31337, WALL + 99n * HOUR, nowMs), { ok: true });
  assert.deepEqual(chainTime.assessClock(1, WALL - HOUR, nowMs), { ok: true });
  assert.deepEqual(chainTime.assessClock(1, WALL + HOUR, nowMs), { ok: true });
  assert.deepEqual(chainTime.assessClock(1, WALL - HOUR - 1n, nowMs), { ok: false, skewSeconds: HOUR + 1n });
  assert.deepEqual(chainTime.assessClock(1, WALL + HOUR + 1n, nowMs), { ok: false, skewSeconds: -(HOUR + 1n) });
});

test('helper: planTiming(head, chainId, nowMs) keeps its result on 31337 and throws a typed error elsewhere', () => {
  const nowMs = Number(WALL) * 1000;
  assert.deepEqual(chainTime.planTiming(WALL - 600n, 31337, nowMs), { now: WALL, deadline: WALL + 300n });
  assert.deepEqual(chainTime.planTiming(WALL + 50n, 1, nowMs), { now: WALL + 50n, deadline: WALL + 350n });
  assert.throws(() => chainTime.planTiming(WALL - 2n * HOUR, 1, nowMs), (e: unknown) => e instanceof chainTime.ClockSkewError && e.skewSeconds === 2n * HOUR);
});

// ---------------------------------------------------------------- wording (VI/EN, Easy/Expert)

test('wording: plain-language sentence in VI and EN; Easy shows the sentence only, Expert keeps the original error', () => {
  const err = new chainTime.ClockSkewError(7_200n);
  const original = err.message;
  assert.match(original, /\bCLOCK_SKEW\b/);
  const sentences = {
    vi: explainError(original, 'vi', 'easy'),
    en: explainError(original, 'en', 'easy'),
  };
  assert.match(sentences.vi, /đồng hồ/i);
  assert.match(sentences.en, /clock/i);
  assert.ok(!sentences.vi.includes('CLOCK_SKEW') && !sentences.en.includes('CLOCK_SKEW'), 'Easy hides the technical code');
  for (const lang of ['vi', 'en'] as const) {
    const expert = explainError(original, lang, 'expert');
    assert.ok(expert.startsWith(sentences[lang]), 'Expert starts with the same sentence');
    assert.ok(expert.includes(original), 'Expert appends the original error');
  }
  assert.match(sentences.en, /1 hour/i, 'the threshold is stated in plain units');
  assert.match(sentences.vi, /1 giờ/i);
});
