/**
 * Plan drift (B-I5). The maxima the user was shown and the maxima of the plan rebuilt at click time can differ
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
