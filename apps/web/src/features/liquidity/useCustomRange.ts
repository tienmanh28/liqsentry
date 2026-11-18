import { useEffect, useRef, useState } from 'react';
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
  const [lower, setLower] = useState('');
  const [upper, setUpper] = useState('');
  const prev = useRef<'ticks' | 'price'>(input);
  const result = resolveCustomRange({ input, lower, upper, spacing, decimals0, decimals1 });
  useEffect(() => {
    if (prev.current === input) return;
    const was = prev.current;
    prev.current = input;
    const r = resolveCustomRange({ input: was, lower, upper, spacing, decimals0, decimals1 });
    if (!r.ok) return;
    const px = (t: number) => String(Number(tickToPrice(t, decimals0, decimals1).toPrecision(12)));
    if (input === 'ticks') {
      setLower(String(r.tickLower));
      setUpper(String(r.tickUpper));
    } else {
      setLower(px(r.tickLower));
      setUpper(px(r.tickUpper));
    }
  }, [input]); // eslint-disable-line react-hooks/exhaustive-deps
  return { input, lower, upper, setLower, setUpper, result };
}

export const priceLabel = (tick: number, d0: number, d1: number): string => fmtApprox(tickToPrice(tick, d0, d1));
