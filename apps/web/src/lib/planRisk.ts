import type { TransactionPlan } from '../../../../packages/sdk/src/index.ts';
import type { Lang } from '../i18n/prefs.ts';
import { translate, type StringKey } from '../i18n/strings.ts';

/**
 * R-10: the risk of one user operation (its approvals + main plan), as the SDK rated each plan. Pure: no display mode,
 * no language in the decision. A HIGH operation is sent only with a confirmation (`riskAck`) equal to the `key` of the
 * plan the user saw. The key binds the level, the warnings and, per step, the chain, the account and the calldata
 * (R2-01): another plan (other amounts, deadline, recipient, account...) needs a new confirmation.
 */
export type PlanLevel = TransactionPlan['risk'];
export type PlanRisk = { readonly level: PlanLevel; readonly warnings: readonly string[]; readonly key: string };
export type RiskSteps = { readonly approvals: readonly TransactionPlan[]; readonly main: TransactionPlan };

const RANK: Readonly<Record<PlanLevel, number>> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

export function planRiskOf(steps: RiskSteps): PlanRisk {
  let level: PlanLevel = 'LOW';
  const warnings: string[] = [];
  for (const p of [...steps.approvals, steps.main]) {
    // Fail closed: a plan without a known risk level counts as HIGH.
    const r: PlanLevel = Object.hasOwn(RANK, p.risk) ? p.risk : 'HIGH';
    if (RANK[r] > RANK[level]) level = r;
    for (const w of Array.isArray(p.warnings) ? p.warnings : []) if (!warnings.includes(w)) warnings.push(w);
  }
  return { level, warnings, key: riskKeyOf(level, warnings, steps) };
}

/** Version tag of the confirmation key: a key of another encoding never matches. */
export const RISK_ACK_VERSION = 'liqsentry-risk-ack/v1';

/**
 * R2-01: a structured encoding (JSON of nested arrays), so no warning text can collide with another split (a newline
 * inside a warning was the same as two warnings when the key was a joined string). Every step counts, in order.
 */
function riskKeyOf(level: PlanLevel, warnings: readonly string[], steps: RiskSteps): string {
  const step = (p: TransactionPlan) => [p.chainId, p.from, p.to, p.data, typeof p.value === 'bigint' ? p.value.toString() : String(p.value)];
  return JSON.stringify([RISK_ACK_VERSION, level, warnings, [...steps.approvals, steps.main].map(step)]);
}

/** True when the operation may go to the wallet: not HIGH, or HIGH and confirmed for exactly this risk. */
export function riskGate(steps: RiskSteps, riskAck: string | undefined): { readonly ok: boolean; readonly risk: PlanRisk } {
  const risk = planRiskOf(steps);
  return { ok: risk.level !== 'HIGH' || riskAck === risk.key, risk };
}

/**
 * R2-01: what a page shows and confirms before sending, shared by Swap, Mint and the LP rows. `scope` is the signature of
 * what the user sees (the preview object, the account, the refresh key and the page inputs incl. the quote): in any other
 * scope the confirmation and the plan awaiting it are dropped. `pending` is a plan rebuilt at click time that was not
 * confirmed: it is shown, and once its own risk is confirmed the next click sends exactly that plan.
 */
export type RiskScope = { readonly preview: RiskSteps | undefined; readonly account: string | undefined; readonly refreshKey: unknown; readonly inputs: readonly unknown[] };
export type RiskConfirm = {
  readonly scope: readonly unknown[];
  readonly ack?: string;
  readonly pending?: { readonly steps: RiskSteps; readonly risk: PlanRisk };
};
export type RiskSend = { readonly approvals: readonly TransactionPlan[]; readonly main: TransactionPlan; readonly riskAck: string | undefined };

const scopeSig = (s: RiskScope): readonly unknown[] => [s.preview, s.account?.toLowerCase(), s.refreshKey, s.inputs.length, ...s.inputs];
const sameSig = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/** The confirmation state that applies in `scope`: one given in another scope is dropped (with its pending plan). */
export function riskConfirmIn(c: RiskConfirm | undefined, scope: RiskScope): RiskConfirm {
  const sig = scopeSig(scope);
  return c !== undefined && sameSig(c.scope, sig) ? c : { scope: sig };
}

/** The user ticked (key) or unticked (undefined) the box. */
export function riskAckFor(c: RiskConfirm, key: string | undefined): RiskConfirm {
  return { scope: c.scope, ...(c.pending === undefined ? {} : { pending: c.pending }), ...(key === undefined ? {} : { ack: key }) };
}

const sameRisk = (a: PlanRisk, b: PlanRisk) => a.level === b.level && a.warnings.length === b.warnings.length && a.warnings.every((w, i) => w === b.warnings[i]);

/**
 * At click, with the plan rebuilt now: send it when it passes the gate (not HIGH, or HIGH confirmed for exactly this plan);
 * else send the pending plan when the user confirmed it and the rebuild shows the same risk (only the calldata moved, e.g.
 * a new deadline); else hold the rebuilt plan as pending, unconfirmed. Whatever is sent clears the state.
 */
export function riskAtClick(c: RiskConfirm, rebuilt: RiskSteps): { readonly send?: RiskSend; readonly next: RiskConfirm } {
  const cleared: RiskConfirm = { scope: c.scope };
  const gate = riskGate(rebuilt, c.ack);
  if (gate.ok) return { send: { approvals: rebuilt.approvals, main: rebuilt.main, riskAck: c.ack }, next: cleared };
  const p = c.pending;
  if (p !== undefined && c.ack !== undefined && c.ack === p.risk.key && riskGate(p.steps, c.ack).ok && sameRisk(p.risk, gate.risk)) {
    return { send: { approvals: p.steps.approvals, main: p.steps.main, riskAck: c.ack }, next: cleared };
  }
  return { next: { scope: c.scope, pending: { steps: rebuilt, risk: gate.risk } } };
}

const ADDR = '(0x[0-9a-fA-F]{40})';
/** Known SDK warning texts -> string key; capture groups fill the named vars in order. */
const KNOWN: readonly (readonly [RegExp, StringKey, readonly string[]])[] = [
  [/^minAmountOut is 0: no price protection$/, 'plan.warn.minOutZero', []],
  [/^minimums are 0: no slippage protection$/, 'plan.warn.minZero', []],
  [/^accrued fees of this position are paid to you \(the caller\), not to the owner$/, 'plan.warn.feesToCaller', []],
  [/^LP NFT #(\d+) is destroyed; this cannot be undone$/, 'plan.warn.burn', ['id']],
  [/^recipient is a contract: /, 'plan.warn.recipientContract', []],
  [new RegExp(`^value goes to ${ADDR}, not to ${ADDR}$`), 'plan.warn.foreignRecipient', ['to', 'def']],
  [/^unlimited ERC-20 approval: (.*)$/s, 'plan.warn.unlimitedErc20', ['reason']],
  [/^unlimited Permit2 allowance: (.*)$/s, 'plan.warn.unlimitedPermit2', ['reason']],
  [new RegExp(`^acting as (\\w+) of #(\\d+) owned by ${ADDR}$`), 'plan.warn.actingAs', ['role', 'id', 'owner']],
  [new RegExp(`^position has subscriber ${ADDR}: `), 'plan.warn.subscriber', ['who']],
  [/^slippage 0: /, 'plan.warn.slippageZero', []],
  [/^quoted amount is 0$/, 'plan.warn.quoteZero', []],
  // R2-03: planNftApprove / planNftOperator (setApprovalForAll)
  [new RegExp(`^${ADDR} can decrease/collect/burn NFT #(\\d+) and send the tokens to any address$`), 'plan.warn.nftApproveControl', ['who', 'id']],
  [/^the grant is cleared automatically when the NFT is transferred; revoke with approve\(0\) after use$/, 'plan.warn.nftApproveCleared', []],
  [new RegExp(`^${ADDR} will control every current AND future LP NFT you own, including NFTs that come back to you later$`), 'plan.warn.operatorAll', ['who']],
  [/^the grant survives transfers; revoke explicitly when done$/, 'plan.warn.operatorSurvives', []],
  [/^reason given: (.*)$/s, 'plan.warn.operatorReason', ['reason']],
];
export const PLAN_WARNING_KEYS: readonly StringKey[] = KNOWN.map(([, k]) => k);

/** The SDK's warning in the user's language; a text this table does not know is shown unchanged, never hidden. */
export function explainPlanWarning(lang: Lang, warning: string): string {
  for (const [re, key, names] of KNOWN) {
    const m = re.exec(warning);
    if (m === null) continue;
    const vars: Record<string, string> = {};
    names.forEach((n, i) => (vars[n] = m[i + 1] ?? ''));
    return translate(lang, key, vars);
  }
  return warning;
}
