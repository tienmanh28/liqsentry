/**
 * /v1/positions, /v1/positions/:tokenId and its history. A position is a PositionManager NFT: owner = the `to` of its latest Transfer,
 * liquidity = the sum of the ModifyLiquidity events SENT BY the PositionManager with that salt. These are CANDIDATES for the owner:
 * the chain is the authority (requiresChainRevalidation), so the UI re-reads ownerOf / getPositionInfo before it acts.
 */
import { decodeCursor, encodeCursor, scopeDigest } from '../cursor.ts';
import type { Row } from '../db.ts';
import { KEY, Params, keyset, missing, num, placeOf, str, type Ctx, type Reply } from './common.ts';

const POSITION_COLS = 'x.token_id::text AS token_id, x.pool_id, x.tick_lower, x.tick_upper, x.liquidity::text AS liquidity, x.owner, x.burned, x.last_height::text AS last_height';

const positionItem = (r: Row) => ({
  tokenId: String(r['token_id']), poolId: str(r['pool_id']), tickLower: num(r['tick_lower']), tickUpper: num(r['tick_upper']), liquidity: str(r['liquidity']),
  owner: str(r['owner']), burned: r['burned'] === true, lastBlock: str(r['last_height']), requiresChainRevalidation: true,
});

const POSITION_METHOD = { positions: 'candidates from the indexed PositionManager events (owner = latest Transfer, liquidity = PositionManager-sent ModifyLiquidity deltas); confirm on chain before acting' };

/** by token id, newest token first; the cursor carries the last token id as a number (PositionManager ids count up from 1) */
export async function listPositions(c: Ctx): Promise<Reply> {
  const { s } = c;
  const owner = c.q['owner'] as string;
  const limit = Number(c.q['limit']);
  const asOf = s.requireAsOf();
  const digest = scopeDigest('positions', { owner });
  const p = new Params();
  const where = [`x.owner = ${p.add(owner)}`];
  let bound = { height: asOf.height.toString(), hash: asOf.hash };
  if (typeof c.q['cursor'] === 'string') {
    const b = decodeCursor(c.q['cursor'], { ns: String(s.row.ns), scope: digest });
    await s.checkCursor(b);
    bound = { height: b.asOfHeight, hash: b.asOfHash };
    where.push(`x.token_id < ${p.add(b.last[0], '::numeric')}`);
  }
  const rows = await s.q(`SELECT ${POSITION_COLS} FROM indexer.v_positions x WHERE ${where.join(' AND ')} ORDER BY x.token_id DESC LIMIT ${p.add(limit + 1, '::integer')}`, p.values);
  const kept = rows.slice(0, limit);
  const last = kept[kept.length - 1];
  let nextCursor: string | null = null;
  if (rows.length > limit && last !== undefined) {
    const id = Number(last['token_id']);
    if (!Number.isSafeInteger(id)) throw new Error('token id beyond the cursor range');
    nextCursor = encodeCursor({ v: 1, ns: String(s.row.ns), scopeDigest: digest, rev: s.row.datasetRevision, asOfHeight: bound.height, asOfHash: bound.hash, last: [id, 0, 0] });
  }
  return { data: kept.map(positionItem), page: { limit, nextCursor }, methodology: POSITION_METHOD };
}

async function findPosition(c: Ctx): Promise<Row> {
  const hit = (await c.s.q(`SELECT ${POSITION_COLS} FROM indexer.v_positions x WHERE x.token_id = $1::numeric`, [(c.p['tokenId'] as bigint).toString()]))[0];
  return hit ?? missing(c.s, 'position_manager', 'the position');
}

export async function positionDetail(c: Ctx): Promise<Reply> {
  return { data: positionItem(await findPosition(c)), methodology: POSITION_METHOD };
}

const PM_JOIN = "JOIN indexer.v_indexed_contracts ic ON ic.role = 'position_manager' AND ic.address = ";

export async function positionHistory(c: Ctx): Promise<Reply> {
  await findPosition(c);
  const token = (c.p['tokenId'] as bigint).toString();
  const p = new Params();
  const tok = p.add(token, '::numeric');
  const from = `(
    SELECT 'transfer' AS kind, t.height, t.tx_index, t.log_index, t.block_hash, t.block_time, t.tx_hash, t.from_addr::text AS from_addr, t.to_addr::text AS to_addr,
           NULL::integer AS tick_lower, NULL::integer AS tick_upper, NULL::numeric AS liquidity_delta
      FROM indexer.v_nft_transfers t ${PM_JOIN}t.emitter WHERE t.token_id = ${tok}
    UNION ALL
    SELECT 'modify_liquidity', m.height, m.tx_index, m.log_index, m.block_hash, m.block_time, m.tx_hash, NULL::text, NULL::text, m.tick_lower, m.tick_upper, m.liquidity_delta
      FROM indexer.v_liquidity_changes m ${PM_JOIN}m.event_sender WHERE indexer.salt_to_token_id(m.salt) = ${tok}
  ) x`;
  const ownerAt = `(SELECT o.to_addr FROM indexer.v_nft_transfers o ${PM_JOIN}o.emitter
      WHERE o.token_id = ${tok} AND (o.height, o.tx_index, o.log_index) <= (x.height, x.tx_index, x.log_index)
      ORDER BY o.height DESC, o.tx_index DESC, o.log_index DESC LIMIT 1) AS owner_at`;
  const { rows, page } = await keyset(c, {
    route: 'positions.history', filters: { tokenId: token }, p, where: [], from,
    select: `${KEY}, x.kind, x.from_addr, x.to_addr, x.tick_lower, x.tick_upper, x.liquidity_delta::text AS liquidity_delta, ${ownerAt}`,
  });
  const data = rows.map((r) => r['kind'] === 'transfer'
    ? { kind: 'transfer', ...placeOf(r), from: String(r['from_addr']), to: String(r['to_addr']), ownerAtEvent: str(r['owner_at']) }
    : { kind: 'modify_liquidity', ...placeOf(r), tickLower: Number(r['tick_lower']), tickUpper: Number(r['tick_upper']), liquidityDelta: String(r['liquidity_delta']), ownerAtEvent: str(r['owner_at']) });
  return { data, page, methodology: { ownerAtEvent: 'the owner right AFTER the event (a Transfer shows its own recipient); null before the first Transfer' } };
}
