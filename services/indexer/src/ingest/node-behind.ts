/**
 * The node has no block at our checkpoint height ("head-behind"). That alone says nothing about a reorg: a slow or
 * lagging node, one node of a load balancer, a node still syncing and an Anvil evm_revert all look like this. What
 * tells them apart is the block the node DOES have at its own head:
 *  - the very hash we stored at that height  -> 'behind': our blocks are still its blocks, it just has fewer. Nothing
 *    is repaired, the pass is DEGRADED node_behind and tries again; only on Anvil (31337) a streak of such polls in
 *    which the node's head does not rise is taken for evm_revert (worker.ts; a rising head is a node syncing, B1-01);
 *  - another hash at that height              -> 'forked': a real reorg, repaired by reorg.ts as before.
 * Whatever cannot be proven (no stored block at that height, no header from the node, a head that is not below our
 * checkpoint after all) counts as 'behind': a repair is only ever made on evidence.
 */
import type { Client } from 'pg';
import { fetchHeader } from './chain-fetch.ts';
import type { RpcClient } from './rpc.ts';
import { readCanonicalHeaders } from './store.ts';

/** `nodeHeadHash`: the node's block at its own head, when we got to see it (it is the hash that belongs to `nodeHead`). */
export type BehindVerdict = { kind: 'behind'; nodeHead: bigint; nodeHeadHash?: string; ancestor?: { height: bigint; hash: string } } | { kind: 'forked' };

export const ANVIL_CHAIN_ID = 31337;

export async function classifyBehind(db: Client, rpc: RpcClient, ns: number, checkpointHeight: bigint): Promise<BehindVerdict> {
  const nodeHead = BigInt(await rpc.call<string>('eth_blockNumber', [])); // read again: the node may have moved since the pass began
  if (nodeHead >= checkpointHeight) return { kind: 'behind', nodeHead };
  const mine = (await readCanonicalHeaders(db, ns, nodeHead, nodeHead)).get(nodeHead);
  const theirs = await fetchHeader(rpc, nodeHead);
  if (theirs === undefined) return { kind: 'behind', nodeHead };
  if (mine === undefined) return { kind: 'behind', nodeHead, nodeHeadHash: theirs.hash };
  if (mine.hash.toLowerCase() !== theirs.hash.toLowerCase()) return { kind: 'forked' };
  return { kind: 'behind', nodeHead, nodeHeadHash: theirs.hash, ancestor: { height: nodeHead, hash: mine.hash } };
}
