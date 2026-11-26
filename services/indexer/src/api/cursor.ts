/**
 * Keyset cursor: base64url(JSON), at most 512 chars, NO signature. It carries no secret and grants nothing: a forged cursor can only
 * point at a position inside data the caller may read anyway. What it proves is SCOPE: the namespace, the route+filters digest, the
 * dataset revision and the as-of block the first page was read at (STALE_CURSOR is decided by the caller against the live state).
 */
import { createHash } from 'node:crypto';
import { ApiError } from './errors.ts';

export const MAX_CURSOR_CHARS = 512;
export type CursorBody = { v: 1; ns: string; scopeDigest: string; rev: string; asOfHeight: string; asOfHash: string; last: [number, number, number] };

const bad = (): never => {
  throw new ApiError('INVALID_INPUT', 'the cursor is not valid', { field: 'cursor', reason: 'format' });
};
const DEC = /^[0-9]{1,19}$/;
const HASH = /^0x[0-9a-f]{64}$/;
const DIGEST = /^[0-9a-f]{16}$/;
const KEYS = ['asOfHash', 'asOfHeight', 'last', 'ns', 'rev', 'scopeDigest', 'v'];
/**
 * The SQL types the cursor fields are cast to (B2-02): last = (height bigint, tx_index integer, log_index integer); positions put a
 * token id (numeric) in last[0] and zeros after it; asOfHeight is a bigint. A value that does not fit is a 400 here, never a 22003
 * (500) in PostgreSQL. last[0] is a safe integer (< 2^53), which already fits bigint and numeric.
 */
export const INT4_MAX = 2_147_483_647;
export const INT8_MAX = 9_223_372_036_854_775_807n;

/** 16 hex chars of sha256 over the route and its filters (key order does not matter, undefined filters do not count) */
export function scopeDigest(route: string, filters: Record<string, string | number | bigint | undefined>): string {
  const parts = Object.keys(filters).sort().filter((k) => filters[k] !== undefined).map((k) => `${k}=${String(filters[k])}`);
  return createHash('sha256').update(`${route}\n${parts.join('\n')}`).digest('hex').slice(0, 16);
}

export const encodeCursor = (b: CursorBody): string =>
  Buffer.from(JSON.stringify({ v: b.v, ns: b.ns, scopeDigest: b.scopeDigest, rev: b.rev, asOfHeight: b.asOfHeight, asOfHash: b.asOfHash, last: b.last })).toString('base64url');

export function decodeCursor(c: string, expect: { ns: string; scope: string }): CursorBody {
  if (c.length === 0 || c.length > MAX_CURSOR_CHARS || !/^[A-Za-z0-9_-]+$/.test(c)) return bad();
  const bytes = Buffer.from(c, 'base64url');
  if (bytes.toString('base64url') !== c) return bad(); // not the canonical encoding of what it decodes to
  let o: unknown;
  try {
    o = JSON.parse(bytes.toString('utf8'));
  } catch {
    return bad();
  }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return bad();
  const r = o as Record<string, unknown>;
  if (Object.keys(r).sort().join() !== KEYS.join()) return bad();
  const str = (k: string, re: RegExp): string => (typeof r[k] === 'string' && re.test(r[k] as string) ? (r[k] as string) : bad());
  const last = r['last'];
  const ok = Array.isArray(last) && last.length === 3 && last.every((n) => Number.isSafeInteger(n) && (n as number) >= 0)
    && (last[1] as number) <= INT4_MAX && (last[2] as number) <= INT4_MAX;
  if (r['v'] !== 1 || !ok) return bad();
  const body: CursorBody = { v: 1, ns: str('ns', DEC), scopeDigest: str('scopeDigest', DIGEST), rev: str('rev', DEC), asOfHeight: str('asOfHeight', DEC), asOfHash: str('asOfHash', HASH), last: last as [number, number, number] };
  if (BigInt(body.asOfHeight) > INT8_MAX) return bad();
  if (body.ns !== expect.ns || body.scopeDigest !== expect.scope) throw new ApiError('CURSOR_SCOPE_MISMATCH', 'the cursor belongs to another namespace or another query', { field: 'cursor', reason: 'scope' });
  return body;
}
