/**
 * The ONE place where the app picks the clock for transaction deadlines and Permit2 expirations.
 *
 * The contracts compare against the timestamp of the block that MINES the transaction, not of the
 * latest block we saw. A dev chain (Anvil) only mines on demand, so its latest block grows old while
 * the user reads the page; anchoring on that block made a 300 s deadline expire before the mint was
 * mined. The base is therefore max(latest block timestamp, wall clock): never behind the chain (a
 * chain ahead of the wall clock keeps deadline > block time) and never behind real time.
 */
export const DEFAULT_TTL_SECONDS = 300n;

/** max(latest block timestamp, wall clock in unix seconds). `nowMs` is injectable for tests. */
export function timingBase(headTimestamp: bigint, nowMs: number = Date.now()): bigint {
  const wall = BigInt(Math.floor(nowMs / 1000));
  return headTimestamp > wall ? headTimestamp : wall;
}

/**
 * `now` (what the SDK's deadline check and Permit2 expiry use) and `deadline` (base + 300 s) for
 * every swap / LP plan. Permit2 keeps its own length (SDK default 600 s) added to the same `now`.
 */
export function planTiming(headTimestamp: bigint, nowMs: number = Date.now()): { readonly now: bigint; readonly deadline: bigint } {
  const now = timingBase(headTimestamp, nowMs);
  return { now, deadline: now + DEFAULT_TTL_SECONDS };
}
