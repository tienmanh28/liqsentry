/** /v1/pools, /v1/pools/:poolId and its swaps, liquidity and guard. Everything is bounded by the as-of height of the snapshot. */
import { ApiError } from '../errors.ts';
import type { Row, Snapshot } from '../db.ts';
import { KEY, Params, blockOf, keyset, missing, num, placeOf, str, type Ctx, type Reply } from './common.ts';
import { parseWindow } from '../validate.ts';

const POOL_FROM = `(SELECT p.pool_id, p.currency0, p.currency1, p.fee, p.tick_spacing, p.hooks, p.oracle, p.max_dev_bps, p.max_age_s, p.hooked,
       i.height, i.tx_index, i.log_index, i.block_hash, i.block_time, i.tx_hash
  FROM indexer.v_pools p JOIN indexer.v_pool_inits i ON i.pool_id = p.pool_id) x`;
const POOL_COLS = `${KEY}, x.pool_id, x.currency0, x.currency1, x.fee, x.tick_spacing, x.hooks, x.oracle, x.max_dev_bps, x.max_age_s, x.hooked`;

const poolItem = (r: Row) => ({
  poolId: String(r['pool_id']), currency0: String(r['currency0']), currency1: String(r['currency1']), fee: Number(r['fee']), tickSpacing: Number(r['tick_spacing']),
  hooks: String(r['hooks']), hooked: r['hooked'] === true, oracle: str(r['oracle']), maxDevBps: num(r['max_dev_bps']), maxAgeS: num(r['max_age_s']), initializedAt: blockOf(r),
});

async function findPool(s: Snapshot, poolId: string): Promise<Row> {
  const hit = (await s.q(`SELECT ${POOL_COLS} FROM ${POOL_FROM} WHERE x.pool_id = $1 AND x.height <= $2::bigint`, [poolId, s.requireAsOf().height.toString()]))[0];
  return hit ?? missing(s, 'pool_manager', 'the pool');
}

export async function listPools(c: Ctx): Promise<Reply> {
  const { rows, page } = await keyset(c, { route: 'pools', filters: {}, select: POOL_COLS, from: POOL_FROM, where: [], p: new Params() });
  return { data: rows.map(poolItem), page };
}

const VOLUME_METHOD = { volume: 'gross sum of absolute swap amounts per currency over the canonical swaps up to the as-of block, grouped by UTC day; not a USD value, not TVL, not APY' };

export async function poolDetail(c: Ctx): Promise<Reply> {
  const { s } = c;
  const poolId = c.p['poolId'] as string;
  const pool = await findPool(s, poolId);
  const upTo = s.requireAsOf().height.toString();
  const state = (await s.q(
    `SELECT u.source, u.sqrt_price_x96::text AS sqrt_price_x96, u.tick, u.liquidity::text AS liquidity, u.height::text AS height, u.block_hash, u.log_index FROM (
       SELECT 'swap' AS source, sqrt_price_x96, tick, liquidity, height, tx_index, log_index, block_hash FROM indexer.v_swaps WHERE pool_id = $1 AND height <= $2::bigint
       UNION ALL
       SELECT 'initialize', sqrt_price_x96, tick, NULL::numeric, height, tx_index, log_index, block_hash FROM indexer.v_pool_inits WHERE pool_id = $1 AND height <= $2::bigint
     ) u ORDER BY u.height DESC, u.tx_index DESC, u.log_index DESC LIMIT 1`, [poolId, upTo]))[0];
  const total = (await s.q(
    `SELECT count(*)::text AS n, COALESCE(sum(abs(amount0)), 0)::text AS v0, COALESCE(sum(abs(amount1)), 0)::text AS v1 FROM indexer.v_swaps WHERE pool_id = $1 AND height <= $2::bigint`, [poolId, upTo]))[0] as Row;
  const days = await s.q(
    `SELECT d.day::text AS day, count(*)::text AS n, sum(abs(d.amount0))::text AS v0, sum(abs(d.amount1))::text AS v1
       FROM (SELECT block_time - block_time % 86400 AS day, amount0, amount1 FROM indexer.v_swaps WHERE pool_id = $1 AND height <= $2::bigint) d
      GROUP BY d.day ORDER BY d.day DESC LIMIT 31`, [poolId, upTo]);
  return {
    data: {
      ...poolItem(pool),
      state: state === undefined ? null : { source: String(state['source']), sqrtPriceX96: String(state['sqrt_price_x96']), tick: Number(state['tick']), liquidity: str(state['liquidity']), block: blockOf(state), logIndex: Number(state['log_index']) },
      volume: {
        total: { swapCount: String(total['n']), currency0: String(total['v0']), currency1: String(total['v1']) },
        days: days.map((d) => ({ dayStart: String(d['day']), swapCount: String(d['n']), currency0: String(d['v0']), currency1: String(d['v1']) })),
      },
    },
    methodology: { ...VOLUME_METHOD, state: 'price and liquidity of the latest swap (liquidity is the in-range liquidity AFTER that swap), or the initial price when no swap happened yet' },
  };
}

export async function poolSwaps(c: Ctx): Promise<Reply> {
  const poolId = c.p['poolId'] as string;
  await findPool(c.s, poolId);
  const from = c.q['fromTime'] as number | undefined;
  const to = c.q['toTime'] as number | undefined;
  parseWindow(from, to);
  const p = new Params();
  const where = [`x.pool_id = ${p.add(poolId)}`];
  if (from !== undefined) where.push(`x.block_time >= ${p.add(from, '::bigint')}`);
  if (to !== undefined) where.push(`x.block_time <= ${p.add(to, '::bigint')}`);
  const { rows, page } = await keyset(c, {
    route: 'pools.swaps', filters: { poolId, fromTime: from, toTime: to }, p, where,
    select: `${KEY}, x.event_sender, x.tx_from, x.amount0::text AS amount0, x.amount1::text AS amount1, x.sqrt_price_x96::text AS sqrt_price_x96, x.tick, x.liquidity::text AS liquidity, x.fee`,
    from: '(SELECT f.*, m.from_addr AS tx_from FROM indexer.v_swaps f LEFT JOIN indexer.v_tx_meta m ON m.tx_hash = f.tx_hash) x',
  });
  return {
    data: rows.map((r) => ({ ...placeOf(r), eventSender: String(r['event_sender']), txFrom: str(r['tx_from']), amount0: String(r['amount0']), amount1: String(r['amount1']), sqrtPriceX96: String(r['sqrt_price_x96']), tick: Number(r['tick']), liquidity: String(r['liquidity']), fee: Number(r['fee']) })),
    page,
  };
}

const LIQ_FROM = `(SELECT c.*, CASE WHEN ic.address IS NOT NULL THEN indexer.salt_to_token_id(c.salt)::text END AS token_id,
       (SELECT mp.locker FROM indexer.v_position_mirrors mp
         WHERE ic.address IS NOT NULL AND mp.block_hash = c.block_hash AND mp.tx_hash = c.tx_hash AND mp.pool_id = c.pool_id AND mp.salt = c.salt
         ORDER BY abs(mp.log_index - c.log_index), mp.log_index LIMIT 1) AS locker
  FROM indexer.v_liquidity_changes c
  LEFT JOIN indexer.v_indexed_contracts ic ON ic.role = 'position_manager' AND ic.address = c.event_sender) x`;

export async function poolLiquidity(c: Ctx): Promise<Reply> {
  const poolId = c.p['poolId'] as string;
  await findPool(c.s, poolId);
  const p = new Params();
  const { rows, page } = await keyset(c, {
    route: 'pools.liquidity', filters: { poolId }, p, where: [`x.pool_id = ${p.add(poolId)}`],
    select: `${KEY}, x.event_sender, x.tick_lower, x.tick_upper, x.liquidity_delta::text AS liquidity_delta, x.salt, x.token_id, x.locker`, from: LIQ_FROM,
  });
  return {
    data: rows.map((r) => ({ ...placeOf(r), eventSender: String(r['event_sender']), tickLower: Number(r['tick_lower']), tickUpper: Number(r['tick_upper']), liquidityDelta: String(r['liquidity_delta']), salt: String(r['salt']), tokenId: str(r['token_id']), locker: str(r['locker']) })),
    page,
  };
}

const GUARD_METHOD = {
  blockedSwaps: 'unavailable: blocked swaps revert in the hook, so they emit no event and cannot be indexed',
  deviationBps: 'unavailable: the deviation of a swap is not an event field and is not recomputed here',
  latestRound: 'the newest oracle round emitted by the pool oracle up to the as-of block; ageSeconds is measured at the as-of block time',
};

export async function poolGuard(c: Ctx): Promise<Reply> {
  const { s } = c;
  const poolId = c.p['poolId'] as string;
  const pool = await findPool(s, poolId);
  if (pool['hooked'] !== true || pool['oracle'] === null) throw new ApiError('UNSUPPORTED_POOL', 'this pool has no TradeGuard hook');
  const asOf = s.requireAsOf();
  const upTo = asOf.height.toString();
  const round = (await s.q(
    `SELECT height::text AS height, block_hash, answer::text AS answer, decimals, updated_at::text AS updated_at FROM indexer.v_oracle_rounds
      WHERE emitter = $1 AND height <= $2::bigint ORDER BY height DESC, tx_index DESC, log_index DESC LIMIT 1`, [pool['oracle'], upTo]))[0];
  const now = Number((await s.q('SELECT block_time::text AS t FROM indexer.v_blocks WHERE hash = $1', [asOf.hash]))[0]?.['t']);
  const maxAgeS = Number(pool['max_age_s']);
  const fees = await s.q('SELECT fee, count(*)::text AS n FROM indexer.v_swaps WHERE pool_id = $1 AND height <= $2::bigint GROUP BY fee ORDER BY fee', [poolId, upTo]);
  const age = round === undefined ? null : now - Number(round['updated_at']);
  return {
    data: {
      poolId, oracle: String(pool['oracle']), maxAgeS, maxDevBps: Number(pool['max_dev_bps']),
      latestRound: round === undefined || age === null ? null : { answer: String(round['answer']), decimals: Number(round['decimals']), updatedAt: Number(round['updated_at']), ageSeconds: age, stale: age > maxAgeS, block: blockOf(round) },
      feeDistribution: fees.map((f) => ({ fee: Number(f['fee']), swapCount: String(f['n']) })),
      blockedSwaps: 'unavailable', deviationBps: 'unavailable',
    },
    methodology: GUARD_METHOD,
  };
}
