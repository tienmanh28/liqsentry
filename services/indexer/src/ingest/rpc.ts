/**
 * Minimal JSON-RPC client over fetch (no extra library). Every try has a hard timeout; transient failures
 * (network, timeout, HTTP 429/5xx, cut or malformed body, body without result) are retried up to
 * DEFAULT_RETRIES times with growing waits, then reported as RpcError('unavailable'). A JSON-RPC error
 * object is deterministic (bad method/params): never retried. The worker maps "unavailable" to DEGRADED
 * and leaves the checkpoint where it is.
 */
export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_RETRIES = 5;

export type RpcErrorKind = 'unavailable' | 'rpc';
export class RpcError extends Error {
  readonly kind: RpcErrorKind;
  readonly code: number | undefined;
  constructor(kind: RpcErrorKind, message: string, code?: number) {
    super(message);
    this.name = 'RpcError';
    this.kind = kind;
    this.code = code;
  }
}

export type RpcOptions = {
  url: string;
  timeoutMs?: number;
  retries?: number;
  /** wait before retry number `attempt` (0-based); default 200 ms * 2^attempt, capped at 5 s */
  backoffMs?: (attempt: number) => number;
  sleep?: (ms: number) => Promise<void>;
};

const defaultBackoff = (attempt: number) => Math.min(200 * 2 ** attempt, 5_000);
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type Transient = { transient: string };

export class RpcClient {
  readonly url: string;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly backoff: (attempt: number) => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private nextId = 1;

  constructor(o: RpcOptions) {
    this.url = o.url;
    this.timeoutMs = o.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retries = o.retries ?? DEFAULT_RETRIES;
    this.backoff = o.backoffMs ?? defaultBackoff;
    this.sleep = o.sleep ?? realSleep;
  }

  async call<T>(method: string, params: unknown[]): Promise<T> {
    let last = 'no attempt';
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (attempt > 0) await this.sleep(this.backoff(attempt - 1));
      const r = await this.once<T>(method, params);
      if (!('transient' in r)) return r.value;
      last = r.transient;
    }
    throw new RpcError('unavailable', `${method}: RPC unavailable after ${this.retries + 1} tries (${last})`);
  }

  private async once<T>(method: string, params: unknown[]): Promise<{ value: T } | Transient> {
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) return { transient: `HTTP ${res.status}` };
      if (!res.ok) throw new RpcError('rpc', `${method}: HTTP ${res.status}`);
      const body = (await res.json()) as { result?: T; error?: { code?: number; message?: string } };
      if (body.error !== undefined) throw new RpcError('rpc', `${method}: ${body.error.message ?? 'error'}`, body.error.code);
      if (!('result' in body)) return { transient: 'response without result' };
      return { value: body.result as T };
    } catch (e) {
      if (e instanceof RpcError) throw e;
      const name = (e as Error).name;
      return { transient: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : `${name}: ${(e as Error).message}` };
    }
  }
}
