import { useState } from 'react';
import { fmtApprox, tickToPrice } from '../../app/lpView.ts';
import { resolveCustomRange, type CustomRange } from '../../lib/ticks.ts';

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
 * Expert) but only as a way to TYPE: when the mode flips, the current rounded ticks are re-expressed
 * in the other unit so the resulting range (and therefore the calldata) does not change.
 */
export function useCustomRange(easy: boolean, spacing: number, decimals0: number, decimals1: number): CustomRangeState {
  const input: 'ticks' | 'price' = easy ? 'price' : 'ticks';
  const [text, setText] = useState({ input, lower: '', upper: '' });
  let { lower, upper } = text;
  if (text.input !== input) {
    // The mode flipped: re-express the rounded ticks in the new unit DURING render, so the field is never
    // committed showing a tick under a price label (or the reverse) for even one frame.
    const r = resolveCustomRange({ input: text.input, lower, upper, spacing, decimals0, decimals1 });
    if (r.ok) {
      const px = (t: number) => String(Number(tickToPrice(t, decimals0, decimals1).toPrecision(12)));
      lower = input === 'ticks' ? String(r.tickLower) : px(r.tickLower);
      upper = input === 'ticks' ? String(r.tickUpper) : px(r.tickUpper);
    }
    setText({ input, lower, upper });
  }
  const result = resolveCustomRange({ input, lower, upper, spacing, decimals0, decimals1 });
  const setLower = (v: string) => setText({ input, lower: v, upper });
  const setUpper = (v: string) => setText({ input, lower, upper: v });
  return { input, lower, upper, setLower, setUpper, result };
}

export const priceLabel = (tick: number, d0: number, d1: number): string => fmtApprox(tickToPrice(tick, d0, d1));
