import type { Transport } from 'viem';

/**
 * P7-6c-15 G4: retry a read when the RPC says the block it was pinned to does not exist YET. A load-balanced RPC (Sepolia) can route a
 * read at the newest block to a node one block behind: -32001 "block not found" (or geth's -32000 "header not found"). Waiting a moment
 * and asking again is enough. Chosen over reading at head-1/2: the quote, the balances and the TradeGuard preview stay pinned to the block
 * the user sees, and no other code path changes.
 * ONLY that class is retried. A revert, bad params, another missing resource (a transaction, a receipt) or a data error is not
 * transient: it surfaces at once, so a real problem is never hidden or slowed down.
 */
export const TRANSIENT_ATTEMPTS = 3;
export const TRANSIENT_DELAY_MS = 200;

const TRANSIENT_CODES = new Set([-32001, -32000]);
const TRANSIENT_TEXT = /\b(block|header) not found\b|\bunknown block\b/i;

/** true only for "the block is not there yet" from the node (viem wraps it; the original error is in the cause chain) */
export function isTransientRpcError(e: unknown): boolean {
  for (let x: unknown = e, depth = 0; x !== null && typeof x === 'object' && depth < 8; x = (x as { cause?: unknown }).cause, depth++) {
    const o = x as { code?: unknown; details?: unknown; shortMessage?: unknown; message?: unknown };
    if (typeof o.code !== 'number' || !TRANSIENT_CODES.has(o.code)) continue;
    const text = [o.details, o.shortMessage, o.message].filter((v): v is string => typeof v === 'string').join(' ');
    if (TRANSIENT_TEXT.test(text)) return true;
  }
  return false;
}

/** wraps a viem transport: a transient error is retried up to `attempts` times in all, with a short growing delay; anything else is thrown as is */
export function withTransientRetry(inner: Transport, o: { attempts?: number; delayMs?: number } = {}): Transport {
  const attempts = o.attempts ?? TRANSIENT_ATTEMPTS;
  const delayMs = o.delayMs ?? TRANSIENT_DELAY_MS;
  return ((args: Parameters<Transport>[0]) => {
    const t = inner(args);
    const request = (async (req: unknown, opts?: unknown) => {
      for (let i = 1; ; i++) {
        try {
          return await (t.request as (r: unknown, o?: unknown) => Promise<unknown>)(req, opts);
        } catch (e) {
          if (i >= attempts || !isTransientRpcError(e)) throw e;
          await new Promise((r) => setTimeout(r, delayMs * i));
        }
      }
    }) as typeof t.request;
    return { ...t, request };
  }) as Transport;
}
