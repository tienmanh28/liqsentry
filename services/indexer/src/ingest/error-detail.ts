/**
 * P7-6a: the details of a failed pass that an operator needs from the outside (the 06-07/12/2026 incident showed only
 * `errorClass=rpc_error`, with nothing to tell which method or why). Added to the worker's one-line JSON log, next to the
 * existing keys, never instead of them.
 *
 * Never printed: the RPC url, a host with a key, headers, the raw `params`, a connection string. `detail` is the error message
 * with everything that could carry an endpoint or a key blanked (see SANITIZE): a provider's error text is not ours and may echo
 * the endpoint (with its key) back in any shape. It is a deny list, deliberately wide and blunt: it also blanks every opaque token
 * of 20+ characters (a 0x+64 hex block hash too: the log line has the blockNumber of its own).
 */
import { IntegrityError } from './integrity-error.ts';
import { RpcError } from './rpc.ts';
import type { RunResult } from './worker.ts';

export const DETAIL_MAX = 200;
/** the input is cut to this BEFORE any filter: three of the regexes are quadratic on a long run without whitespace */
export const DETAIL_INPUT_MAX = 1000;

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

const URL = '<url>', REDACTED = '<redacted>';
const METHOD_NAME = /^(?:eth|net|web3|debug|trace|txpool)_[A-Za-z]+$/;
/** a token of 20+ characters, or of 12+ with both a letter and a digit (a bare key); a JSON-RPC method name is not one */
const opaque = (t: string): string => (METHOD_NAME.test(t) || (t.length < 20 && !(/\d/.test(t) && /[A-Za-z]/.test(t))) ? t : REDACTED);

/** Applied in this order, each to the output of the one before. */
const SANITIZE: readonly (readonly [RegExp, string | ((t: string) => string)])[] = [
  [/\S*%[0-9a-f]{2}\S*/gi, URL], // percent-encoded text (https%3A%2F%2F..., a key with %4B)
  [/[a-z][a-z0-9+.-]*:(?:\/\/|%2f%2f)\s?\S*/gi, URL], // scheme://... for ANY scheme (http, ws, postgres, ftp, ...)
  [/\b(?:data|file|mailto|blob|javascript|about):\S*/gi, URL],
  [/(?<![\w:/.])\/\/\S+/g, URL], // scheme-relative //host/...
  [/[^\s/@]+@\S+/g, REDACTED], // userinfo user:key@host
  [/\[[0-9a-f:.]*:[0-9a-f:.]*\](?::\d+)?\S*/gi, REDACTED], // [ipv6]:port
  [/(?<![\w:])(?:(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}|[0-9a-f]{0,4}::[0-9a-f:]*)(?![\w:])/gi, REDACTED], // bare ipv6
  [/(?<![\w.-])(?=[\w.-]*[a-z.])[\w.-]+:\d{2,5}(?!\w)\S*/gi, REDACTED], // host:port (+ path)
  [/(?<![\w.-])[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*/gi, URL], // host/path without a scheme
  [/(?<![\w.-])(?:[a-z0-9-]+\.){2,}[a-z]{2,}(?![\w-])/gi, REDACTED], // a dotted host name
  [/[A-Za-z0-9+/_=-]{12,}/g, opaque], // opaque tokens: keys, hex, base64
];

/** error text -> one line (NFKC, no control characters), every url/host/key-like piece blanked, then at most DETAIL_MAX characters */
export function sanitizeDetail(message: string): string {
  let s = message.slice(0, DETAIL_INPUT_MAX).normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ');
  for (const [re, to] of SANITIZE) s = s.replace(re, to as string);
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
