/**
 * The 12 GET routes. handleApi(db, cfg, path, query, requestId) is everything between the socket and the database: it matches the
 * path, validates path parameters and the query BEFORE touching the database, then runs the handler inside one snapshot. Any failure
 * becomes an error body with the right status; a failure that is not an ApiError becomes INTERNAL with a fixed message.
 * `path` and `query` arrive raw (not percent-decoded): every path parameter must already be in canonical form, so a `%` is invalid.
 */
import { ApiError, errorBody, httpStatus, internalBody, type Meta } from './errors.ts';
import type { ApiDb } from './db.ts';
import { bareMeta } from './meta.ts';
import { parseHash32, parseQuery, parseUint, type FieldRule, type QuerySpec } from './validate.ts';
import type { Handler, RouterConfig } from './routes/common.ts';
import { activity, healthRoute, ROLES, syncRoute, txRoute } from './routes/misc.ts';
import { listPools, poolDetail, poolGuard, poolLiquidity, poolSwaps } from './routes/pools.ts';
import { listPositions, positionDetail, positionHistory } from './routes/positions.ts';

export type { RouterConfig } from './routes/common.ts';
export type ApiResult = { status: number; body: unknown; headers?: Record<string, string> };

const UINT256 = 2n ** 256n - 1n;
const SCOPE: QuerySpec = { chainId: { type: 'uint', max: 2n ** 64n - 1n, required: true }, deploymentId: { type: 'deploymentId', required: true } };
const PAGED: QuerySpec = { limit: { type: 'limit' }, cursor: { type: 'cursor' } };
const PARAMS: Record<string, (v: string) => string | bigint> = {
  poolId: (v) => parseHash32(v, 'poolId'),
  txHash: (v) => parseHash32(v, 'txHash'),
  tokenId: (v) => parseUint(v, 'tokenId', UINT256),
};

type Route = { path: string; scoped: boolean; spec: QuerySpec; handler: Handler };
const data = (path: string, extra: QuerySpec, handler: Handler): Route => ({ path, scoped: true, spec: { ...SCOPE, ...extra }, handler });
const owner: FieldRule = { type: 'address', required: true };

const ROUTES: readonly Route[] = [
  { path: 'health', scoped: false, spec: {}, handler: healthRoute },
  { path: 'sync', scoped: false, spec: {}, handler: syncRoute },
  data('pools', PAGED, listPools),
  data('pools/:poolId', {}, poolDetail),
  data('pools/:poolId/swaps', { fromTime: { type: 'iso' }, toTime: { type: 'iso' }, ...PAGED }, poolSwaps),
  data('pools/:poolId/liquidity', PAGED, poolLiquidity),
  data('pools/:poolId/guard', {}, poolGuard),
  data('positions', { owner, ...PAGED }, listPositions),
  data('positions/:tokenId', {}, positionDetail),
  data('positions/:tokenId/history', PAGED, positionHistory),
  data('activity', { address: { type: 'address' }, role: { type: 'enum', values: ROLES }, ...PAGED }, activity),
  data('tx/:txHash', {}, txRoute),
];

function match(segments: string[]): { route: Route; raw: Record<string, string> } | null {
  for (const route of ROUTES) {
    const want = route.path.split('/');
    if (want.length !== segments.length) continue;
    const raw: Record<string, string> = {};
    let ok = true;
    want.forEach((w, i) => {
      if (w.startsWith(':')) raw[w.slice(1)] = segments[i] as string;
      else if (w !== segments[i]) ok = false;
    });
    if (ok) return { route, raw };
  }
  return null;
}

const fail = (e: ApiError, requestId: string, meta: Meta): ApiResult => ({
  status: httpStatus(e.code), body: errorBody(e, requestId, meta), ...(e.retryAfterSec === undefined ? {} : { headers: { 'Retry-After': String(e.retryAfterSec) } }),
});

export async function handleApi(db: Pick<ApiDb, 'withSnapshot'>, cfg: RouterConfig, path: string, query: string, requestId: string): Promise<ApiResult> {
  try {
    const segments = path.split('/');
    const hit = segments[0] === '' && segments[1] === 'v1' ? match(segments.slice(2)) : null;
    if (hit === null) return fail(new ApiError('NOT_FOUND', 'no such route'), requestId, bareMeta('NOT_CHECKED'));
    const params: Record<string, string | bigint> = {};
    for (const [k, v] of Object.entries(hit.raw)) params[k] = (PARAMS[k] as (v: string) => string | bigint)(v);
    const q = parseQuery(query, hit.route.spec);
    return await db.withSnapshot(async (s): Promise<ApiResult> => {
      try {
        if (hit.route.scoped) s.checkScope({ chainId: String(q['chainId']), deploymentId: String(q['deploymentId']) });
        if (hit.route.scoped) s.requireAsOf();
        const r = await hit.route.handler({ s, cfg, q, p: params });
        return { status: 200, body: { data: r.data, ...(r.page === undefined ? {} : { page: r.page }), meta: s.meta(r.methodology) } };
      } catch (e) {
        if (e instanceof ApiError) return fail(e, requestId, s.meta());
        throw e;
      }
    });
  } catch (e) {
    if (e instanceof ApiError) return fail(e, requestId, bareMeta(e.code === 'NOT_READY' ? 'DB_UNAVAILABLE' : 'NOT_CHECKED'));
    cfg.onInternal?.(e);
    return { status: 500, body: internalBody(requestId, bareMeta('UNKNOWN')) };
  }
}
