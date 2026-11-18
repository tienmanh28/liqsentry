import type { RiskFlag } from '../../../../packages/sdk/src/index.ts';

/**
 * Ordering of the session's risk signals for the Risk & Activity page. Facts only: there is
 * deliberately no aggregate score, and ordering is not a rating.
 * Asset-impacting capabilities first, then data limits, then the rest by severity.
 */
const PRIORITY: readonly RiskFlag['code'][] = [
  'BROAD_OPERATOR_APPROVAL',
  'TOKEN_APPROVAL_ACTIVE',
  'RECIPIENT_REQUIRES_CONFIRMATION',
  'POSITION_CONTEXT_STALE',
  'QUOTE_STALE',
  'INCOMPLETE_INDEXING',
  'OUT_OF_RANGE',
];

const rank = (f: RiskFlag) => {
  const i = PRIORITY.indexOf(f.code);
  return i === -1 ? PRIORITY.length + (f.severity === 'HIGH' ? 0 : f.severity === 'WARNING' ? 1 : 2) : i;
};

export type SessionSignal = { readonly source: string; readonly f: RiskFlag };

/** Flattens the per-source flags reported by the pages and sorts them (stable). */
export function sortSignals(sessionFlags: Readonly<Record<string, readonly RiskFlag[]>>): SessionSignal[] {
  return Object.entries(sessionFlags)
    .flatMap(([source, fs]) => fs.map((f) => ({ source, f })))
    .sort((a, b) => rank(a.f) - rank(b.f));
}
