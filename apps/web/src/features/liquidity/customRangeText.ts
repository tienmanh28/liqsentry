import { tickToPrice } from '../../app/lpView.ts';
import { resolveCustomRange, type CustomRange } from '../../lib/ticks.ts';

/**
 * Text state of the custom range (P7-D3B). The TICKS are the source of truth:
 * - text the user TYPES is parsed and rounded outward (lower floor, upper ceil) by resolveCustomRange;
 * - text DERIVED from ticks on a mode switch is display only: the ticks it came from are pinned next to it
 *   and that text is never parsed back, so the switch cannot move the range (no round trip through a string).
 * Editing a side drops that side's pin; the pins also lapse if spacing or decimals change (another pool).
 */
export type RangeInputKind = 'ticks' | 'price';
export type CustomRangeText = {
  readonly input: RangeInputKind;
  readonly lower: string;
  readonly upper: string;
  /** Ticks the text was derived from (a side is undefined once the user edits it) and the spacing/decimals they hold for. */
  readonly pin?: { readonly lower: number | undefined; readonly upper: number | undefined; readonly basis: string };
};

/** Significant digits of a price written into the field on a mode switch (display only). */
export const PRICE_FIELD_DIGITS = 12;

const basisOf = (spacing: number, d0: number, d1: number) => `${spacing}:${d0}:${d1}`;

/**
 * `n` (finite, > 0) rounded to `sig` significant digits, written as a plain decimal: never an exponent
 * ("0.0000000000000000000000181571", "1234560000000"), so it stays a valid entry for parsePositivePrice.
 * Inside the range where toPrecision does not switch to an exponent the result equals String(Number(n.toPrecision(sig))).
 */
export function plainDecimal(n: number, sig: number): string {
  const s = n.toPrecision(sig);
  const e = s.indexOf('e');
  if (e < 0) return String(Number(s));
  const exp = Number(s.slice(e + 1));
  const digits = s.slice(0, e).replace('.', '').replace(/0+$/, '') || '0';
  if (exp < 0) return `0.${'0'.repeat(-exp - 1)}${digits}`;
  return digits.length > exp + 1 ? `${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}` : digits + '0'.repeat(exp + 1 - digits.length);
}

/** Field text for a tick in the given input kind (display only, see CustomRangeText). */
export function fieldText(input: RangeInputKind, tick: number, d0: number, d1: number): string {
  return input === 'ticks' ? String(tick) : plainDecimal(tickToPrice(tick, d0, d1), PRICE_FIELD_DIGITS);
}

export function resolveCustomRangeText(t: CustomRangeText, spacing: number, d0: number, d1: number): CustomRange {
  const pin = t.input === 'price' && t.pin?.basis === basisOf(spacing, d0, d1) ? t.pin : undefined;
  return resolveCustomRange({ input: t.input, lower: t.lower, upper: t.upper, spacing, decimals0: d0, decimals1: d1, pinnedLower: pin?.lower, pinnedUpper: pin?.upper });
}

/**
 * Re-express the CURRENT range in the other unit. When it resolves, the text is derived from the resolved
 * ticks and those ticks are pinned; when it does not (empty or invalid), the text is carried over as typed.
 */
export function switchCustomRangeInput(t: CustomRangeText, to: RangeInputKind, spacing: number, d0: number, d1: number): CustomRangeText {
  if (t.input === to) return t;
  const r = resolveCustomRangeText(t, spacing, d0, d1);
  if (!r.ok) return { input: to, lower: t.lower, upper: t.upper };
  return { input: to, lower: fieldText(to, r.tickLower, d0, d1), upper: fieldText(to, r.tickUpper, d0, d1), pin: { lower: r.tickLower, upper: r.tickUpper, basis: basisOf(spacing, d0, d1) } };
}

/** The user typed into one side: that side is parsed from now on, the other keeps its pin (if any). */
export function editCustomRange(t: CustomRangeText, side: 'lower' | 'upper', value: string): CustomRangeText {
  const lower = side === 'lower' ? value : t.lower;
  const upper = side === 'upper' ? value : t.upper;
  if (t.pin === undefined) return { input: t.input, lower, upper };
  const pin = side === 'lower' ? { ...t.pin, lower: undefined } : { ...t.pin, upper: undefined };
  return pin.lower === undefined && pin.upper === undefined ? { input: t.input, lower, upper } : { input: t.input, lower, upper, pin };
}
