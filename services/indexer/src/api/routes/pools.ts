/** /v1/pools, /v1/pools/:poolId and its swaps, liquidity and guard. Everything is bounded by the as-of height of the snapshot. */
import { ApiError } from '../errors.ts';
import type { Row, Snapshot } from '../db.ts';
import { KEY, Params, blockOf, keyset, missing, num, placeOf, served, str, type Ctx, type Reply } from './common.ts';
import type { NsScope } from './ns.ts';
import { parseWindow } from '../validate.ts';

// every view is read in the served namespace only (ns.ts, FB4-N1): another active chain may hold the same pool ids
const poolFrom = (n: NsScope): string => `(SELECT p.pool_id, p.currency0, p.currency1, p.fee, p.tick_spacing, p.hooks, p.oracle, p.max_dev_bps, p.max_age_s, p.hooked,
       i.height, i.tx_index, i.log_index, i.block_hash, i.block_time, i.tx_hash
  FROM ${n.rel('v_pools')} p JOIN ${n.rel('v_pool_inits')} i ON i.pool_id = p.pool_id) x`;
const POOL_COLS = `${KEY}, x.pool_id, x.currency0, x.currency1, x.fee, x.tick_spacing, x.hooks, x.oracle, x.max_dev_bps, x.max_age_s, x.hooked`;

const poolItem = (r: Row) => ({
  poolId: String(r['pool_id']), currency0: String(r['currency0']), currency1: String(r['currency1']), fee: Number(r['fee']), tickSpacing: Number(r['tick_spacing']),
  hooks: String(r['hooks']), hooked: r['hooked'] === true, oracle: str(r['oracle']), maxDevBps: num(r['max_dev_bps']), maxAgeS: num(r['max_age_s']), initializedAt: blockOf(r),
});

async function findPool(s: Snapshot, poolId: string): Promise<Row> {
  const p = new Params();
  const from = poolFrom(served(s, p));
  const hit = (await s.q(`SELECT ${POOL_COLS} FROM ${from} WHERE x.pool_id = ${p.add(poolId)} AND x.height <= ${p.add(s.requireAsOf().height.toString(), '::bigint')}`, p.values))[0];
  return hit ?? missing(s, 'pool_manager', 'the pool');
}

export async function listPools(c: Ctx): Promise<Reply> {
  const p = new Params();
  const { rows, page } = await keyset(c, { route: 'pools', filters: {}, select: POOL_COLS, from: poolFrom(served(c.s, p)), where: [], p });
  return { data: rows.map(poolItem), page };
}

const VOLUME_METHOD = { volume: 'gross sum of absolute swap amounts per currency over the canonical swaps up to the as-of block, grouped by UTC day; not a USD value, not TVL, not APY' };

export async function poolDetail(c: Ctx): Promise<Reply> {
  const { s } = c;
  const poolId = c.p['poolId'] as string;
  const pool = await findPool(s, poolId);
  const upTo = s.requireAsOf().height.toString();
  const sp = new Params();
  const sn = served(s, sp);
  const [sPool, sUpTo] = [sp.add(poolId), sp.add(upTo, '::bigint')];
  const state = (await s.q(
    `SELECT u.source, u.sqrt_price_x96::text AS sqrt_price_x96, u.tick, u.liquidity::text AS liquidity, u.height::text AS height, u.block_hash, u.log_index FROM (
       SELECT 'swap' AS source, w.sqrt_price_x96, w.tick, w.liquidity, w.height, w.tx_index, w.log_index, w.block_hash FROM ${sn.rel('v_swaps')} w WHERE w.pool_id = ${sPool} AND w.height <= ${sUpTo}
       UNION ALL
       SELECT 'initialize', i.sqrt_price_x96, i.tick, NULL::numeric, i.height, i.tx_index, i.log_index, i.block_hash FROM ${sn.rel('v_pool_inits')} i WHERE i.pool_id = ${sPool} AND i.height <= ${sUpTo}
     ) u ORDER BY u.height DESC, u.tx_index DESC, u.log_index DESC LIMIT 1`, sp.values))[0];
  const tp = new Params();
  const tn = served(s, tp);
  const total = (await s.q(
    `SELECT count(*)::text AS n, COALESCE(sum(abs(w.amount0)), 0)::text AS v0, COALESCE(sum(abs(w.amount1)), 0)::text AS v1 FROM ${tn.rel('v_swaps')} w
      WHERE w.pool_id = ${tp.add(poolId)} AND w.height <= ${tp.add(upTo, '::bigint')}`, tp.values))[0] as Row;
  const dp = new Params();
  const dn = served(s, dp);
  const days = await s.q(
    `SELECT d.day::text AS day, count(*)::text AS n, sum(abs(d.amount0))::text AS v0, sum(abs(d.amount1))::text AS v1
       FROM (SELECT w.block_time - w.block_time % 86400 AS day, w.amount0, w.amount1 FROM ${dn.rel('v_swaps')} w WHERE w.pool_id = ${dp.add(poolId)} AND w.height <= ${dp.add(upTo, '::bigint')}) d
      GROUP BY d.day ORDER BY d.day DESC LIMIT 31`, dp.values);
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
  const n = served(c.s, p);
  const where = [`x.pool_id = ${p.add(poolId)}`];
  if (from !== undefined) where.push(`x.block_time >= ${p.add(from, '::bigint')}`);
  if (to !== undefined) where.push(`x.block_time <= ${p.add(to, '::bigint')}`);
  const { rows, page } = await keyset(c, {
    route: 'pools.swaps', filters: { poolId, fromTime: from, toTime: to }, p, where,
    select: `${KEY}, x.event_sender, x.tx_from, x.amount0::text AS amount0, x.amount1::text AS amount1, x.sqrt_price_x96::text AS sqrt_price_x96, x.tick, x.liquidity::text AS liquidity, x.fee`,
    from: `(SELECT f.*, m.from_addr AS tx_from FROM ${n.rel('v_swaps')} f LEFT JOIN ${n.rel('v_tx_meta')} m ON m.tx_hash = f.tx_hash) x`,
  });
  return {
    data: rows.map((r) => ({ ...placeOf(r), eventSender: String(r['event_sender']), txFrom: str(r['tx_from']), amount0: String(r['amount0']), amount1: String(r['amount1']), sqrtPriceX96: String(r['sqrt_price_x96']), tick: Number(r['tick']), liquidity: String(r['liquidity']), fee: Number(r['fee']) })),
    page,
  };
}

const liqFrom = (n: NsScope): string => `(SELECT c.*, CASE WHEN ic.address IS NOT NULL THEN indexer.salt_to_token_id(c.salt)::text END AS token_id,
       (SELECT mp.locker FROM ${n.rel('v_position_mirrors')} mp
         WHERE ic.address IS NOT NULL AND mp.block_hash = c.block_hash AND mp.tx_hash = c.tx_hash AND mp.pool_id = c.pool_id AND mp.salt = c.salt
         ORDER BY abs(mp.log_index - c.log_index), mp.log_index LIMIT 1) AS locker
  FROM ${n.rel('v_liquidity_changes')} c
  LEFT ${n.pmJoin('c', 'event_sender')}) x`;

export async function poolLiquidity(c: Ctx): Promise<Reply> {
  const poolId = c.p['poolId'] as string;
  await findPool(c.s, poolId);
  const p = new Params();
  const { rows, page } = await keyset(c, {
    route: 'pools.liquidity', filters: { poolId }, p, where: [`x.pool_id = ${p.add(poolId)}`],
    select: `${KEY}, x.event_sender, x.tick_lower, x.tick_upper, x.liquidity_delta::text AS liquidity_delta, x.salt, x.token_id, x.locker`, from: liqFrom(served(c.s, p)),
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
  const rp = new Params();
  const round = (await s.q(
    `SELECT r.height::text AS height, r.block_hash, r.answer::text AS answer, r.decimals, r.updated_at::text AS updated_at FROM ${served(s, rp).rel('v_oracle_rounds')} r
      WHERE r.emitter = ${rp.add(pool['oracle'])} AND r.height <= ${rp.add(upTo, '::bigint')} ORDER BY r.height DESC, r.tx_index DESC, r.log_index DESC LIMIT 1`, rp.values))[0];
  const bp = new Params();
  const now = Number((await s.q(`SELECT b.block_time::text AS t FROM ${served(s, bp).rel('v_blocks')} b WHERE b.hash = ${bp.add(asOf.hash)}`, bp.values))[0]?.['t']);
  const maxAgeS = Number(pool['max_age_s']);
  const fp = new Params();
  const fees = await s.q(`SELECT w.fee, count(*)::text AS n FROM ${served(s, fp).rel('v_swaps')} w WHERE w.pool_id = ${fp.add(poolId)} AND w.height <= ${fp.add(upTo, '::bigint')} GROUP BY w.fee ORDER BY w.fee`, fp.values);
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
