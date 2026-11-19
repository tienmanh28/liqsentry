import { useEffect, useState } from 'react';

/**
 * Wall-clock age of a quote or preview (p5fix-07). The SDK's quote staleness counts chain blocks and chain
 * seconds, so it never triggers on an idle Anvil node (no blocks are mined while the user waits). The app also
 * remembers when the quote was FETCHED (browser clock) and treats it as outdated after QUOTE_MAX_AGE_MS.
 * Display and button behaviour only: it never changes the transaction that is built.
 */
export const QUOTE_MAX_AGE_MS = 60_000;

export function isQuoteOutdated(quotedAtMs: number | undefined, nowMs: number = Date.now()): boolean {
  if (quotedAtMs === undefined) return false;
  // A quote stamped in the future means the browser clock went back since it was fetched: its age is unknown (B-I6).
  return nowMs < quotedAtMs || nowMs - quotedAtMs >= QUOTE_MAX_AGE_MS;
}

/** Milliseconds left before the quote becomes outdated (0 when it already is). */
export function msUntilOutdated(quotedAtMs: number, nowMs: number = Date.now()): number {
  if (nowMs < quotedAtMs) return 0;
  return Math.max(0, quotedAtMs + QUOTE_MAX_AGE_MS - nowMs);
}

/** True once `quotedAt` (ms since epoch, or undefined = no quote) is older than QUOTE_MAX_AGE_MS. Re-renders on its own. */
export function useQuoteOutdated(quotedAt: number | undefined): boolean {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (quotedAt === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const left = msUntilOutdated(quotedAt);
      if (left === 0) {
        setTick((n) => n + 1);
        return;
      }
      // A timer may fire a few ms early: re-check the clock instead of trusting it.
      timer = setTimeout(arm, left);
    };
    arm();
    return () => clearTimeout(timer);
  }, [quotedAt]);
  return isQuoteOutdated(quotedAt);
}
