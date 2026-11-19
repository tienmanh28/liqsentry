import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { keccak256 } from 'viem';
import { parseRuntimeConfig } from '../src/config/runtime.ts';
import { planMint } from '../src/app/positions.ts';
import { fmtApprox, lpActions, rangeBarModel, rangeSide, tickToPrice } from '../src/app/lpView.ts';
import { positionSource, signalScope, sortSignals } from '../src/app/riskSignals.ts';
import { clipMiddle } from '../src/lib/format.ts';
import { activityKindKey, activityStateKey, confidenceKey, riskKey, severityKey } from '../src/features/risk/riskText.ts';
import { isGlossaryKey } from '../src/i18n/glossary.ts';
import { STRINGS } from '../src/i18n/strings.ts';
import { browserStore, loadPrefs, savePrefs, type KeyValueStore, type Prefs } from '../src/i18n/prefs.ts';
import type { IndexClient, PlanKind, RiskFlag, RiskFlagCode } from '../../../packages/sdk/src/index.ts';
import type { TxSnapshot } from '../src/app/txMachine.ts';

// Plans anchor deadlines on max(block time, wall clock) (src/lib/chainTime.ts). These fixtures use a tiny
// block time (1_000 s), so the wall clock is frozen at the epoch to keep the base = block time.
mock.timers.enable({ apis: ['Date'], now: 0 });

/**
 * P5 UX part 2 (Master Spec §3.M): Liquidity and Risk & Activity pages — pure display helpers, the
 * LP exit invariant, translations for every SDK code, and FE-AC-16 for the mint plan.
 */
const SRC = join(import.meta.dirname, '..', 'src');
const has = (k: string) => Object.prototype.hasOwnProperty.call(STRINGS, k);

// Exhaustive at compile time: adding an SDK code without listing it here is a type error.
const CODES: Record<RiskFlagCode, true> = {
  OUT_OF_RANGE: true,
  BROAD_OPERATOR_APPROVAL: true,
  TOKEN_APPROVAL_ACTIVE: true,
  POSITION_CONTEXT_STALE: true,
  QUOTE_STALE: true,
  RECIPIENT_REQUIRES_CONFIRMATION: true,
  UNKNOWN_OPERATOR_HISTORY: true,
  INCOMPLETE_INDEXING: true,
  FEE_ESTIMATE_ONLY: true,
  SUBSCRIBER_PRESENT: true,
  NFT_RETURNED_TO_PREVIOUS_OWNER: true,
};
const KINDS: Record<PlanKind, true> = {
  swapExactInputSingle: true,
  swapExactOutputSingle: true,
  mintPosition: true,
  increaseLiquidity: true,
  decreaseLiquidity: true,
  collectFees: true,
  burnPosition: true,
  erc20Approve: true,
  permit2Approve: true,
  nftApprove: true,
  nftSetApprovalForAll: true,
};
const STATES: Record<TxSnapshot['state'], true> = {
  IDLE: true,
  VALIDATING: true,
  NEEDS_APPROVAL: true,
  SIMULATING: true,
  AWAITING_WALLET: true,
  SUBMITTED: true,
  CONFIRMING: true,
  CONFIRMED: true,
  FAILED: true,
  REJECTED: true,
  UNKNOWN: true,
};

// ------------------------------------------------------------------ range bar + prices (display only)

test('range side follows v4 semantics: tickLower <= tick < tickUpper is inside', () => {
  assert.equal(rangeSide(-61, -60, 60), 'below');
  assert.equal(rangeSide(-60, -60, 60), 'inside');
  assert.equal(rangeSide(59, -60, 60), 'inside');
  assert.equal(rangeSide(60, -60, 60), 'above');
});

test('range bar: marker sits inside the band exactly when the price is in range; all positions in 0..100', () => {
  for (const [tick, lo, hi] of [
    [0, -600, 600],
    [-5000, -600, 600],
    [9000, -600, 600],
    [-196_257, -199_260, -193_260],
    [-600, -600, 600],
  ] as const) {
    const m = rangeBarModel(tick, lo, hi);
    for (const v of [m.lowerPct, m.upperPct, m.currentPct]) assert.ok(v >= 0 && v <= 100, `${v} out of 0..100`);
    assert.ok(m.lowerPct < m.upperPct);
    const inBand = m.currentPct >= m.lowerPct && m.currentPct < m.upperPct;
    assert.equal(inBand, m.side === 'inside', `tick ${tick} in [${lo}, ${hi})`);
    assert.ok(m.lowerPct > 0 && m.upperPct < 100, 'margin on both sides');
  }
});

test('tick -> price labels: 1.0001^tick scaled by decimals; non-finite shows a dash', () => {
  assert.equal(tickToPrice(0, 18, 6), 1e12);
  assert.ok(Math.abs(tickToPrice(-196_257, 18, 6) - 2999.6) < 1, 'about 3000 mUSDC per WETH');
  assert.equal(fmtApprox(2999.61234567), '2999.61');
  assert.equal(fmtApprox(0), '—');
  assert.equal(fmtApprox(Number.POSITIVE_INFINITY), '—');
  assert.match(fmtApprox(1e-9), /e-9$/);
});

test('long values are clipped for display only (head…tail), short ones untouched', () => {
  const data = `0x${'ab'.repeat(300)}`;
  const c = clipMiddle(data);
  assert.ok(c.length < 40);
  assert.ok(c.startsWith(data.slice(0, 18)) && c.endsWith(data.slice(-16)));
  assert.equal(clipMiddle('0x1234'), '0x1234');
});

// ------------------------------------------------------------------ LP exit invariant (FR-010/011/012)

test('collect / remove / burn are enabled from wallet + busy + liquidity only (no oracle or guard input)', () => {
  for (const ready of [true, false])
    for (const busy of [true, false])
      for (const liquidity of [0n, 1n]) {
        const a = lpActions({ ready, busy, liquidity });
        assert.equal(a.collect, ready && !busy && liquidity > 0n);
        assert.equal(a.decrease, ready && !busy && liquidity > 0n);
        assert.equal(a.burn, ready && !busy);
        assert.equal(a.increase, ready && !busy);
      }
  const lp = readFileSync(join(SRC, 'app', 'lpView.ts'), 'utf8');
  assert.doesNotMatch(lp, /^import /m, 'lpView.ts must stay pure (no imports)');
  const item = readFileSync(join(SRC, 'features', 'liquidity', 'PositionItem.tsx'), 'utf8');
  for (const k of ['collect', 'decrease', 'increase', 'burn']) assert.match(item, new RegExp(`disabled=\\{!can\\.${k}\\}`), `${k} button gated by lpActions only`);
  const code = item.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /guard|oracle/i, 'the position card never reads guard/oracle state');
});

test('the exit message keeps its meaning in both languages', () => {
  assert.match(STRINGS['lp.exitNote'].vi, /không bị TradeGuard hay oracle chặn/);
  assert.match(STRINGS['lp.exitNote'].en, /not blocked by TradeGuard or the oracle/);
  for (const l of ['vi', 'en'] as const) assert.match(STRINGS['lp.exitNote'][l], /beforeSwap/);
});

// ------------------------------------------------------------------ risk signals + activity

test('risk intro keeps "not proof of an attack" and "no aggregate score" in both languages', () => {
  assert.match(STRINGS['risk.intro'].vi, /không phải bằng chứng tấn công/);
  assert.match(STRINGS['risk.intro'].vi, /không có điểm tổng hợp/);
  assert.match(STRINGS['risk.intro'].en, /not proof of an attack/);
  assert.match(STRINGS['risk.intro'].en, /no aggregate score/);
  assert.match(STRINGS['risk.empty.help'].vi, /không có nghĩa là không có rủi ro/);
});

test('every SDK risk code, severity, confidence, plan kind and tx state has text in both languages', () => {
  for (const code of Object.keys(CODES) as RiskFlagCode[]) for (const kind of ['name', 'easy', 'todo'] as const) assert.ok(has(riskKey(kind, code)), `missing ${riskKey(kind, code)}`);
  for (const s of ['HIGH', 'WARNING', 'INFO'] as const) assert.ok(has(severityKey(s)));
  for (const c of ['exact', 'derived', 'partial'] as const) assert.ok(has(confidenceKey(c)));
  for (const k of Object.keys(KINDS) as PlanKind[]) assert.ok(has(activityKindKey(k)), `missing ${activityKindKey(k)}`);
  for (const s of Object.keys(STATES)) assert.ok(has(activityStateKey(s)), `missing state text ${s}`);
});

test('Easy risk wording gives no score or rating and keeps the SDK caveats', () => {
  for (const [k, v] of Object.entries(STRINGS)) {
    if (!k.startsWith('risk.')) continue;
    assert.doesNotMatch(v.vi, /\d+\s*\/\s*10|\bđiểm \d|xếp hạng/i, `${k}: looks like a score`);
    assert.doesNotMatch(v.en, /\d+\s*\/\s*10|\bscore of\b|\brating\b/i, `${k}: looks like a score`);
  }
  assert.match(STRINGS['risk.easy.SUBSCRIBER_PRESENT'].vi, /chặn/); // a reverting subscriber CAN block exits
  assert.match(STRINGS['risk.easy.TOKEN_APPROVAL_ACTIVE'].vi, /BẤT KỲ người nhận/);
  assert.match(STRINGS['risk.easy.OUT_OF_RANGE'].vi, /không phải khoản lỗ/);
});

test('signals are sorted asset-impacting first, otherwise by severity, without dropping any', () => {
  const f = (code: RiskFlagCode, severity: RiskFlag['severity']): RiskFlag => ({ code, severity, condition: '', source: 's', blockNumber: 1n, confidence: 'exact', action: '' });
  const out = sortSignals({ positions: [f('FEE_ESTIMATE_ONLY', 'INFO'), f('OUT_OF_RANGE', 'INFO'), f('BROAD_OPERATOR_APPROVAL', 'HIGH')], 'swap quote': [f('QUOTE_STALE', 'WARNING')] });
  assert.deepEqual(
    out.map((x) => x.f.code),
    ['BROAD_OPERATOR_APPROVAL', 'QUOTE_STALE', 'OUT_OF_RANGE', 'FEE_ESTIMATE_ONLY'],
  );
  assert.equal(out.find((x) => x.f.code === 'QUOTE_STALE')?.source, 'swap quote');
});

test('glossary covers the new Liquidity and Risk & Activity terms', () => {
  for (const k of ['lp-nft', 'tick-range', 'liquidity', 'collect', 'decrease', 'burn', 'position-manager', 'risk-signal', 'block', 'tx-hash', 'confidence', 'receipt']) assert.ok(isGlossaryKey(k), `missing ${k}`);
});

// ------------------------------------------------------------------ FE-AC-16 for the mint plan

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
const pool = cfg.pools[0];
if (pool === undefined) throw new Error('fixture has no pool');

/** Chain reads planMint makes: chain id, latest block, StateView slot0/liquidity, Permit2 state. */
const fakeClient = {
  getChainId: async () => 31337,
  getBlock: async () => ({ number: 10n, timestamp: 1_000n }),
  readContract: async (p: { functionName: string; args?: readonly unknown[] }) => {
    if (p.functionName === 'getSlot0') return [2n ** 96n, 0, 0, 3000];
    if (p.functionName === 'getLiquidity') return 10n ** 20n;
    if (p.functionName === 'balanceOf') return 10n ** 24n;
    if (p.functionName === 'allowance' && p.args?.length === 2) return 0n;
    if (p.functionName === 'allowance' && p.args?.length === 3) return [0n, 0, 0];
    throw new Error(`unexpected read ${p.functionName}`);
  },
} as unknown as IndexClient;

function withPrefs<T>(p: Prefs, f: () => Promise<T>): Promise<T> {
  const data = new Map<string, string>();
  const store: KeyValueStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  const g = globalThis as Record<string, unknown>;
  const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
  Object.defineProperty(g, 'localStorage', { configurable: true, value: store });
  savePrefs(browserStore(), p);
  assert.deepEqual(loadPrefs(browserStore()), p);
  return f().finally(() => {
    if (had === undefined) delete g['localStorage'];
    else Object.defineProperty(g, 'localStorage', had);
  });
}

const canon = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? `${x}n` : x));

test('same mint input, both display modes and languages -> identical LP transactions (FE-AC-16)', async () => {
  const runs = [];
  for (const p of [
    { mode: 'easy', lang: 'vi' },
    { mode: 'expert', lang: 'vi' },
    { mode: 'easy', lang: 'en' },
    { mode: 'expert', lang: 'en' },
  ] as const) {
    runs.push(await withPrefs(p, () => planMint(fakeClient, cfg, user, { pool, preset: 'MEDIUM', budget0: 10n ** 18n, budget1: 10n ** 18n, slippageBps: 50n })));
  }
  const [first, ...rest] = runs;
  assert.ok(first !== undefined);
  assert.equal(first.main.to, cfg.deployment.positionManager);
  assert.equal(first.approvals.length, 4, 'two tokens × (ERC-20 -> Permit2, Permit2 -> PositionManager)');
  assert.equal(first.preview.deadline, 1_300n, 'deadline = block timestamp + 300 s');
  for (const r of rest) {
    assert.equal(canon(r), canon(first));
    assert.equal(keccak256(r.main.data), keccak256(first.main.data));
  }
});

test('F2: signals name their position; identical cards (same source, code, block, text) merge, different positions do not', () => {
  const f = (code: RiskFlagCode, block = 7n): RiskFlag => ({ code, severity: 'INFO', condition: 'c', source: 's', blockNumber: block, confidence: 'exact', action: 'a' });
  assert.equal(positionSource(12n), 'positions #12');
  assert.deepEqual(signalScope('positions #12'), { kind: 'position', tokenId: '12' });
  assert.deepEqual(signalScope('swap quote'), { kind: 'quote' });
  assert.deepEqual(signalScope('positions'), { kind: 'other', source: 'positions' });
  const out = sortSignals({
    [positionSource(1n)]: [f('OUT_OF_RANGE'), f('OUT_OF_RANGE'), f('OUT_OF_RANGE', 8n)], // exact duplicate merged; other block kept
    [positionSource(2n)]: [f('OUT_OF_RANGE')], // same code and block but another position: kept
  });
  assert.deepEqual(
    out.map((x) => `${x.source}/${x.f.blockNumber}`).sort(),
    ['positions #1/7', 'positions #1/8', 'positions #2/7'],
  );
});

