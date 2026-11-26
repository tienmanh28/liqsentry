/**
 * Plan drift (B-I5 for mint, R-09 for increase / decrease / burn). The amounts the user was shown and the maxima of the plan rebuilt at click time can differ
 * when the pool price moved in between. Display and click gating only: it never edits the plan that is built.
 */
export type MaxPair = { readonly max0: bigint; readonly max1: bigint };

export type MaxDrift = { readonly drifted: false } | { readonly drifted: true; readonly shown: MaxPair; readonly rebuilt: MaxPair };

const BPS = 10_000n;

/** True when |rebuilt - shown| is strictly above `bps` of `shown`; a zero that turns non-zero (or back) always counts. */
const moved = (shown: bigint, rebuilt: bigint, bps: bigint): boolean => {
  if (shown === 0n) return rebuilt !== 0n;
  const diff = rebuilt > shown ? rebuilt - shown : shown - rebuilt;
  return diff * BPS > shown * bps;
};

/** Compares the previewed maxima with the rebuilt ones; the tolerance is the user's slippage (basis points). */
export function assessMaxDrift(shown: MaxPair, rebuilt: MaxPair, slippageBps: bigint): MaxDrift {
  return moved(shown.max0, rebuilt.max0, slippageBps) || moved(shown.max1, rebuilt.max1, slippageBps) ? { drifted: true, shown, rebuilt } : { drifted: false };
}

/** An LP action's bound pair: the maxima of increase or the minima of decrease / burn (R-09). */
export type AmountPair = { readonly amount0: bigint; readonly amount1: bigint };

export type AmountDrift = { readonly drifted: false } | { readonly drifted: true; readonly shown: AmountPair; readonly rebuilt: AmountPair };

/** The B-I5 rule on an amount pair: either token moved strictly more than the slippage (or crossed 0) -> drift. */
export function assessAmountDrift(shown: AmountPair, rebuilt: AmountPair, slippageBps: bigint): AmountDrift {
  const shownPair = { amount0: shown.amount0, amount1: shown.amount1 };
  const rebuiltPair = { amount0: rebuilt.amount0, amount1: rebuilt.amount1 };
  return moved(shown.amount0, rebuilt.amount0, slippageBps) || moved(shown.amount1, rebuilt.amount1, slippageBps)
    ? { drifted: true, shown: shownPair, rebuilt: rebuiltPair }
    : { drifted: false };
}

/** Click-time gate: with no amounts shown there is nothing the user saw to compare with; otherwise the B-I5 rule. */
export function gateRebuilt(seen: AmountPair | undefined, rebuilt: AmountPair, slippageBps: bigint): AmountDrift {
  return seen === undefined ? { drifted: false } : assessAmountDrift(seen, rebuilt, slippageBps);
}
