import { useState } from 'react';
import { fmtApprox, tickToPrice } from '../../app/lpView.ts';
import type { CustomRange } from '../../lib/ticks.ts';
import { editCustomRange, resolveCustomRangeText, switchCustomRangeInput, type CustomRangeText } from './customRangeText.ts';

export type CustomRangeState = {
  readonly input: 'ticks' | 'price';
  readonly lower: string;
  readonly upper: string;
  readonly setLower: (v: string) => void;
  readonly setUpper: (v: string) => void;
  readonly result: CustomRange;
};

/**
 * Text state for the custom range. The input kind follows the display mode (price in Easy, ticks in
 * Expert) but only as a way to TYPE: when the mode flips, the current rounded ticks are kept as the source
 * of truth and only re-expressed as text in the other unit (customRangeText.ts), so the resulting range
 * (and therefore the calldata) does not change and the derived text is never parsed back (P7-D3B).
 */
export function useCustomRange(easy: boolean, spacing: number, decimals0: number, decimals1: number): CustomRangeState {
  const input: 'ticks' | 'price' = easy ? 'price' : 'ticks';
  const [text, setText] = useState<CustomRangeText>({ input, lower: '', upper: '' });
  let cur = text;
  if (text.input !== input) {
    // The mode flipped: re-express the rounded ticks in the new unit DURING render, so the field is never
    // committed showing a tick under a price label (or the reverse) for even one frame.
    cur = switchCustomRangeInput(text, input, spacing, decimals0, decimals1);
    setText(cur);
  }
  const result = resolveCustomRangeText(cur, spacing, decimals0, decimals1);
  const setLower = (v: string) => setText(editCustomRange(cur, 'lower', v));
  const setUpper = (v: string) => setText(editCustomRange(cur, 'upper', v));
  return { input, lower: cur.lower, upper: cur.upper, setLower, setUpper, result };
}

export const priceLabel = (tick: number, d0: number, d1: number): string => fmtApprox(tickToPrice(tick, d0, d1));
