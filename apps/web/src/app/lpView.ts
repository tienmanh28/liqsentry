/**
 * Display-only helpers for the Liquidity page (Master Spec §3.M, FR-009..011). Pure functions:
 * nothing here reads the chain, builds a transaction or depends on the display mode/language.
 */

export type RangeSide = 'below' | 'inside' | 'above';

/** Uniswap v4 semantics: a position is active while tickLower <= tick < tickUpper. */
export function rangeSide(tick: number, tickLower: number, tickUpper: number): RangeSide {
  if (tick < tickLower) return 'below';
  if (tick >= tickUpper) return 'above';
  return 'inside';
}

export type RangeBarModel = {
  readonly side: RangeSide;
  /** Percent positions (0..100) inside the drawn window. */
  readonly lowerPct: number;
  readonly upperPct: number;
  readonly currentPct: number;
};

/**
 * Geometry for the range bar: a window that always contains the range and the current tick, with a
 * margin of a quarter of the range width on each side (so the marker never sits on the edge).
 */
export function rangeBarModel(tick: number, tickLower: number, tickUpper: number): RangeBarModel {
  const span = Math.max(1, tickUpper - tickLower);
  const lo = Math.min(tickLower, tick) - span / 4;
  const hi = Math.max(tickUpper, tick) + span / 4;
  const pct = (x: number) => Math.round(((x - lo) / (hi - lo)) * 10_000) / 100;
  return { side: rangeSide(tick, tickLower, tickUpper), lowerPct: pct(tickLower), upperPct: pct(tickUpper), currentPct: pct(tick) };
}

/**
 * Approximate human price of currency0 in currency1 at a tick: 1.0001^tick * 10^(dec0 - dec1).
 * Floating point, for labels only (marked "≈" in the UI); never used for limits or calldata.
 */
export function tickToPrice(tick: number, decimals0: number, decimals1: number): number {
  return Math.pow(1.0001, tick) * Math.pow(10, decimals0 - decimals1);
}

/** Short label for an approximate price (6 significant digits, exponent outside [1e-6, 1e9)). */
export function fmtApprox(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1e9 || n < 1e-6) return n.toExponential(3);
  return String(Number(n.toPrecision(6)));
}

export type LpActionInput = { readonly ready: boolean; readonly busy: boolean; readonly liquidity: bigint };
export type LpActions = { readonly collect: boolean; readonly decrease: boolean; readonly increase: boolean; readonly burn: boolean };

/**
 * Which LP buttons are enabled. Deliberately takes NO oracle / TradeGuard input: the hook only
 * checks swaps (beforeSwap), so exit (decrease/burn) and collect must never be locked by an oracle
 * or guard state (FR-010, FR-011, FR-012 "LP exit unaffected").
 */
export function lpActions({ ready, busy, liquidity }: LpActionInput): LpActions {
  const can = ready && !busy;
  return { collect: can && liquidity > 0n, decrease: can && liquidity > 0n, increase: can, burn: can };
}
