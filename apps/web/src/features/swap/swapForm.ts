import { useState } from 'react';
import { SLIPPAGE_DEFAULT } from '../../lib/slippage.ts';

/**
 * P7-6c-15 G3: what the user typed in the Swap form. It lives in App (not in SwapView), so going to another tab (for example to connect
 * the wallet from the LP page) and back keeps it; connecting the wallet never touches it. Display state only: the quote and the plan are
 * always rebuilt from it, never stored here.
 */
export type SwapMode = 'EXACT_INPUT' | 'EXACT_OUTPUT';
export type SwapFormState = { readonly poolIdx: number; readonly inIsCurrency0: boolean; readonly mode: SwapMode; readonly amountText: string; readonly slipText: string };
export type SwapFormStore = { readonly form: SwapFormState; readonly update: (f: (prev: SwapFormState) => SwapFormState) => void };

export const initialSwapForm: SwapFormState = { poolIdx: 0, inIsCurrency0: true, mode: 'EXACT_INPUT', amountText: '', slipText: SLIPPAGE_DEFAULT };

/**
 * Flipping the direction clears the amount (one rule, always): an amount typed for token X means nothing for token Y, whose price can
 * differ by 1000x, so it is never carried over to be quoted silently. Pool, mode and slippage are kept.
 */
export const flipped = (f: SwapFormState): SwapFormState => ({ ...f, inIsCurrency0: !f.inIsCurrency0, amountText: '' });

export function useSwapFormStore(): SwapFormStore {
  const [form, setForm] = useState<SwapFormState>(initialSwapForm);
  return { form, update: setForm };
}
