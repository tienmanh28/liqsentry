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

/** Session source key for the signals of one LP position (the page reports one key per tokenId). */
export const positionSource = (tokenId: bigint): string => `positions #${tokenId}`;
export const QUOTE_SOURCE = 'swap quote';

/** What a signal is about, derived from the session source key; unknown keys are shown as written. */
export type SignalScope = { readonly kind: 'position'; readonly tokenId: string } | { readonly kind: 'quote' } | { readonly kind: 'other'; readonly source: string };
export function signalScope(source: string): SignalScope {
  const m = /^positions #(\d+)$/.exec(source);
  if (m !== null) return { kind: 'position', tokenId: m[1] as string };
  return source === QUOTE_SOURCE ? { kind: 'quote' } : { kind: 'other', source };
}

const identity = (s: SessionSignal) => [s.source, s.f.code, s.f.blockNumber, s.f.condition, s.f.action].join('\u0000');

/** Flattens the per-source flags reported by the pages, merges exact duplicates and sorts them (stable). */
export function sortSignals(sessionFlags: Readonly<Record<string, readonly RiskFlag[]>>): SessionSignal[] {
  const seen = new Set<string>();
  // Identical cards (same position/source, code, block, condition and action) are merged into one.
  return Object.entries(sessionFlags)
    .flatMap(([source, fs]) => fs.map((f) => ({ source, f })))
    .filter((x) => {
      const k = identity(x);
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => rank(a.f) - rank(b.f));
}
