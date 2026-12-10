/** /v1/activity, /v1/tx/:txHash, /v1/sync and /v1/health. */
import { ApiError } from '../errors.ts';
import type { Row } from '../db.ts';
import { KEY, Params, keyset, missing, placeOf, served, str, type Ctx, type Reply } from './common.ts';

const ACTIVITY_COLS = `${KEY}, x.kind, x.pool_id, x.event_sender, x.locker, x.token_id::text AS token_id, x.from_addr, x.to_addr,
  x.amount0::text AS amount0, x.amount1::text AS amount1, x.liquidity_delta::text AS liquidity_delta, x.tx_from`;

export const ROLES = ['eventSender', 'txFrom', 'owner', 'locker'] as const;

function matchRoles(r: Row, a: string): string[] {
  const hit: Record<(typeof ROLES)[number], boolean> = { eventSender: r['event_sender'] === a, txFrom: r['tx_from'] === a, owner: r['from_addr'] === a || r['to_addr'] === a, locker: r['locker'] === a };
  return ROLES.filter((k) => hit[k]);
}

function eventItem(r: Row) {
  return {
    kind: String(r['kind']), ...placeOf(r), poolId: str(r['pool_id']), eventSender: str(r['event_sender']), locker: str(r['locker']), tokenId: str(r['token_id']),
    from: str(r['from_addr']), to: str(r['to_addr']), amount0: str(r['amount0']), amount1: str(r['amount1']), liquidityDelta: str(r['liquidity_delta']), txFrom: str(r['tx_from']),
  };
}

const ROLE_SQL: Record<(typeof ROLES)[number], string> = {
  eventSender: 'x.event_sender = ADDR', txFrom: 'x.tx_from = ADDR', owner: '(x.from_addr = ADDR OR x.to_addr = ADDR)', locker: 'x.locker = ADDR',
};

export async function activity(c: Ctx): Promise<Reply> {
  const address = c.q['address'] as string | undefined;
  const role = c.q['role'] as (typeof ROLES)[number] | undefined;
  if (role !== undefined && address === undefined) throw new ApiError('INVALID_INPUT', 'role needs an address', { field: 'address', reason: 'required' });
  const p = new Params();
  const where: string[] = [];
  if (address !== undefined) {
    const a = p.add(address, '::text');
    where.push(`(${(role === undefined ? ROLES : [role]).map((k) => ROLE_SQL[k].replaceAll('ADDR', a)).join(' OR ')})`);
  }
  // the served namespace only (ns.ts, FB4-N1): v_activity holds the events of every active chain
  const { rows, page } = await keyset(c, { route: 'activity', filters: { address, role }, p, where, select: ACTIVITY_COLS, from: `${served(c.s, p).rel('v_activity')} x` });
  const data = rows.map((r) => (address === undefined ? eventItem(r) : { ...eventItem(r), matchRoles: matchRoles(r, address) }));
  return { data, page, methodology: { matchRoles: 'why the row matched the address: eventSender (the contract-visible sender), txFrom (paid for the transaction), owner (side of an NFT transfer), locker (PositionManager mirror)' } };
}

const TX_EVENT_LIMIT = 1000;

export async function txRoute(c: Ctx): Promise<Reply> {
  const { s } = c;
  const hash = c.p['txHash'] as string;
  const upTo = s.requireAsOf().height.toString();
  // a tx hash can exist on another chain too: events and meta come from the served namespace only (ns.ts, FB4-N1)
  const ep = new Params();
  const events = await s.q(
    `SELECT ${ACTIVITY_COLS} FROM ${served(s, ep).rel('v_activity')} x WHERE x.tx_hash = ${ep.add(hash)} AND x.height <= ${ep.add(upTo, '::bigint')} ORDER BY x.height, x.tx_index, x.log_index LIMIT ${TX_EVENT_LIMIT}`, ep.values);
  const mp = new Params();
  const meta = (await s.q(`SELECT m.from_addr, m.to_addr FROM ${served(s, mp).rel('v_tx_meta')} m WHERE m.tx_hash = ${mp.add(hash)}`, mp.values))[0];
  if (events.length === 0 && meta === undefined) return missing(s, 'pool_manager', 'the transaction');
  return { data: { txHash: hash, txFrom: str(meta?.['from_addr']), txTo: str(meta?.['to_addr']), events: events.map(eventItem) }, methodology: { events: 'the canonical indexed events of this transaction in log order (oldest first); events of other contracts are not indexed' } };
}

export async function syncRoute(c: Ctx): Promise<Reply> {
  const { s, cfg } = c;
  const r = s.row;
  return {
    data: {
      status: s.cls.syncStatus, workerStatus: r.status, observedHead: r.observedHead === null ? null : { number: r.observedHead, hash: r.observedHeadHash },
      target: s.cls.target, indexedThrough: s.asOf === null ? null : { number: s.asOf.height.toString(), hash: s.asOf.hash }, lagBlocks: s.cls.lagBlocks, lagUnknownReason: s.cls.lagUnknownReason,
      confirmations: cfg.confirmations.toString(), window: cfg.windowW, datasetRevision: r.datasetRevision, lastErrorClass: r.lastErrorClass,
    },
  };
}

/** the snapshot opened, so the database answers and the role can read; the worker's state is reported, not judged */
export async function healthRoute(c: Ctx): Promise<Reply> {
  return { data: { status: 'ok', database: 'up', worker: c.s.cls.syncStatus } };
}
