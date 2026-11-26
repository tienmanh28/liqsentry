import type { TransactionPlan } from '../../../../packages/sdk/src/index.ts';
import type { Lang } from '../i18n/prefs.ts';
import { translate, type StringKey } from '../i18n/strings.ts';

/**
 * R-10: the risk of one user operation (its approvals + main plan), as the SDK rated each plan. Pure: no display mode,
 * no language in the decision. A HIGH operation is sent only with a confirmation (`riskAck`) equal to the `key` of the
 * risk the user saw; any other risk (other level or warnings) needs a new confirmation.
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
  return { level, warnings, key: [level, ...warnings].join('\n') };
}

/** True when the operation may go to the wallet: not HIGH, or HIGH and confirmed for exactly this risk. */
export function riskGate(steps: RiskSteps, riskAck: string | undefined): { readonly ok: boolean; readonly risk: PlanRisk } {
  const risk = planRiskOf(steps);
  return { ok: risk.level !== 'HIGH' || riskAck === risk.key, risk };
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
