/**
 * Minimal JSON-RPC client over fetch (no extra library). Every try has a hard timeout; transient failures
 * (network, timeout, HTTP 429/5xx, cut or malformed body, body without result) are retried up to
 * DEFAULT_RETRIES times with growing waits, then reported as RpcError('unavailable'). A JSON-RPC error
 * object is deterministic (bad method/params): never retried. The worker maps "unavailable" to DEGRADED
 * and leaves the checkpoint where it is.
 *
 * A RATE LIMIT (HTTP 429, or an error body that says so) is a separate case (G4-R-02): the node is fine but asks us to
 * slow down, so we wait (Retry-After honoured, capped at 30 s, else 1 s doubling) and ask again, at most
 * DEFAULT_RATE_LIMIT_RETRIES times, then raise RpcError('rate_limited'). Never split a range because of it.
 */
import { abortableSleep } from './loop.ts';

export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_RETRIES = 5;
export const DEFAULT_RATE_LIMIT_RETRIES = 4;
export const MAX_RETRY_AFTER_MS = 30_000;

/** 'aborted': the caller's signal fired (worker shutdown) while we were asking or waiting; not a node failure. */
export type RpcErrorKind = 'unavailable' | 'rpc' | 'rate_limited' | 'aborted';

/**
 * Providers word it differently (code 429 / -32005 / -32000 / -32007 / -32016 / -32097), and many send HTTP 200 with an
 * error body. STRONG wordings are about asking too often; WEAK ones ("limit exceeded") could also be a size refusal, so
 * they count only when the message names nothing about size. Never the bare words "range limit" / "exceeded maximum limit".
 */
const RATE_STRONG = /rate[ _-]?limit|too many requests|throttl|request rate|request count exceeded|rate exceeded|request limit|\brps\b|per[ -]?(second|minute)|\bquota\b|compute units/i;
const RATE_WEAK = /limit (has been |was )?(exceeded|reached)|exceeded (the |your )?\w+ limit/i;
const SIZE_NOUNS = /range|block|result|response|\blogs?\b|too (large|big|wide)|more than|maximum/i;
export const isRateLimitBody = (code: number | undefined, message: string): boolean =>
  code === 429 || code === -32007 || RATE_STRONG.test(message) || (RATE_WEAK.test(message) && !SIZE_NOUNS.test(message));
export const isRateLimitError = (e: unknown): boolean => e instanceof RpcError && (e.kind === 'rate_limited' || (e.kind === 'rpc' && isRateLimitBody(e.code, e.message)));
/** P7-6a: what an operator needs to tell failures apart from the outside (logged by the worker, never the url or the params). */
export type RpcErrorInfo = { method?: string; httpStatus?: number };
export class RpcError extends Error {
  readonly kind: RpcErrorKind;
  readonly code: number | undefined;
  /** the JSON-RPC method that failed */
  readonly method: string | undefined;
  /** the HTTP status of the last answer, when there was one */
  readonly httpStatus: number | undefined;
  /** the block the request was about, when the caller knows it (set once by the caller: see chain-fetch.ts) */
  blockNumber: bigint | undefined;
  constructor(kind: RpcErrorKind, message: string, code?: number, info: RpcErrorInfo = {}) {
    super(message);
    this.name = 'RpcError';
    this.kind = kind;
    this.code = code;
    this.method = info.method;
    this.httpStatus = info.httpStatus;
    this.blockNumber = undefined;
  }
}

export type RpcOptions = {
  url: string;
  timeoutMs?: number;
  retries?: number;
  /** extra tries after a rate limit (default DEFAULT_RATE_LIMIT_RETRIES); 0 = one request */
  rateLimitRetries?: number;
  /** wait before retry number `attempt` (0-based); default 200 ms * 2^attempt, capped at 5 s */
  backoffMs?: (attempt: number) => number;
  sleep?: (ms: number) => Promise<void>;
  /** shutdown: stops every wait and every request at once; the call then ends with RpcError('aborted') */
  signal?: AbortSignal;
};

const defaultBackoff = (attempt: number) => Math.min(200 * 2 ** attempt, 5_000);
/** wait before rate-limit retry number `attempt` (0-based): 1 s, 2 s, 4 s, ... capped at MAX_RETRY_AFTER_MS */
const limitBackoff = (attempt: number) => Math.min(1_000 * 2 ** attempt, MAX_RETRY_AFTER_MS);
/** Retry-After: whole seconds or an HTTP date; anything else (garbage, negative, past) is ignored */
export function parseRetryAfter(v: string | null, now = Date.now()): number | undefined {
  if (v === null) return undefined;
  const t = v.trim();
  if (/^\d+$/.test(t)) return Math.min(Number(t) * 1000, MAX_RETRY_AFTER_MS);
  const at = Date.parse(t);
  return Number.isNaN(at) || at <= now ? undefined : Math.min(at - now, MAX_RETRY_AFTER_MS);
}
type Transient = { transient: string; status?: number };
type Limited = { limited: string; retryAfterMs: number | undefined; status?: number };

export class RpcClient {
  readonly url: string;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly rateLimitRetries: number;
  private readonly backoff: (attempt: number) => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly signal: AbortSignal | undefined;
  private nextId = 1;

  constructor(o: RpcOptions) {
    this.url = o.url;
    this.timeoutMs = o.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retries = o.retries ?? DEFAULT_RETRIES;
    this.rateLimitRetries = o.rateLimitRetries ?? DEFAULT_RATE_LIMIT_RETRIES;
    this.backoff = o.backoffMs ?? defaultBackoff;
    this.signal = o.signal;
    this.sleep = o.sleep ?? ((ms) => abortableSleep(ms, o.signal ?? new AbortController().signal));
  }

  async call<T>(method: string, params: unknown[]): Promise<T> {
    let [outages, limits, last] = [0, 0, 'no attempt'];
    let lastStatus: number | undefined;
    for (;;) {
      const r = await this.once<T>(method, params);
      if ('value' in r) return r.value;
      this.checkAborted(method); // a failed try after the signal fired is the shutdown, not an outage: the waits and fetches above end at once
      if ('limited' in r) {
        if (limits >= this.rateLimitRetries) throw new RpcError('rate_limited', `${method}: rate limited after ${limits + 1} tries (${r.limited})`, undefined, { method, ...(r.status === undefined ? {} : { httpStatus: r.status }) });
        await this.sleep(Math.max(limitBackoff(limits), r.retryAfterMs ?? 0)); // both parts are already capped at MAX_RETRY_AFTER_MS
        limits++;
      } else {
        last = r.transient;
        lastStatus = r.status;
        if (outages >= this.retries) throw new RpcError('unavailable', `${method}: RPC unavailable after ${outages + 1} tries (${last})`, undefined, { method, ...(lastStatus === undefined ? {} : { httpStatus: lastStatus }) });
        await this.sleep(this.backoff(outages));
        outages++;
      }
    }
  }

  private checkAborted(method: string): void {
    if (this.signal?.aborted) throw new RpcError('aborted', `${method}: stopped (shutdown)`, undefined, { method });
  }

  private async once<T>(method: string, params: unknown[]): Promise<{ value: T } | Transient | Limited> {
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params }),
        signal: this.signal === undefined ? AbortSignal.timeout(this.timeoutMs) : AbortSignal.any([AbortSignal.timeout(this.timeoutMs), this.signal]),
      });
      if (res.status === 429) return { limited: 'HTTP 429', retryAfterMs: parseRetryAfter(res.headers.get('retry-after')), status: 429 };
      if (res.status >= 500) return { transient: `HTTP ${res.status}`, status: res.status };
      if (!res.ok) throw new RpcError('rpc', `${method}: HTTP ${res.status}`, undefined, { method, httpStatus: res.status });
      const body = (await res.json()) as { result?: T; error?: { code?: number; message?: string } };
      if (body.error !== undefined && isRateLimitBody(body.error.code, body.error.message ?? '')) return { limited: `${body.error.code ?? ''} ${body.error.message ?? ''}`.trim(), retryAfterMs: undefined, status: res.status };
      if (body.error !== undefined) throw new RpcError('rpc', `${method}: ${body.error.message ?? 'error'}`, body.error.code, { method, httpStatus: res.status });
      if (!('result' in body)) return { transient: 'response without result' };
      return { value: body.result as T };
    } catch (e) {
      if (e instanceof RpcError) throw e;
      const name = (e as Error).name;
      return { transient: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : `${name}: ${(e as Error).message}` };
    }
  }
}
