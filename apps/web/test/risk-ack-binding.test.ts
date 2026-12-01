import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Hex } from 'viem';
import { executeOperation, type ExecutorDeps } from '../src/app/executor.ts';
import { planRiskOf, riskGate, type RiskSteps } from '../src/lib/planRisk.ts';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';

/**
 * FB-4 / R2-01: the confirmation of a HIGH risk (`riskAck`) is bound to the plan the user confirmed: level, warnings and,
 * per step, chainId, account (from), to, data and value, in a structured encoding. Before the fix the key was
 * `[level, ...warnings].join('\n')`: the same warnings with other calldata kept the old confirmation (POC-3), and a
 * newline inside a warning collided with two warnings (POC-4). The executor refuses such a confirmation.
 */
const user = '0x00000000000000000000000000000000000a11ce' as const;
const bob = '0x0000000000000000000000000000000000000b0b' as const;
const HASH = `0x${'ab'.repeat(32)}` as Hex;
const plan = (over: Partial<TransactionPlan> = {}): TransactionPlan => ({
  kind: 'swapExactInputSingle',
  chainId: 31337,
  from: user,
  to: '0x00000000000000000000000000000000000000a4',
  data: '0xaaaa',
  value: 0n,
  summary: 's',
  risk: 'HIGH',
  warnings: ['minAmountOut is 0: no price protection'],
  ...over,
});
const op = (main: TransactionPlan, approvals: TransactionPlan[] = []): RiskSteps => ({ approvals, main });

test('R2-01 POC-4: a newline inside a warning no longer collides with two warnings', () => {
  const one = op(plan({ warnings: ['unlimited ERC-20 approval: a\nb'] }));
  const two = op(plan({ warnings: ['unlimited ERC-20 approval: a', 'b'] }));
  assert.notEqual(planRiskOf(one).key, planRiskOf(two).key);
  assert.equal(riskGate(two, planRiskOf(one).key).ok, false);
  assert.equal(riskGate(one, planRiskOf(two).key).ok, false);
});

test('R2-01 POC-3: a confirmation is bound to calldata, value, chain, account, level and warnings of every step', () => {
  const a = op(plan(), [plan({ kind: 'erc20Approve', risk: 'LOW', warnings: [], data: '0x0a0a', to: '0x00000000000000000000000000000000000000c0' })]);
  const ack = planRiskOf(a).key;
  assert.equal(riskGate(a, ack).ok, true, 'the confirmed plan itself passes');
  const variants: Record<string, RiskSteps> = {
    'other data': op(plan({ data: '0xbbbbbbbb' }), [...a.approvals]),
    'other to': op(plan({ to: '0x00000000000000000000000000000000000000a5' }), [...a.approvals]),
    'other value': op(plan({ value: 1n }), [...a.approvals]),
    'other chainId': op(plan({ chainId: 1 }), [...a.approvals]),
    'other account': op(plan({ from: bob }), [...a.approvals]),
    'other approval data': op(plan(), [{ ...(a.approvals[0] as TransactionPlan), data: '0x0b0b' }]),
    'approval dropped': op(plan()),
    'other warnings': op(plan({ warnings: ['minimums are 0: no slippage protection'] }), [...a.approvals]),
  };
  for (const [name, b] of Object.entries(variants)) {
    assert.equal(planRiskOf(b).level, 'HIGH', name);
    assert.equal(riskGate(b, ack).ok, false, `${name}: the old confirmation is refused`);
  }
});

test('R2-01: the key is a structured (JSON) encoding with a version tag, not a joined string', () => {
  const k = planRiskOf(op(plan({ value: 5n }))).key;
  const parsed = JSON.parse(k) as unknown[];
  assert.ok(Array.isArray(parsed));
  assert.equal(parsed[0], 'liqsentry-risk-ack/v1');
  assert.ok(k.includes('"5"'), 'value is encoded as a decimal string');
});

function harness() {
  const seen = { call: 0, send: 0 };
  const client = {
    getChainId: async () => 31337,
    getCode: async () => '0x60',
    getBlock: async () => ({ number: 5n, timestamp: 1n }),
    call: async () => {
      seen.call++;
      return { data: '0x' };
    },
    estimateGas: async () => 1n,
    waitForTransactionReceipt: async () => ({ status: 'success', blockNumber: 6n, gasUsed: 100n }),
  };
  const d: ExecutorDeps = {
    client: client as never,
    send: async () => {
      seen.send++;
      return HASH;
    },
    walletChainId: async () => 31337,
    walletAccount: () => user,
    expectedChainId: 31337,
    receiptTimeoutMs: 1_000,
    checkDeployment: async () => ({ ok: true, head: 5n }),
  };
  return { d, seen };
}

test('R2-01 executor: the confirmation of plan A is refused for plan B with other calldata (nothing simulated, nothing sent)', async () => {
  const a = op(plan({ data: '0xaaaa' }));
  const b = op(plan({ data: '0xbbbbbbbb' }));
  const { d, seen } = harness();
  const final = await executeOperation(d, 'op', { ...b, riskAck: planRiskOf(a).key }, () => {}, () => {});
  assert.deepEqual([final.state, final.failure?.code], ['FAILED', 'RISK_NOT_CONFIRMED']);
  assert.deepEqual(seen, { call: 0, send: 0 });
  const ok = harness();
  assert.equal((await executeOperation(ok.d, 'op', { ...b, riskAck: planRiskOf(b).key }, () => {}, () => {})).state, 'CONFIRMED');
  assert.equal(ok.seen.send, 1);
});

/**
 * One shared helper for every page that sends a plan: Swap, Mint and the four LP row actions. Its scope carries the preview
 * shown, the account and the refresh key, so a new preview / quote / account drops the confirmation on every page.
 */
const SRC = join(import.meta.dirname, '..', 'src');
const code = (rel: string) =>
  readFileSync(join(SRC, rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
const PAGES = {
  'features/swap/SwapView.tsx': { calls: 1, inputs: /\bquote\b/ },
  'features/liquidity/MintForm.tsx': { calls: 1, inputs: /\brequoteNonce\b/ },
  'features/liquidity/PositionItem.tsx': { calls: 4, inputs: /\bnonce\b/ },
} as const;

test('R2-01 wiring: Swap, Mint and the LP rows use the one shared helper, scoped by preview, account and refresh', () => {
  for (const [rel, want] of Object.entries(PAGES)) {
    const src = code(rel);
    const calls = [...src.matchAll(/useRiskConfirm\(/g)].length;
    assert.equal(calls, want.calls, `${rel}: useRiskConfirm called ${want.calls}x`);
    assert.doesNotMatch(src, /\briskGate\b|\buseRiskAck\b|\bplanRiskOf\b/, `${rel}: no page-local risk gate or key`);
    const scope = src.match(/riskScope\s*=\s*[^;]*\(?\{([\s\S]*?)\}\)?;/)?.[1] ?? '';
    assert.match(scope, /\bpreview\s*:/, `${rel}: scope has the preview`);
    assert.match(scope, /\baccount\b/, `${rel}: scope has the account`);
    assert.match(scope, /\brefreshKey\s*:\s*s\.refreshKey\b/, `${rel}: scope has the refresh key`);
    assert.match(scope, want.inputs, `${rel}: scope has the quote / requote input`);
  }
  const preview = code('features/liquidity/ActionPreview.tsx');
  assert.doesNotMatch(preview, /\bplanRiskOf\b/, 'the LP preview hands its plans up, the helper rates them');
});
