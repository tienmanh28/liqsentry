import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { getAddress, keccak256, type Address } from 'viem';
import { parseRuntimeConfig } from '../src/config/runtime.ts';
import { planSwap } from '../src/app/swap.ts';
import { browserStore, loadPrefs, savePrefs, type KeyValueStore, type Prefs } from '../src/i18n/prefs.ts';
import { fmt, fmtCeil } from '../src/lib/format.ts';
import {
  CONNECT_TIMEOUT_MS,
  WalletTimeoutError,
  connectErrorCode,
  initialWallet,
  walletView,
  withTimeout,
  type WalletState,
} from '../src/wallet/eip1193.ts';
import type { QuoteResult, ReadClient } from '../../../packages/sdk/src/index.ts';

// Plans anchor deadlines on max(block time, wall clock) (src/lib/chainTime.ts). These fixtures use a tiny
// block time (1_000 s), so the wall clock is frozen at the epoch to keep the base = block time.
mock.timers.enable({ apis: ['Date'], now: 0 });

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
    { address: B, symbol: 'mUSDC-A', decimals: 6 },
  ],
  pools: [{ name: 'WETH / mUSDC-A', tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 }],
});

/** Chain reads planSwap makes: token balance, ERC-20 allowance to Permit2, Permit2 allowance. */
const fakeClient = {
  readContract: async (p: { functionName: string; args?: readonly unknown[] }) => {
    if (p.functionName === 'balanceOf') return 10n ** 24n;
    if (p.functionName === 'allowance' && p.args?.length === 2) return 0n;
    if (p.functionName === 'allowance' && p.args?.length === 3) return [0n, 0, 0];
    throw new Error(`unexpected read ${p.functionName}`);
  },
} as unknown as ReadClient;

const pool = cfg.pools[0];
if (pool === undefined) throw new Error('fixture has no pool');
const head = { number: 10n, timestamp: 1_000n };
const quoteBase = {
  chainId: 31337,
  poolId: `0x${'cd'.repeat(32)}`,
  poolKey: pool.key,
  currencyIn: pool.key.currency0 as Address,
  currencyOut: pool.key.currency1 as Address,
  zeroForOne: true,
  gasEstimate: 1n,
  blockNumber: head.number,
  blockTimestamp: head.timestamp,
  quoter: cfg.quoter,
  slippageBps: 50n,
  warnings: [],
} as const;
const exactIn: QuoteResult = { ...quoteBase, mode: 'EXACT_INPUT', specifiedAmount: 10n ** 18n, quotedAmount: 3_000_000_000n, limit: { minAmountOut: 2_985_000_000n } } as QuoteResult;
const exactOut: QuoteResult = { ...quoteBase, mode: 'EXACT_OUTPUT', specifiedAmount: 3_000_000_000n, quotedAmount: 10n ** 18n, limit: { maxAmountIn: 1_005_000_000_000_000_000n } } as QuoteResult;

const canon = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? `${x}n` : x));

function withPrefs<T>(p: Prefs, f: () => Promise<T>): Promise<T> {
  const data = new Map<string, string>();
  const store: KeyValueStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  const g = globalThis as Record<string, unknown>;
  const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
  Object.defineProperty(g, 'localStorage', { configurable: true, value: store });
  savePrefs(browserStore(), p);
  assert.deepEqual(loadPrefs(browserStore()), p, 'display preferences really switched');
  return f().finally(() => {
    if (had === undefined) delete g['localStorage'];
    else Object.defineProperty(g, 'localStorage', had);
  });
}

// ------------------------------------------------------------------ FE-AC-16 (unit layer)

for (const q of [exactIn, exactOut]) {
  test(`same input, both display modes and languages -> identical transactions (${q.mode})`, async () => {
    const runs = [];
    for (const p of [
      { mode: 'easy', lang: 'vi' },
      { mode: 'expert', lang: 'vi' },
      { mode: 'easy', lang: 'en' },
      { mode: 'expert', lang: 'en' },
    ] as const) {
      runs.push(await withPrefs(p, () => planSwap(fakeClient, cfg, user, q, head)));
    }
    const [first, ...rest] = runs;
    assert.ok(first !== undefined);
    assert.equal(first.approvals.length, 2, 'fixture needs both approval layers');
    for (const r of rest) {
      assert.equal(canon(r), canon(first));
      assert.equal(keccak256(r.main.data), keccak256(first.main.data));
      assert.deepEqual(
        r.approvals.map((a) => keccak256(a.data)),
        first.approvals.map((a) => keccak256(a.data)),
      );
    }
    assert.equal(first.main.to, cfg.deployment.universalRouter);
    assert.equal(first.main.from, getAddress(user));
  });
}

// ------------------------------------------------------------------ wallet states (FE-AC-18, unit layer)

test('wallet view: four display states (no wallet has two variants)', () => {
  const base: WalletState = { status: 'CONNECTED', account: user, chainId: 31337, error: undefined };
  assert.equal(walletView(initialWallet(undefined), 31337), 'NO_WALLET');
  assert.equal(walletView(initialWallet({ request: async () => null }), 31337), 'NOT_CONNECTED');
  assert.equal(walletView({ ...base, status: 'CONNECTING' }, 31337), 'CONNECTING');
  assert.equal(walletView(base, 31337), 'CONNECTED');
  assert.equal(walletView({ ...base, chainId: 1 }, 31337), 'WRONG_CHAIN');
  assert.equal(walletView({ ...base, chainId: undefined }, 31337), 'WRONG_CHAIN', 'unknown chain is never treated as the right one');
});

test('wallet connect: a wallet that never answers times out instead of "Connecting…" forever', async () => {
  const never = new Promise<never>(() => {});
  await assert.rejects(withTimeout(never, 20), WalletTimeoutError);
  try {
    await withTimeout(never, 5);
  } catch (e) {
    assert.equal(connectErrorCode(e), 'CONNECT_TIMEOUT');
  }
  assert.equal(await withTimeout(Promise.resolve(7), 50), 7);
  assert.ok(CONNECT_TIMEOUT_MS >= 10_000 && CONNECT_TIMEOUT_MS <= 120_000);
});

test('wallet connect: error codes for reject, pending request and generic failure', () => {
  assert.equal(connectErrorCode({ code: 4001 }), 'CONNECT_REJECTED');
  assert.equal(connectErrorCode({ code: -32002, message: 'Request of type wallet_requestPermissions already pending' }), 'CONNECT_PENDING');
  assert.equal(connectErrorCode(new Error('boom')), 'CONNECT_FAILED');
});

// ------------------------------------------------------------------ display rounding

test('amount display: minima round down, maxima round up (a shown "at most" is never below the limit)', () => {
  assert.equal(fmt(1_234_567_891_000_000_000n, 18), '1.234567');
  assert.equal(fmtCeil(1_234_567_891_000_000_000n, 18), '1.234568');
  assert.equal(fmtCeil(1_234_567_000_000_000_000n, 18), '1.234567', 'exact value is not bumped');
  assert.equal(fmtCeil(1_005_000_000n, 6), fmt(1_005_000_000n, 6), '6-decimal token shown exactly');
});
