import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRiskOf, riskAckFor, riskAtClick, riskConfirmIn, type RiskConfirm, type RiskScope, type RiskSteps } from '../src/lib/planRisk.ts';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';

/**
 * FB-4 / R2-01: the shared confirmation state used by Swap, Mint and the LP rows. Pure, so every reset is tested here:
 * a new preview, a new quote (inputs), another account or a refresh drops the confirmation AND the plan awaiting it.
 * At click, a HIGH plan is sent only when the user confirmed that very plan; the click-time plan (new deadline = new
 * calldata) is held as `pending` and shown, and the next click sends exactly the pending plan once it is confirmed.
 */
const user = '0x00000000000000000000000000000000000a11ce' as const;
const bob = '0x0000000000000000000000000000000000000b0b' as const;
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
const op = (data: Hex, over: Partial<TransactionPlan> = {}): RiskSteps => ({ approvals: [], main: plan({ data, ...over }) });
type Hex = `0x${string}`;

const previewA = op('0xaaaa');
const scope = (over: Partial<RiskScope> = {}): RiskScope => ({ preview: previewA, account: user, refreshKey: 0, inputs: ['1.0', 50], ...over });
/** The user ticked the box for the preview shown in `s`. */
const tickedPreview = (s: RiskScope): RiskConfirm => riskAckFor(riskConfirmIn(undefined, s), planRiskOf(s.preview as RiskSteps).key);

test('R2-01 the same scope keeps the confirmation (a re-render does not drop it)', () => {
  const s = scope();
  const c = tickedPreview(s);
  assert.equal(riskConfirmIn(c, scope()).ack, c.ack);
  assert.equal(riskConfirmIn(c, { ...s, inputs: [...s.inputs] }).ack, c.ack, 'equal inputs in a new array');
});

test('R2-01 another account drops the confirmation and the pending plan', () => {
  const s = scope();
  const c = riskAtClick(tickedPreview(s), op('0xbbbb')).next;
  const p = riskAckFor(c, c.pending?.risk.key);
  assert.ok(p.ack !== undefined && p.pending !== undefined);
  for (const account of [bob, undefined]) {
    const r = riskConfirmIn(p, scope({ account }));
    assert.equal(r.ack, undefined, `account ${account}`);
    assert.equal(r.pending, undefined, `account ${account}`);
  }
});

test('R2-01 a refreshed preview (new plans object, even with equal content) drops the confirmation', () => {
  const c = tickedPreview(scope());
  assert.equal(riskConfirmIn(c, scope({ preview: op('0xaaaa') })).ack, undefined, 'same content, new preview');
  assert.equal(riskConfirmIn(c, scope({ preview: undefined })).ack, undefined, 'preview closed / rebuilding');
  assert.equal(riskConfirmIn(c, scope({ refreshKey: 1 })).ack, undefined, 'app refresh after a transaction');
});

test('R2-01 a new quote / requote / input drops the confirmation', () => {
  const c = tickedPreview(scope());
  assert.equal(riskConfirmIn(c, scope({ inputs: ['1.0', 51] })).ack, undefined, 'new quote');
  assert.equal(riskConfirmIn(c, scope({ inputs: ['1.5', 50] })).ack, undefined, 'new amount');
  assert.equal(riskConfirmIn(c, scope({ inputs: ['1.0'] })).ack, undefined, 'other input list');
});

test('R2-01 click: the preview confirmation does not send a click-time plan with other calldata; that plan is held and shown', () => {
  const s = scope();
  const rebuilt = op('0xbbbb'); // same warnings, other deadline / amounts
  const r = riskAtClick(tickedPreview(s), rebuilt);
  assert.equal(r.send, undefined, 'nothing sent');
  assert.equal(r.next.ack, undefined, 'the box is unticked');
  assert.equal(r.next.pending?.steps, rebuilt, 'the click-time plan is the one shown for confirmation');
  assert.equal(r.next.pending?.risk.key, planRiskOf(rebuilt).key);
  assert.equal(riskConfirmIn(r.next, s).pending?.steps, rebuilt, 'kept in the same scope');
});

test('R2-01 click: a confirmed pending plan is sent as is (exact calldata), with its own confirmation, then cleared', () => {
  const s = scope();
  const first = riskAtClick(tickedPreview(s), op('0xbbbb')).next;
  const confirmed = riskAckFor(first, first.pending?.risk.key);
  const again = riskAtClick(confirmed, op('0xcccc')); // a new deadline at the second click
  assert.ok(again.send !== undefined, 'sent');
  assert.equal(again.send.main.data, '0xbbbb', 'the confirmed plan, not the newer rebuild');
  assert.equal(again.send.riskAck, planRiskOf(op('0xbbbb')).key);
  assert.equal(again.next.ack, undefined);
  assert.equal(again.next.pending, undefined);
});

test('R2-01 click: a pending plan whose risk changed at the next click is not sent; the new plan needs its own confirmation', () => {
  const s = scope();
  const first = riskAtClick(tickedPreview(s), op('0xbbbb')).next;
  const confirmed = riskAckFor(first, first.pending?.risk.key);
  const other = op('0xcccc', { warnings: ['minAmountOut is 0: no price protection', 'quoted amount is 0'] });
  const r = riskAtClick(confirmed, other);
  assert.equal(r.send, undefined);
  assert.equal(r.next.pending?.steps, other);
  assert.equal(r.next.ack, undefined);
});

test('R2-01 click: a rebuilt plan equal to the confirmed one, and LOW / MEDIUM plans, go through', () => {
  const s = scope();
  const same = riskAtClick(tickedPreview(s), op('0xaaaa'));
  assert.equal(same.send?.main.data, '0xaaaa');
  assert.equal(same.send?.riskAck, planRiskOf(previewA).key);
  for (const risk of ['LOW', 'MEDIUM'] as const) {
    const r = riskAtClick(riskConfirmIn(undefined, s), op('0xdddd', { risk }));
    assert.equal(r.send?.main.data, '0xdddd', risk);
  }
  const none = riskAtClick(riskConfirmIn(undefined, s), op('0xaaaa'));
  assert.equal(none.send, undefined, 'HIGH without any confirmation is held');
});
