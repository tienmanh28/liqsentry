/**
 * Custom tick-range helpers for the Mint form (P5 L1). Pure functions, no chain access, no
 * dependence on display mode or language. Price <-> tick uses floating point and only SELECTS a
 * range; the resulting integer ticks are validated again by the SDK (validateTickRange) when the
 * plan is built. Price convention: token1 per token0 (same as tickToPrice in app/lpView.ts).
 */
export const MIN_TICK = -887272;
export const MAX_TICK = 887272;
const LN_BASE = Math.log(1.0001);

export type TickBounds = { readonly min: number; readonly max: number };

/** Smallest / largest usable tick that is a multiple of `spacing`. */
export function alignedBounds(spacing: number): TickBounds {
  return { min: Math.ceil(MIN_TICK / spacing) * spacing + 0, max: Math.floor(MAX_TICK / spacing) * spacing + 0 };
}

/** Real-valued tick for a human price (token1 per token0), decimals from the token config. */
export function priceToTickExact(price: number, decimals0: number, decimals1: number): number {
  return Math.log(price) / LN_BASE - ((decimals0 - decimals1) * Math.LN10) / LN_BASE;
}

/** Snap float noise (a price typed exactly at a tick boundary) before floor/ceil. */
function snap(x: number): number {
  const r = Math.round(x);
  return Math.abs(x - r) < 1e-7 ? r : x;
}
/** `+ 0` normalises -0 to 0. */
export const floorToSpacing = (tick: number, spacing: number): number => Math.floor(snap(tick) / spacing) * spacing + 0;
export const ceilToSpacing = (tick: number, spacing: number): number => Math.ceil(snap(tick) / spacing) * spacing + 0;

/** Strict positive decimal ("1850", "0.5", "1850,5"); no exponent, no sign. */
export function parsePositivePrice(text: string): number | undefined {
  const s = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export type RangeErrorCode = 'EMPTY' | 'NOT_INTEGER' | 'PRICE_INVALID' | 'NOT_ALIGNED' | 'LOWER_GE_UPPER' | 'OUT_OF_BOUNDS';
export type RangeError = { readonly code: RangeErrorCode; readonly spacing: number; readonly min: number; readonly max: number };

export type CustomRangeInput = {
  readonly input: 'ticks' | 'price';
  readonly lower: string;
  readonly upper: string;
  readonly spacing: number;
  readonly decimals0: number;
  readonly decimals1: number;
  /**
   * Price input only: a side whose text was DERIVED from a known tick (a mode switch) carries that tick here.
   * The tick is used as-is and the text is never parsed back, so a shortened display string cannot move the
   * range (P7-D3B). The tick must come from an earlier `ok` result for the same spacing and decimals.
   */
  readonly pinnedLower?: number | undefined;
  readonly pinnedUpper?: number | undefined;
};
export type CustomRange =
  | {
      readonly ok: true;
      readonly tickLower: number;
      readonly tickUpper: number;
      /** What the user typed, as real-valued ticks (equal to the result for tick input). */
      readonly requestedLower: number;
      readonly requestedUpper: number;
      readonly rounded: boolean;
    }
  | { readonly ok: false; readonly error: RangeError };

export function resolveCustomRange(i: CustomRangeInput): CustomRange {
  const { min, max } = alignedBounds(i.spacing);
  const fail = (code: RangeErrorCode): CustomRange => ({ ok: false, error: { code, spacing: i.spacing, min, max } });
  if (i.lower.trim() === '' || i.upper.trim() === '') return fail('EMPTY');
  let reqL: number;
  let reqU: number;
  if (i.input === 'ticks') {
    if (!/^-?\d+$/.test(i.lower.trim()) || !/^-?\d+$/.test(i.upper.trim())) return fail('NOT_INTEGER');
    reqL = Number(i.lower.trim());
    reqU = Number(i.upper.trim());
    if (!Number.isSafeInteger(reqL) || !Number.isSafeInteger(reqU)) return fail('NOT_INTEGER');
    if (reqL < min || reqL > max || reqU < min || reqU > max) return fail('OUT_OF_BOUNDS');
    if (reqL % i.spacing !== 0 || reqU % i.spacing !== 0) return fail('NOT_ALIGNED');
  } else {
    const side = (text: string, pinned: number | undefined): number | undefined => {
      if (pinned !== undefined) return pinned;
      const p = parsePositivePrice(text);
      return p === undefined ? undefined : priceToTickExact(p, i.decimals0, i.decimals1);
    };
    const tl = side(i.lower, i.pinnedLower);
    const tu = side(i.upper, i.pinnedUpper);
    if (tl === undefined || tu === undefined) return fail('PRICE_INVALID');
    reqL = tl;
    reqU = tu;
    if (!Number.isFinite(reqL) || !Number.isFinite(reqU)) return fail('PRICE_INVALID');
    if (reqL < MIN_TICK - 1 || reqU > MAX_TICK + 1) return fail('OUT_OF_BOUNDS');
  }
  // Typed lower >= typed upper is an input error even if rounding would separate them.
  if (reqL >= reqU) return fail('LOWER_GE_UPPER');
  // Lower rounds down, upper rounds up: the rounded range always COVERS what was typed.
  const tickLower = floorToSpacing(reqL, i.spacing);
  const tickUpper = ceilToSpacing(reqU, i.spacing);
  if (tickLower < min || tickUpper > max) return fail('OUT_OF_BOUNDS');
  return { ok: true, tickLower, tickUpper, requestedLower: reqL, requestedUpper: reqU, rounded: snap(reqL) !== tickLower || snap(reqU) !== tickUpper };
}

export type RangeWarning = 'OUT_OF_RANGE_BELOW' | 'OUT_OF_RANGE_ABOVE' | 'NARROW' | 'FULL_RANGE';

/** Warnings only (never block). `tick` is the current pool tick when known. */
export function rangeWarnings(tickLower: number, tickUpper: number, spacing: number, tick: number | undefined): RangeWarning[] {
  const w: RangeWarning[] = [];
  if (tick !== undefined) {
    if (tick < tickLower) w.push('OUT_OF_RANGE_BELOW');
    else if (tick >= tickUpper) w.push('OUT_OF_RANGE_ABOVE');
  }
  if (tickUpper - tickLower < 3 * spacing) w.push('NARROW');
  const b = alignedBounds(spacing);
  if (tickLower === b.min && tickUpper === b.max) w.push('FULL_RANGE');
  return w;
}
