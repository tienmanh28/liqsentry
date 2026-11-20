/**
 * Pure reorg detection primitives (no I/O). Gate 1 proves them against real Anvil branches;
 * the worker loop (G3/G4) builds on them. A "header" is what the indexer stored or what the RPC
 * returned for one height.
 */
export type Header = { readonly number: bigint; readonly hash: string; readonly parentHash: string };

export type LinkVerdict =
  | { readonly kind: 'linked' }
  | { readonly kind: 'reorg'; readonly reason: 'hash-changed' | 'parent-mismatch' }
  | { readonly kind: 'head-behind' };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Is `stored` (the last indexed header) still on the RPC's chain, and does `next` extend it?
 * `atStoredHeight` is the RPC's header at stored.number (undefined if the head is below it).
 */
export function checkLink(stored: Header, atStoredHeight: Header | undefined, next?: Header): LinkVerdict {
  if (atStoredHeight === undefined) return { kind: 'head-behind' };
  if (atStoredHeight.number !== stored.number) throw new Error('checkLink: height mismatch');
  if (!same(atStoredHeight.hash, stored.hash)) return { kind: 'reorg', reason: 'hash-changed' };
  if (next !== undefined) {
    if (next.number !== stored.number + 1n) throw new Error('checkLink: next is not stored + 1');
    if (!same(next.parentHash, stored.hash)) return { kind: 'reorg', reason: 'parent-mismatch' };
  }
  return { kind: 'linked' };
}

/**
 * Walk back from the newest stored header to find the highest height whose stored hash equals the
 * RPC's hash. Looks at most `window` heights below `tip`; returns undefined when no common
 * ancestor is inside the window (=> RESYNC_REQUIRED, never a silent rebuild).
 */
export async function findCommonAncestor(
  stored: ReadonlyMap<bigint, Header>,
  tip: bigint,
  window: bigint,
  rpcHeaderAt: (n: bigint) => Promise<Header | undefined>,
): Promise<Header | undefined> {
  const floor = tip - window < 0n ? 0n : tip - window;
  for (let n = tip; n >= floor; n--) {
    const mine = stored.get(n);
    if (mine === undefined) return undefined;
    const theirs = await rpcHeaderAt(n);
    if (theirs !== undefined && same(theirs.hash, mine.hash)) return mine;
    if (n === 0n) break;
  }
  return undefined;
}
