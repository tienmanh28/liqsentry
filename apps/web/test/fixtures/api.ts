/**
 * Fixtures with the REAL indexer API response shapes (services/indexer/src/api). Shared by the unit tests, the Playwright fake API
 * and the indexer contract test. Hashes and addresses are built at runtime from one character (never a 64-hex literal in git).
 */
export const h32 = (c: string): string => `0x${c.repeat(64)}`;
export const addr = (c: string): string => `0x${c.repeat(40)}`;

export const CHAIN_ID = '31337';
export const DEPLOYMENT_ID = 'd-0123abcd';
export const POOL_ID = h32('1');
export const OWNER = addr('a');

type Json = Record<string, unknown>;
const merge = (base: Json, over: Json | undefined): Json => ({ ...base, ...(over ?? {}) });

const block = (n: number, c = 'b') => ({ number: String(n), hash: h32(c) });

export function metaFixture(over?: { syncStatus?: string; worker?: Json; [k: string]: unknown }): Json {
  const { worker, ...rest } = over ?? {};
  const base: Json = {
    apiVersion: '1', chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID, datasetRevision: '7', namespace: '1',
    asOf: block(120), indexedThrough: block(120), observedHead: block(122, 'c'),
    syncStatus: 'READY',
    worker: { status: 'LIVE', errorClass: null, updatedAt: '2026-11-26T08:00:00.000Z', ageSeconds: 2, stale: false, lagBlocks: '0', lagUnknownReason: null, ...(worker ?? {}) },
    coverage: 'completeThroughAsOf',
    confirmationPolicy: { depth: '2', meaning: 'indexing-delay' }, consensusFinality: 'unknown', source: 'canonical-indexer',
    generatedAt: '2026-11-26T08:00:02.000Z', methodology: {},
  };
  return merge(base, rest);
}

const place = (n: number, tx: number, log: number, time: number) => ({
  block: { number: String(n), hash: h32('b'), time }, txHash: h32(String(tx % 10)), txIndex: tx, logIndex: log,
});

export const poolItem = (over?: Json): Json => merge({
  poolId: POOL_ID, currency0: addr('c'), currency1: addr('d'), fee: 8388608, tickSpacing: 60, hooks: addr('e'), hooked: true,
  oracle: addr('f'), maxDevBps: 200, maxAgeS: 3600, initializedAt: block(10),
}, over);

export const swapItem = (i: number, over?: Json): Json => merge({
  ...place(100 - i, i, i, 1_700_000_000 + 100 - i), eventSender: addr('2'), txFrom: addr('3'),
  amount0: '-1000000', amount1: '995000', sqrtPriceX96: '79228162514264337593543950336', tick: 0, liquidity: '1000000000000', fee: 500,
}, over);

export const liquidityItem = (i: number, over?: Json): Json => merge({
  ...place(90 - i, i, i, 1_700_000_000 + 90 - i), eventSender: addr('4'), tickLower: -600, tickUpper: 600,
  liquidityDelta: '500000', salt: h32('0'), tokenId: '1', locker: addr('5'),
}, over);

export const positionItem = (id: number, over?: Json): Json => merge({
  tokenId: String(id), poolId: POOL_ID, tickLower: -600, tickUpper: 600, liquidity: '500000', owner: OWNER, burned: false,
  lastBlock: '90', requiresChainRevalidation: true,
}, over);

export const historyTransfer = (i: number): Json => ({ kind: 'transfer', ...place(80 - i, i, i, 1_700_000_000), from: addr('0'), to: OWNER, ownerAtEvent: OWNER });
export const historyModify = (i: number): Json => ({ kind: 'modify_liquidity', ...place(70 - i, i, i, 1_700_000_000), tickLower: -600, tickUpper: 600, liquidityDelta: '500000', ownerAtEvent: OWNER });

export const activityItem = (i: number, over?: Json): Json => merge({
  kind: 'swap', ...place(60 - i, i, i, 1_700_000_000), poolId: POOL_ID, eventSender: addr('2'), locker: null, tokenId: null,
  from: null, to: null, amount0: '-1', amount1: '1', liquidityDelta: null, txFrom: addr('3'),
}, over);

export const poolDetail = (over?: Json): Json => merge({
  ...poolItem(),
  state: { source: 'swap', sqrtPriceX96: '79228162514264337593543950336', tick: 0, liquidity: '1000000000000', block: { number: '100', hash: h32('b') }, logIndex: 1 },
  volume: { total: { swapCount: '3', currency0: '3000000', currency1: '2985000' }, days: [{ dayStart: '1700000000', swapCount: '3', currency0: '3000000', currency1: '2985000' }] },
}, over);

export const guardFixture = (over?: Json): Json => merge({
  poolId: POOL_ID, oracle: addr('f'), maxAgeS: 3600, maxDevBps: 200,
  latestRound: { answer: '100000000', decimals: 8, updatedAt: 1_700_000_000, ageSeconds: 30, stale: false, block: { number: '99', hash: h32('b') } },
  feeDistribution: [{ fee: 500, swapCount: '2' }], blockedSwaps: 'unavailable', deviationBps: 'unavailable',
}, over);

export const txFixture = (): Json => ({ txHash: h32('9'), txFrom: addr('3'), txTo: addr('2'), events: [activityItem(0, { tokenId: null })] });
export const syncFixture = (over?: Json): Json => merge({
  status: 'READY', workerStatus: 'LIVE', observedHead: { number: '122', hash: h32('c') }, target: '120', indexedThrough: block(120), lagBlocks: '0', lagUnknownReason: null,
  confirmations: '2', window: 200, datasetRevision: '7', lastErrorClass: null,
}, over);
export const healthFixture = (): Json => ({ status: 'ok', database: 'up', worker: 'READY' });

/** `{data, page, meta}` as the API sends it */
export const envelope = (data: unknown, o?: { next?: string | null; limit?: number; meta?: Json }): Json => ({
  data, page: { limit: o?.limit ?? 20, nextCursor: o?.next ?? null }, meta: o?.meta ?? metaFixture(),
});
export const single = (data: unknown, meta?: Json): Json => ({ data, meta: meta ?? metaFixture() });

export const errorBodyFixture = (code: string, message: string, over?: { retryable?: boolean; meta?: Json; details?: Json }): Json => ({
  error: { code, message, requestId: '00000000-0000-4000-8000-000000000000', retryable: over?.retryable ?? false, ...(over?.details === undefined ? {} : { details: over.details }) },
  meta: over?.meta ?? { apiVersion: '1', syncStatus: 'NOT_CHECKED' },
});
