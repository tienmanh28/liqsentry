/**
 * Reorg repair. The stored tip is no longer on the node's chain: find the highest stored block that still is (walking
 * back at most `window` heights), then let the store rewind to it in ONE transaction (orphan flags, reorg_log,
 * checkpoint + datasetRevision + 1). Every RPC call happens BEFORE that transaction, so an RPC failure leaves the
 * database untouched. Deeper than the window (or no stored ancestor) is never repaired: RESYNC_REQUIRED.
 */
import type { Client } from 'pg';
import { findCommonAncestor, type Header } from '../sync/chain-link.ts';
import { fetchHeader } from './chain-fetch.ts';
import type { RpcClient } from './rpc.ts';
import { readCanonicalHeaders, rewind } from './store.ts';

export type Repair =
  | { kind: 'rewound'; ancestor: Header; depth: bigint }
  /** the node's chain matches our tip again by the time we looked (a flapping node): nothing to repair */
  | { kind: 'unchanged' }
  | { kind: 'too_deep' };

export type StoredTip = { height: bigint; hash: string; revision: bigint };

/** `newTip`: the node's block at our old tip height (undefined: the node's chain is shorter than that). */
export async function repairReorg(db: Client, rpc: RpcClient, ns: number, tip: StoredTip, newTip: Header | undefined, window: bigint): Promise<Repair> {
  const floor = tip.height - window < 0n ? 0n : tip.height - window;
  const stored = await readCanonicalHeaders(db, ns, floor, tip.height);
  const ancestor = await findCommonAncestor(stored, tip.height, window, (n) => fetchHeader(rpc, n));
  if (ancestor === undefined) return { kind: 'too_deep' };
  if (ancestor.number === tip.height) return { kind: 'unchanged' };
  await rewind(db, ns, { ancestor: { height: ancestor.number, hash: ancestor.hash }, oldHeight: tip.height, expectHash: tip.hash, expectRevision: tip.revision, newHash: newTip?.hash ?? null });
  return { kind: 'rewound', ancestor, depth: tip.height - ancestor.number };
}
