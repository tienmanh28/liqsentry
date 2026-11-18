import type { PlanKind, RiskFlag } from '../../../../../packages/sdk/src/index.ts';
import type { StringKey } from '../../i18n/strings.ts';

/**
 * String keys for SDK codes. Every (kind, code) pair is checked to exist in STRINGS by a unit test,
 * so a new SDK code without a translation fails the test instead of showing a raw key.
 */
export const riskKey = (kind: 'name' | 'easy' | 'todo', code: RiskFlag['code']) => `risk.${kind}.${code}` as StringKey;
export const severityKey = (s: RiskFlag['severity']) => `risk.severity.${s}` as StringKey;
export const confidenceKey = (c: RiskFlag['confidence']) => `risk.conf.${c}` as StringKey;
export const activityKindKey = (k: PlanKind) => `act.kind.${k}` as StringKey;

/** Final states have plain-language text; any other state falls back to the transaction status text. */
export const activityStateKey = (state: string) =>
  (['CONFIRMED', 'FAILED', 'REJECTED', 'UNKNOWN'].includes(state) ? `act.state.${state}` : `tx.${state}`) as StringKey;
