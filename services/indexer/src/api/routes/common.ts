/**
 * Shared pieces of the route handlers: the context a handler gets, the SQL parameter list, value conversions (numeric/bigint come
 * from pg as strings and stay strings in JSON; small integers become numbers), the keyset page and the "not found vs incomplete" rule.
 * Every statement is a constant string; every value travels as a bind parameter; ORDER BY comes from the code, never from the request.
 */
import { decodeCursor, encodeCursor, scopeDigest } from '../cursor.ts';
import { ApiError } from '../errors.ts';
import type { Row, Snapshot } from '../db.ts';
import type { Parsed } from '../validate.ts';
import { nsScope, type NsScope } from './ns.ts';

export type RouterConfig = { windowW: number; confirmations: bigint; onInternal?: (e: unknown) => void };
export type Page = { limit: number; nextCursor: string | null };
export type Reply = { data: unknown; page?: Page; methodology?: Record<string, unknown> };
export type Ctx = { s: Snapshot; cfg: RouterConfig; q: Parsed; p: Record<string, string | bigint> };
export type Handler = (c: Ctx) => Promise<Reply>;

/** the ordered bind parameters of one statement: add() returns the placeholder text */
export class Params {
  readonly values: unknown[] = [];
  add(v: unknown, cast = ''): string {
    this.values.push(v);
    return `$${this.values.length}${cast}`;
  }
}

/** the namespace this request serves, for one statement's parameter list: every view a route reads goes through it (ns.ts) */
export const served = (s: Snapshot, p: Params): NsScope => nsScope(s.row.ns, p);

export const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
export const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
export type Block = { number: string; hash: string };
export const blockOf = (r: Row, withTime = false): Block | (Block & { time: number }) => {
  const b = { number: String(r['height']), hash: String(r['block_hash']) };
  return withTime ? { ...b, time: Number(r['block_time']) } : b;
};
/** the position of an event inside its block, the same four fields on every event item */
export const placeOf = (r: Row) => ({ block: blockOf(r, true), txHash: String(r['tx_hash']), txIndex: Number(r['tx_index']), logIndex: Number(r['log_index']) });
/** the columns every keyset query must select under these names */
export const KEY = 'x.height::text AS height, x.tx_index, x.log_index, x.block_hash, x.block_time::text AS block_time, x.tx_hash';

export type KeysetOpts = {
  route: string;
  filters: Record<string, string | number | bigint | undefined>;
  select: string;
  from: string;
  where: string[];
  p: Params;
};

/** newest-first page over (height, tx_index, log_index); `limit`+1 rows are read to know whether another page exists */
export async function keyset(c: Ctx, o: KeysetOpts): Promise<{ rows: Row[]; page: Page }> {
  const s = c.s;
  const p = o.p;
  const limit = Number(c.q['limit']);
  const asOf = s.requireAsOf();
  let bound = { height: asOf.height.toString(), hash: asOf.hash };
  const where = [...o.where];
  if (typeof c.q['cursor'] === 'string') {
    const b = decodeCursor(c.q['cursor'], { ns: String(s.row.ns), scope: scopeDigest(o.route, o.filters) });
    await s.checkCursor(b);
    bound = { height: b.asOfHeight, hash: b.asOfHash };
    where.push(`(x.height, x.tx_index, x.log_index) < (${p.add(b.last[0], '::bigint')}, ${p.add(b.last[1], '::integer')}, ${p.add(b.last[2], '::integer')})`);
  }
  where.push(`x.height <= ${p.add(bound.height, '::bigint')}`);
  const sql = `SELECT ${o.select} FROM ${o.from} WHERE ${where.join(' AND ')} ORDER BY x.height DESC, x.tx_index DESC, x.log_index DESC LIMIT ${p.add(limit + 1, '::integer')}`;
  const rows = await s.q(sql, p.values);
  const more = rows.length > limit;
  const kept = more ? rows.slice(0, limit) : rows;
  const last = kept[kept.length - 1];
  const nextCursor = more && last !== undefined
    ? encodeCursor({ v: 1, ns: String(s.row.ns), scopeDigest: scopeDigest(o.route, o.filters), rev: s.row.datasetRevision, asOfHeight: bound.height, asOfHash: bound.hash, last: [Number(last['height']), Number(last['tx_index']), Number(last['log_index'])] })
    : null;
  return { rows: kept, page: { limit, nextCursor } };
}

/**
 * Nothing matched. NOT_FOUND is a claim about the chain, so it is made only when the index is complete (lag known and 0, the
 * worker alive, the contract that would emit the event tracked); otherwise the answer is the retryable INDEX_INCOMPLETE.
 */
export async function missing(s: Snapshot, role: string, what: string): Promise<never> {
  const p = new Params();
  const tracked = (await s.q(`SELECT 1 FROM ${served(s, p).rel('v_indexed_contracts')} c WHERE c.role = ${p.add(role)} LIMIT 1`, p.values)).length > 0;
  if (s.cls.lagBlocks === '0' && !s.cls.stale && tracked) throw new ApiError('NOT_FOUND', `${what} not found`);
  throw new ApiError('INDEX_INCOMPLETE', `${what} is not in the index (yet): the index is not complete up to the chain head`);
}
