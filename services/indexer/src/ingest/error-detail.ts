/**
 * P7-6a: the details of a failed pass that an operator needs from the outside (the 06-07/12/2026 incident showed only
 * `errorClass=rpc_error`, with nothing to tell which method or why). Added to the worker's one-line JSON log, next to the
 * existing keys, never instead of them.
 *
 * Never printed: the RPC url, a host with a key, headers, the raw `params`, a connection string. `detail` is the error message
 * with everything that looks like a url replaced by `<url>`, cut to DETAIL_MAX characters: a provider's error text is not ours
 * and may echo the endpoint (with its key) back.
 */
import { IntegrityError } from './integrity-error.ts';
import { RpcError } from './rpc.ts';
import type { RunResult } from './worker.ts';

export const DETAIL_MAX = 200;
const URLISH = /\b(?:https?|wss?):\/\/\S+/gi;

export type FailureDetail = {
  /** JSON-RPC method, when known */
  method?: string;
  /** RpcError kind (unavailable | rpc | rate_limited) or the IntegrityError code */
  kind: string;
  httpStatus?: number;
  rpcCode?: number;
  blockNumber?: bigint;
  detail: string;
};

/** url-like text -> `<url>`, then at most DETAIL_MAX characters */
export function sanitizeDetail(message: string): string {
  const s = message.replace(URLISH, '<url>');
  return s.length <= DETAIL_MAX ? s : `${s.slice(0, DETAIL_MAX - 1)}…`;
}

/** The fields for an RpcError or an IntegrityError; undefined for anything else. */
export function failureDetail(e: unknown): FailureDetail | undefined {
  if (e instanceof RpcError) {
    return {
      ...(e.method === undefined ? {} : { method: e.method }), kind: e.kind,
      ...(e.httpStatus === undefined ? {} : { httpStatus: e.httpStatus }), ...(e.code === undefined ? {} : { rpcCode: e.code }),
      ...(e.blockNumber === undefined ? {} : { blockNumber: e.blockNumber }), detail: sanitizeDetail(e.message),
    };
  }
  if (e instanceof IntegrityError) {
    return {
      ...(e.method === undefined ? {} : { method: e.method }), kind: e.errorClass,
      ...(e.blockNumber === undefined ? {} : { blockNumber: e.blockNumber }), detail: sanitizeDetail(e.message),
    };
  }
  return undefined;
}

/** The worker's `pass` log line (without the timestamp): the keys it always had, in the same order, then the failure details if any. */
export function passEvent(r: RunResult, i: number): Record<string, unknown> {
  return {
    event: 'pass', i, status: r.status, errorClass: r.errorClass, caughtUp: r.caughtUp, indexedHeight: r.indexedHeight, batches: r.batches, reorgs: r.reorgs,
    ...(r.failure ?? {}),
  };
}
