/**
 * The ONE place where the app picks the clock for transaction deadlines and Permit2 expirations.
 *
 * The contracts compare against the timestamp of the block that MINES the transaction, not of the
 * latest block we saw. A dev chain (Anvil) only mines on demand, so its latest block grows old while
 * the user reads the page; anchoring on that block made a 300 s deadline expire before the mint was
 * mined. The base is therefore max(latest block timestamp, wall clock): never behind the chain (a
 * chain ahead of the wall clock keeps deadline > block time) and never behind real time.
 *
 * Real networks (any chain id other than the local Anvil one) must also have a browser clock that agrees
 * with the chain: when it differs from the latest block by more than MAX_CLOCK_SKEW_SECONDS the plan is not
 * built (ClockSkewError), because the deadline and the Permit2 expiry would follow the wrong clock
 * (Review B, B-L1). Anvil mines on demand, so an old latest block is normal there and is never flagged.
 */
export const DEFAULT_TTL_SECONDS = 300n;

/** The local dev chain: its latest block is legitimately old, so the clock-skew check is skipped. */
export const LOCAL_CHAIN_ID = 31337;
/** Largest accepted |browser clock - latest block time| on a real network. */
export const MAX_CLOCK_SKEW_SECONDS = 3_600n;

export type ClockCheck = { readonly ok: true } | { readonly ok: false; readonly skewSeconds: bigint };

/** Signed skew in seconds (browser clock minus latest block time) when it is too large on a real network. */
export function assessClock(chainId: number, headTimestamp: bigint, nowMs: number = Date.now()): ClockCheck {
  if (chainId === LOCAL_CHAIN_ID) return { ok: true };
  const skewSeconds = BigInt(Math.floor(nowMs / 1000)) - headTimestamp;
  const abs = skewSeconds < 0n ? -skewSeconds : skewSeconds;
  return abs > MAX_CLOCK_SKEW_SECONDS ? { ok: false, skewSeconds } : { ok: true };
}

/** Thrown instead of a plan; the text starts with CLOCK_SKEW so lib/errors.ts can explain it in plain language. */
export class ClockSkewError extends Error {
  readonly skewSeconds: bigint;
  constructor(skewSeconds: bigint) {
    const abs = skewSeconds < 0n ? -skewSeconds : skewSeconds;
    super(`CLOCK_SKEW: browser clock is ${abs} s ${skewSeconds < 0n ? 'behind' : 'ahead of'} the latest block (limit ${MAX_CLOCK_SKEW_SECONDS} s); nothing was built`);
    this.name = 'ClockSkewError';
    this.skewSeconds = skewSeconds;
  }
}

/** max(latest block timestamp, wall clock in unix seconds). `nowMs` is injectable for tests. */
export function timingBase(headTimestamp: bigint, nowMs: number = Date.now()): bigint {
  const wall = BigInt(Math.floor(nowMs / 1000));
  return headTimestamp > wall ? headTimestamp : wall;
}

/**
 * `now` (what the SDK's deadline check and Permit2 expiry use) and `deadline` (base + 300 s) for
 * every swap / LP plan. Permit2 keeps its own length (SDK default 600 s) added to the same `now`.
 * `chainId` is required so that no plan path can skip the clock-skew check on a real network.
 */
export function planTiming(headTimestamp: bigint, chainId: number, nowMs: number = Date.now()): { readonly now: bigint; readonly deadline: bigint } {
  const clock = assessClock(chainId, headTimestamp, nowMs);
  if (!clock.ok) throw new ClockSkewError(clock.skewSeconds);
  const now = timingBase(headTimestamp, nowMs);
  return { now, deadline: now + DEFAULT_TTL_SECONDS };
}
