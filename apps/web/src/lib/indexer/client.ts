/**
 * Client for the indexer read API (GET only). Base URL from VITE_LIQSENTRY_API_URL (default http://127.0.0.1:8787, the API's own
 * default port). Every answer is validated against the schemas BEFORE it is returned; anything odd is a `bad_response`, never partial
 * data. Failures are values (Failure), not exceptions, so a view cannot forget to handle them. Each request has a deadline that also
 * covers a body that stalls after the headers.
 */
import { SchemaError, parseEnvelope, parseErrorBody, type ApiErrorBody, type DataOf, type ErrorCode, type Meta, type Page, type RouteKind } from './schema.ts';

export const DEFAULT_API_URL = 'http://127.0.0.1:8787';
export const DEFAULT_TIMEOUT_MS = 8000;
const MAX_BODY_CHARS = 2_000_000;
const MAX_RETRY_AFTER_S = 300;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** the API origin the app talks to; an invalid value is a configuration error (fail closed), not a silent default */
export function resolveBaseUrl(env: { VITE_LIQSENTRY_API_URL?: string | undefined }): string {
  const raw = env.VITE_LIQSENTRY_API_URL;
  if (raw === undefined || raw === '') return DEFAULT_API_URL;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new ConfigError('VITE_LIQSENTRY_API_URL is not a URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ConfigError('VITE_LIQSENTRY_API_URL must be http or https');
  if (u.username !== '' || u.password !== '') throw new ConfigError('VITE_LIQSENTRY_API_URL must not carry credentials');
  if (u.search !== '' || u.hash !== '') throw new ConfigError('VITE_LIQSENTRY_API_URL must not carry a query or fragment');
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
}

export type Scope = { chainId: string; deploymentId: string };
/** the scope of the data routes comes from /v1/sync meta, and only for the chain this web is configured for */
export function resolveScope(meta: Meta, expectedChainId: string | undefined): { ok: true; scope: Scope } | { ok: false; reason: 'chain_mismatch' } {
  if (expectedChainId !== undefined && expectedChainId !== meta.chainId) return { ok: false, reason: 'chain_mismatch' };
  return { ok: true, scope: { chainId: meta.chainId, deploymentId: meta.deploymentId } };
}

export type Failure =
  | { kind: 'timeout' } | { kind: 'network' }
  | { kind: 'bad_response'; reason: string }
  | { kind: 'rate_limited'; retryAfterSec: number | null }
  | { kind: 'stale_cursor' }
  | { kind: 'resync_required'; meta: Meta | null }
  | { kind: 'not_ready' }
  | { kind: 'request_rejected'; code: ErrorCode; httpStatus: number; message: string }
  | { kind: 'server_error' };
export type Result<K extends RouteKind> = { ok: true; data: DataOf<K>; page: Page | undefined; meta: Meta } | { ok: false; failure: Failure };

export type PageParams = { limit?: number | undefined; cursor?: string | undefined };
export type ClientOptions = { baseUrl: string; fetchFn?: typeof fetch; timeoutMs?: number; scope?: Scope };

const retryAfter = (h: string | null): number | null => (h !== null && /^\d{1,6}$/.test(h) ? Math.min(MAX_RETRY_AFTER_S, Math.max(1, Number(h))) : null);
const bad = (reason: string): Failure => ({ kind: 'bad_response', reason });

function mapError(status: number, eb: ApiErrorBody | null, ra: number | null): Failure {
  if (status === 429) return { kind: 'rate_limited', retryAfterSec: ra };
  if (status === 503) return eb?.code === 'RESYNC_REQUIRED' ? { kind: 'resync_required', meta: eb.meta } : { kind: 'not_ready' };
  if (eb === null) return bad(`HTTP ${status} without a valid error body`);
  if (status === 409 && eb.code === 'STALE_CURSOR') return { kind: 'stale_cursor' };
  if (status >= 500) return { kind: 'server_error' };
  return { kind: 'request_rejected', code: eb.code, httpStatus: status, message: eb.message };
}

const tryJson = (t: string): unknown => {
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return undefined;
  }
};

export function createClient(o: ClientOptions) {
  const fetchFn = o.fetchFn ?? fetch;
  const timeoutMs = o.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function get<K extends RouteKind>(kind: K, path: string, params: Record<string, string | number | undefined>, scoped: boolean): Promise<Result<K>> {
    const q = new URLSearchParams();
    if (scoped) {
      if (o.scope === undefined) throw new Error('the data routes need a scope (chainId + deploymentId from /v1/sync)');
      q.set('chainId', o.scope.chainId);
      q.set('deploymentId', o.scope.deploymentId);
    }
    for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
    const qs = q.toString();
    const ctl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctl.abort();
    }, timeoutMs);
    try {
      const res = await fetchFn(`${o.baseUrl}${path}${qs === '' ? '' : `?${qs}`}`, { method: 'GET', headers: { Accept: 'application/json' }, signal: ctl.signal, credentials: 'omit', cache: 'no-store' });
      const body = await res.text();
      if (body.length > MAX_BODY_CHARS) return { ok: false, failure: bad('response too large') };
      if (res.status >= 200 && res.status < 300) {
        try {
          const json = tryJson(body);
          if (json === undefined) return { ok: false, failure: bad('not JSON') };
          const e = parseEnvelope(kind, json);
          return { ok: true, data: e.data, page: e.page, meta: e.meta };
        } catch (e) {
          if (e instanceof SchemaError) return { ok: false, failure: bad(e.message) };
          throw e;
        }
      }
      let eb: ApiErrorBody | null = null;
      try {
        eb = parseErrorBody(tryJson(body));
      } catch (e) {
        if (!(e instanceof SchemaError)) throw e;
      }
      return { ok: false, failure: mapError(res.status, eb, retryAfter(res.headers.get('retry-after'))) };
    } catch {
      // fetch/body failure (the scope programmer error is thrown above, outside this block)
      return { ok: false, failure: timedOut ? { kind: 'timeout' } : { kind: 'network' } };
    } finally {
      clearTimeout(timer);
    }
  }

  const enc = encodeURIComponent;
  const paged = (p: PageParams) => ({ limit: p.limit, cursor: p.cursor });
  return {
    health: () => get('health', '/v1/health', {}, false),
    sync: () => get('sync', '/v1/sync', {}, false),
    pools: (p: PageParams) => get('pools', '/v1/pools', paged(p), true),
    pool: (poolId: string) => get('poolDetail', `/v1/pools/${enc(poolId)}`, {}, true),
    poolSwaps: (poolId: string, p: PageParams & { fromTime?: string | undefined; toTime?: string | undefined }) => get('poolSwaps', `/v1/pools/${enc(poolId)}/swaps`, { ...paged(p), fromTime: p.fromTime, toTime: p.toTime }, true),
    poolLiquidity: (poolId: string, p: PageParams) => get('poolLiquidity', `/v1/pools/${enc(poolId)}/liquidity`, paged(p), true),
    poolGuard: (poolId: string) => get('poolGuard', `/v1/pools/${enc(poolId)}/guard`, {}, true),
    positions: (owner: string, p: PageParams) => get('positions', '/v1/positions', { owner, ...paged(p) }, true),
    position: (tokenId: string) => get('position', `/v1/positions/${enc(tokenId)}`, {}, true),
    positionHistory: (tokenId: string, p: PageParams) => get('positionHistory', `/v1/positions/${enc(tokenId)}/history`, paged(p), true),
    activity: (p: PageParams & { address?: string; role?: 'eventSender' | 'txFrom' | 'owner' | 'locker' }) => get('activity', '/v1/activity', { address: p.address, role: p.role, ...paged(p) }, true),
    tx: (txHash: string) => get('tx', `/v1/tx/${enc(txHash)}`, {}, true),
  };
}
export type IndexerClient = ReturnType<typeof createClient>;
