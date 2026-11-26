import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Hex } from 'viem';
import { executeOperation, type ExecutorDeps } from '../src/app/executor.ts';
import { explainPlanWarning, planRiskOf, riskGate, PLAN_WARNING_KEYS } from '../src/lib/planRisk.ts';
import { STRINGS } from '../src/i18n/strings.ts';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';

/**
 * R-10: the SDK gives every plan a risk (LOW / MEDIUM / HIGH) and warnings. The web shows them before sending, and a
 * HIGH plan is not sent until the user ticked a confirmation for THAT risk (the Master Spec defines no HIGH handling,
 * so this is the FB-3 fallback, recorded for the Owner). The executor refuses a HIGH plan without that confirmation.
 */
const user = '0x00000000000000000000000000000000000a11ce' as const;
const HASH = `0x${'ab'.repeat(32)}` as Hex;
const plan = (risk: TransactionPlan['risk'], warnings: string[] = [], kind: TransactionPlan['kind'] = 'swapExactInputSingle'): TransactionPlan => ({
  kind,
  chainId: 31337,
  from: user,
  to: '0x00000000000000000000000000000000000000a4',
  data: '0x1234',
  value: 0n,
  summary: kind,
  risk,
  warnings,
});

test('R-10: the operation risk is the highest of its plans; warnings are merged in order without duplicates', () => {
  const r = planRiskOf({ approvals: [plan('LOW', ['a'], 'erc20Approve'), plan('MEDIUM', ['b', 'a'], 'permit2Approve')], main: plan('LOW', ['c']) });
  assert.equal(r.level, 'MEDIUM');
  assert.deepEqual(r.warnings, ['a', 'b', 'c']);
  assert.equal(planRiskOf({ approvals: [], main: plan('LOW') }).level, 'LOW');
  assert.equal(planRiskOf({ approvals: [plan('HIGH', [], 'erc20Approve')], main: plan('LOW') }).level, 'HIGH');
});

test('R-10: a plan without a known risk level counts as HIGH (fail closed)', () => {
  const odd = { ...plan('LOW'), risk: 'UNKNOWN' } as unknown as TransactionPlan;
  assert.equal(planRiskOf({ approvals: [], main: odd }).level, 'HIGH');
  const { risk: _r, warnings: _w, ...rest } = plan('LOW');
  const noRisk = rest as unknown as TransactionPlan;
  assert.deepEqual(planRiskOf({ approvals: [], main: noRisk }).warnings, []);
  assert.equal(planRiskOf({ approvals: [], main: noRisk }).level, 'HIGH');
});

test('R-10: a HIGH plan passes the gate only with the confirmation of the same risk; LOW / MEDIUM never need one', () => {
  const high = { approvals: [], main: plan('HIGH', ['minAmountOut is 0: no price protection']) };
  const r = planRiskOf(high);
  assert.equal(riskGate(high, undefined).ok, false);
  assert.equal(riskGate(high, r.key).ok, true);
  // A confirmation given for another risk (other warnings) does not carry over.
  const other = { approvals: [], main: plan('HIGH', ['value goes to 0x0000000000000000000000000000000000000b0b, not to 0x00000000000000000000000000000000000a11ce']) };
  assert.equal(riskGate(other, r.key).ok, false);
  assert.equal(riskGate({ approvals: [], main: plan('MEDIUM', ['x']) }, undefined).ok, true);
  assert.equal(riskGate({ approvals: [], main: plan('LOW') }, undefined).ok, true);
});

test('R-10: every warning text the SDK emits has a VI and an EN explanation; unknown text is shown as written', () => {
  const sdk = [
    'minAmountOut is 0: no price protection',
    'minimums are 0: no slippage protection',
    'accrued fees of this position are paid to you (the caller), not to the owner',
    'LP NFT #7 is destroyed; this cannot be undone',
    'recipient is a contract: manageability/recoverability cannot be proven by preflight',
    'value goes to 0x0000000000000000000000000000000000000b0b, not to 0x00000000000000000000000000000000000a11ce',
    'unlimited ERC-20 approval: reason text',
    'unlimited Permit2 allowance: reason text',
    'acting as operator of #7 owned by 0x0000000000000000000000000000000000000b0b',
    'position has subscriber 0x0000000000000000000000000000000000000b0b: a reverting subscriber blocks this action until the owner unsubscribes',
    'slippage 0: any price movement before mining makes the swap revert',
    'quoted amount is 0',
  ];
  for (const w of sdk) {
    const vi = explainPlanWarning('vi', w);
    const en = explainPlanWarning('en', w);
    assert.notEqual(vi, w, `VI explains "${w}"`);
    assert.notEqual(en, w, `EN explains "${w}"`);
    assert.notEqual(vi, en, `VI differs from EN for "${w}"`);
    assert.doesNotMatch(vi + en, /\{\w+\}/, `no unfilled placeholder for "${w}"`);
  }
  assert.match(explainPlanWarning('en', 'LP NFT #7 is destroyed; this cannot be undone'), /#7/);
  assert.equal(explainPlanWarning('en', 'something new from the SDK'), 'something new from the SDK');
});

test('R-10: the plan-risk strings exist in VI and EN and make no MEV claim', () => {
  const keys = Object.keys(STRINGS).filter((k) => k.startsWith('plan.risk.') || k.startsWith('plan.warn.'));
  assert.ok(keys.length >= PLAN_WARNING_KEYS.length + 5, 'banner and warning strings are defined');
  for (const k of keys) {
    const e = STRINGS[k as keyof typeof STRINGS] as { vi: string; en: string };
    assert.ok(e.vi.length > 0 && e.en.length > 0, k);
    assert.doesNotMatch(e.vi + e.en, /MEV|front-?run|sandwich/i, `${k} makes no MEV claim`);
  }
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

test('R-10 executor backstop: a HIGH plan without the confirmation of its risk is refused before any simulation or wallet request', async () => {
  for (const steps of [
    { approvals: [], main: plan('HIGH', ['minAmountOut is 0: no price protection']) },
    { approvals: [plan('HIGH', ['unlimited ERC-20 approval: r'], 'erc20Approve')], main: plan('LOW') },
  ]) {
    for (const ack of [undefined, 'LOW\n']) {
      const { d, seen } = harness();
      const final = await executeOperation(d, 'op', { ...steps, ...(ack === undefined ? {} : { riskAck: ack }) }, () => {}, () => {});
      assert.deepEqual([final.state, final.failure?.kind, final.failure?.code], ['FAILED', 'VALIDATION', 'RISK_NOT_CONFIRMED']);
      assert.deepEqual(seen, { call: 0, send: 0 }, 'nothing simulated, nothing sent');
    }
  }
});

test('R-10 executor: a HIGH plan with the confirmation of its own risk, and LOW / MEDIUM plans without one, are sent', async () => {
  const high = { approvals: [], main: plan('HIGH', ['minAmountOut is 0: no price protection']) };
  for (const steps of [{ ...high, riskAck: planRiskOf(high).key }, { approvals: [], main: plan('MEDIUM', ['x']) }, { approvals: [], main: plan('LOW') }]) {
    const { d, seen } = harness();
    const final = await executeOperation(d, 'op', steps, () => {}, () => {});
    assert.equal(final.state, 'CONFIRMED');
    assert.equal(seen.send, 1);
  }
});
