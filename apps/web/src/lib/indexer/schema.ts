/**
 * Response schemas of the indexer read API (services/indexer/src/api), checked at runtime BEFORE anything is shown. Fail-closed:
 * a missing, extra or mistyped field, a non-hex address, a number where decimal text is promised, or an absurdly large list is a
 * SchemaError, so the UI shows an error state and never a half-rendered page. Free text is only ever kept as text (React renders
 * it as a text node; nothing here or in the views builds HTML).
 */
export class SchemaError extends Error {
  readonly path: string;
  constructor(path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = 'SchemaError';
    this.path = path;
  }
}

type V<T> = ((x: unknown, p: string) => T) & { optional?: true };
const fail = (p: string, why: string): never => {
  throw new SchemaError(p, why);
};
const MAX_ITEMS = 1000;
const MAX_TEXT = 2000;

const rx = (re: RegExp, what: string): V<string> => (x, p) => (typeof x === 'string' && re.test(x) ? x : fail(p, `expected ${what}`));
export const text: V<string> = (x, p) => (typeof x === 'string' && x.length <= MAX_TEXT ? x : fail(p, 'expected text'));
/** any string (capped by the caller): used where a long server message is cut, not rejected */
const anyText: V<string> = (x, p) => (typeof x === 'string' ? x : fail(p, 'expected text'));
const uintStr = rx(/^(0|[1-9][0-9]{0,77})$/, 'unsigned decimal text');
const intStr = rx(/^-?(0|[1-9][0-9]{0,77})$/, 'signed decimal text');
const addr = rx(/^0x[0-9a-fA-F]{40}$/, '20-byte hex address');
const hex32 = rx(/^0x[0-9a-fA-F]{64}$/, '32-byte hex');
const int: V<number> = (x, p) => (typeof x === 'number' && Number.isSafeInteger(x) ? x : fail(p, 'expected an integer'));
const uint: V<number> = (x, p) => (int(x, p) >= 0 ? (x as number) : fail(p, 'expected a non-negative integer'));
const bool: V<boolean> = (x, p) => (typeof x === 'boolean' ? x : fail(p, 'expected true/false'));
const lit = <T extends string | boolean>(v: T): V<T> => (x, p) => (x === v ? v : fail(p, `expected ${String(v)}`));
const oneOf = <T extends string>(vs: readonly T[]): V<T> => (x, p) => (typeof x === 'string' && (vs as readonly string[]).includes(x) ? (x as T) : fail(p, `expected one of ${vs.join('|')}`));
const nul = <T>(v: V<T>): V<T | null> => (x, p) => (x === null ? null : v(x, p));
const opt = <T>(v: V<T>): V<T | undefined> => Object.assign((x: unknown, p: string) => v(x, p), { optional: true as const });
const arr = <T>(v: V<T>): V<T[]> => (x, p) => {
  if (!Array.isArray(x)) return fail(p, 'expected a list');
  if (x.length > MAX_ITEMS) return fail(p, `more than ${MAX_ITEMS} items`);
  return x.map((e, i) => v(e, `${p}[${i}]`));
};
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function obj<S extends Record<string, V<unknown>>>(shape: S): V<{ [K in keyof S]: ReturnType<S[K]> }> {
  return (x, p) => {
    if (!isRecord(x)) return fail(p, 'expected an object');
    for (const k of Object.keys(x)) if (!(k in shape)) fail(`${p}.${k}`, 'unknown field');
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(shape)) {
      if (!(k in x)) {
        if (v.optional === true) continue;
        fail(`${p}.${k}`, 'missing field');
      }
      out[k] = v(x[k], `${p}.${k}`);
    }
    return out as { [K in keyof S]: ReturnType<S[K]> };
  };
}
const tagged = <C extends Record<string, V<unknown>>>(tag: string, cases: C): V<ReturnType<C[keyof C]>> => (x, p) => {
  const k = isRecord(x) ? x[tag] : undefined;
  const c = typeof k === 'string' && Object.hasOwn(cases, k) ? cases[k] : undefined;
  return (c === undefined ? fail(`${p}.${tag}`, 'unknown kind') : c(x, p)) as ReturnType<C[keyof C]>;
};
const record = <T>(v: V<T>): V<Record<string, T>> => (x, p) => {
  if (!isRecord(x)) return fail(p, 'expected an object');
  return Object.fromEntries(Object.entries(x).map(([k, e]) => [k, v(e, `${p}.${k}`)]));
};

export const SYNC_STATUSES = ['READY', 'CATCHING_UP', 'WAITING_FOR_NODE', 'NODE_UNSTABLE', 'DEGRADED', 'STALE', 'BLOCKED_CONFIG', 'RESYNC_REQUIRED', 'NOT_STARTED'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];
export const ERROR_CODES = [
  'INVALID_INPUT', 'SCOPE_MISMATCH', 'CURSOR_SCOPE_MISMATCH', 'UNSUPPORTED_POOL', 'NOT_FOUND', 'METHOD_NOT_ALLOWED', 'STALE_CURSOR',
  'URI_TOO_LONG', 'HEADERS_TOO_LARGE', 'RATE_LIMITED', 'NOT_READY', 'RESYNC_REQUIRED', 'INDEX_INCOMPLETE', 'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

const blockRef = obj({ number: uintStr, hash: hex32 });
const metaBlock = obj({ number: uintStr, hash: nul(hex32) });
const place = { block: obj({ number: uintStr, hash: hex32, time: uint }), txHash: hex32, txIndex: uint, logIndex: uint };

const metaShape = obj({
  apiVersion: lit('1'), chainId: uintStr, deploymentId: rx(/^d-[0-9a-f]{8}$/, 'deployment id (d- + 8 hex)'), datasetRevision: uintStr, namespace: uintStr,
  asOf: nul(metaBlock), indexedThrough: nul(metaBlock), observedHead: nul(metaBlock), syncStatus: oneOf(SYNC_STATUSES),
  worker: obj({ status: text, errorClass: nul(text), updatedAt: text, ageSeconds: uint, stale: bool, lagBlocks: nul(uintStr), lagUnknownReason: opt(nul(text)) }),
  coverage: oneOf(['completeThroughAsOf', 'unavailable'] as const),
  confirmationPolicy: obj({ depth: uintStr, meaning: text }), consensusFinality: lit('unknown'), source: lit('canonical-indexer'),
  generatedAt: text, methodology: record(text),
});
export type Meta = ReturnType<typeof metaShape>;
export const parseMeta = (x: unknown): Meta => metaShape(x, 'meta');

const poolItem = obj({
  poolId: hex32, currency0: addr, currency1: addr, fee: uint, tickSpacing: uint, hooks: addr, hooked: bool, oracle: nul(addr), maxDevBps: nul(uint), maxAgeS: nul(uint), initializedAt: blockRef,
});
const swapItem = obj({ ...place, eventSender: addr, txFrom: nul(addr), amount0: intStr, amount1: intStr, sqrtPriceX96: uintStr, tick: int, liquidity: uintStr, fee: uint });
const liquidityItem = obj({ ...place, eventSender: addr, tickLower: int, tickUpper: int, liquidityDelta: intStr, salt: hex32, tokenId: nul(uintStr), locker: nul(addr) });
const positionItem = obj({
  tokenId: uintStr, poolId: nul(hex32), tickLower: nul(int), tickUpper: nul(int), liquidity: nul(uintStr), owner: nul(addr), burned: bool, lastBlock: nul(uintStr), requiresChainRevalidation: lit(true),
});
const historyItem = tagged('kind', {
  transfer: obj({ kind: lit('transfer'), ...place, from: addr, to: addr, ownerAtEvent: nul(addr) }),
  modify_liquidity: obj({ kind: lit('modify_liquidity'), ...place, tickLower: int, tickUpper: int, liquidityDelta: intStr, ownerAtEvent: nul(addr) }),
});
const activityItem = obj({
  kind: text, ...place, poolId: nul(hex32), eventSender: nul(addr), locker: nul(addr), tokenId: nul(uintStr), from: nul(addr), to: nul(addr),
  amount0: nul(intStr), amount1: nul(intStr), liquidityDelta: nul(intStr), txFrom: nul(addr),
  matchRoles: opt(arr(oneOf(['eventSender', 'txFrom', 'owner', 'locker'] as const))),
});
const volumeAmounts = { swapCount: uintStr, currency0: uintStr, currency1: uintStr };
const poolDetail = obj({
  poolId: hex32, currency0: addr, currency1: addr, fee: uint, tickSpacing: uint, hooks: addr, hooked: bool, oracle: nul(addr), maxDevBps: nul(uint), maxAgeS: nul(uint), initializedAt: blockRef,
  state: nul(obj({ source: oneOf(['swap', 'initialize'] as const), sqrtPriceX96: uintStr, tick: int, liquidity: nul(uintStr), block: blockRef, logIndex: uint })),
  volume: obj({ total: obj(volumeAmounts), days: arr(obj({ dayStart: uintStr, ...volumeAmounts })) }),
});
const guard = obj({
  poolId: hex32, oracle: addr, maxAgeS: uint, maxDevBps: uint,
  latestRound: nul(obj({ answer: intStr, decimals: uint, updatedAt: uint, ageSeconds: int, stale: bool, block: blockRef })),
  feeDistribution: arr(obj({ fee: uint, swapCount: uintStr })),
  // these two are "unavailable" by design: any number there would be an invented figure
  blockedSwaps: lit('unavailable'), deviationBps: lit('unavailable'),
});
const tx = obj({ txHash: hex32, txFrom: nul(addr), txTo: nul(addr), events: arr(activityItem) });
const syncData = obj({
  status: oneOf(SYNC_STATUSES), workerStatus: text, observedHead: nul(metaBlock), target: nul(uintStr), indexedThrough: nul(metaBlock), lagBlocks: nul(uintStr), lagUnknownReason: opt(nul(text)),
  confirmations: uintStr, window: uint, datasetRevision: uintStr, lastErrorClass: nul(text),
});
const health = obj({ status: lit('ok'), database: lit('up'), worker: oneOf(SYNC_STATUSES) });

type Route<T> = { paged: boolean; data: V<T> };
const route = <T>(paged: boolean, data: V<T>): Route<T> => ({ paged, data });
export const SCHEMAS = {
  pools: route(true, arr(poolItem)), poolDetail: route(false, poolDetail), poolSwaps: route(true, arr(swapItem)), poolLiquidity: route(true, arr(liquidityItem)),
  poolGuard: route(false, guard), positions: route(true, arr(positionItem)), position: route(false, positionItem), positionHistory: route(true, arr(historyItem)),
  activity: route(true, arr(activityItem)), tx: route(false, tx), sync: route(false, syncData), health: route(false, health),
} as const;
export type RouteKind = keyof typeof SCHEMAS;
export type Page = { limit: number; nextCursor: string | null };
export type Envelope<T> = { data: T; page: Page | undefined; meta: Meta };
export type DataOf<K extends RouteKind> = ReturnType<(typeof SCHEMAS)[K]['data']>;

const pageShape = obj({ limit: uint, nextCursor: nul(rx(/^[A-Za-z0-9._~-]{1,2000}$/, 'cursor text')) });

export function parseEnvelope<K extends RouteKind>(kind: K, body: unknown): Envelope<DataOf<K>> {
  const r = SCHEMAS[kind] as Route<DataOf<K>>;
  if (!isRecord(body)) return fail('response', 'expected an object');
  const shape = r.paged ? obj({ data: r.data, page: pageShape, meta: metaShape }) : obj({ data: r.data, meta: metaShape });
  const out = shape(body, 'response') as { data: DataOf<K>; page?: Page; meta: Meta };
  return { data: out.data, page: out.page, meta: out.meta };
}

export type ApiErrorBody = { code: ErrorCode; message: string; requestId: string; retryable: boolean; details: { field?: string | undefined; reason?: string | undefined } | undefined; metaSyncStatus: string; meta: Meta | null };
const MESSAGE_CAP = 300;
const bareMeta = obj({ apiVersion: lit('1'), syncStatus: text });

export function parseErrorBody(body: unknown): ApiErrorBody {
  if (!isRecord(body)) return fail('response', 'expected an object');
  const e = obj({ error: obj({ code: oneOf(ERROR_CODES), message: anyText, requestId: text, retryable: bool, details: opt(obj({ field: opt(text), reason: opt(text) })) }), meta: (x) => x })(body, 'response');
  const m = e.meta;
  const bare = isRecord(m) && Object.keys(m).length === 2 && 'apiVersion' in m && 'syncStatus' in m;
  const syncStatus = bare ? bareMeta(m, 'response.meta').syncStatus : null;
  const full = bare ? null : metaShape(m, 'response.meta');
  const { code, message, requestId, retryable, details } = e.error;
  return { code, message: message.slice(0, MESSAGE_CAP), requestId, retryable, details, metaSyncStatus: syncStatus ?? (full as Meta).syncStatus, meta: full };
}
