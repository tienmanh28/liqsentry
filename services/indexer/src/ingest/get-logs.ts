/**
 * One eth_getLogs filter over a block range, split in half whenever the node refuses it for being too wide (range
 * limit) or too rich (too many results). The halves are disjoint and adjacent, so the union is the whole range: nothing
 * twice, nothing lost. A refusal at a span of ONE block, or any error that is not about size, is not our business to
 * work around and is rethrown (the worker reports it as rpc_error). A RATE LIMIT is not about size at all (G4-R-02): splitting
 * would multiply the requests against a node that says "slow down", so it is rethrown at once (RpcClient already waited
 * and retried; the worker reports rpc_rate_limited).
 */
import { IntegrityError } from './integrity-error.ts';
import { isRateLimitError, RpcError, type RpcClient } from './rpc.ts';

/** Providers word this differently (code -32005 / -32602 / -32000); match the code or the wording. */
const SIZE_WORDS = /range|too many|more than|exceed|limit|too large|too big|response size/i;
export const isSizeRefusal = (e: unknown): boolean => e instanceof RpcError && e.kind === 'rpc' && !isRateLimitError(e) && (e.code === -32005 || SIZE_WORDS.test(e.message));

/** Most splits ONE getLogsSplit call may make because the node refused a range: a node that answers every range with a vague refusal must not make us send ~2 requests per block. */
export const MAX_SPLITS = 64;
type RangeFilter = { fromBlock: string; toBlock: string };

/** `maxSpan`: never ask for more blocks than this in one call (default: ask for everything, split only when refused). Those planned cuts are free; only refusal-driven splits count against MAX_SPLITS. */
export async function getLogsSplit(rpc: RpcClient, filter: RangeFilter & Record<string, unknown>, from: bigint, to: bigint, maxSpan?: bigint, budget: { splits: number } = { splits: 0 }): Promise<unknown[]> {
  const span = to - from + 1n;
  let refused = false;
  if (maxSpan === undefined || span <= maxSpan) {
    try {
      const part = await rpc.call<unknown>('eth_getLogs', [{ ...filter, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }]);
      if (!Array.isArray(part)) throw new IntegrityError('logs_malformed', 'eth_getLogs did not return an array', { method: 'eth_getLogs' });
      return part;
    } catch (e) {
      if (span <= 1n || !isSizeRefusal(e)) throw e;
      refused = true;
    }
  }
  if (refused && ++budget.splits > MAX_SPLITS) throw new RpcError('rpc', `eth_getLogs: node kept refusing ranges as too large; gave up after ${MAX_SPLITS} splits`, undefined, { method: 'eth_getLogs' });
  const mid = from + (span - 1n) / 2n;
  return [...(await getLogsSplit(rpc, filter, from, mid, maxSpan, budget)), ...(await getLogsSplit(rpc, filter, mid + 1n, to, maxSpan, budget))];
}
