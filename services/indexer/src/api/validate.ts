/**
 * ONE place where request input becomes a typed value. Every function either returns a canonical value or throws
 * ApiError('INVALID_INPUT') with a FIXED message and details {field, reason}: the offending text is never echoed back.
 * Nothing here touches SQL; routes pass the results as bind parameters and pick column/sort names from their own allowlists.
 */
import { ApiError } from './errors.ts';
import { MAX_CURSOR_CHARS } from './cursor.ts';

export const MAX_QUERY_BYTES = 2048;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
export const MAX_WINDOW_SECONDS = 31 * 86_400;


const invalid = (field: string, reason: string, message: string): never => {
  throw new ApiError('INVALID_INPUT', message, { field, reason });
};
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH32 = /^0x[0-9a-fA-F]{64}$/;
const UINT = /^[0-9]{1,78}$/;
const LIMIT = /^[0-9]{1,3}$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
const DEPLOYMENT = /^d-[0-9a-f]{8}$/;
const CURSOR_CHARS = /^[A-Za-z0-9_-]+$/;

export const parseAddress = (v: string, field: string): string => (ADDRESS.test(v) ? v.toLowerCase() : invalid(field, 'format', 'must be 0x followed by 40 hex characters'));
export const parseHash32 = (v: string, field: string): string => (HASH32.test(v) ? v.toLowerCase() : invalid(field, 'format', 'must be 0x followed by 64 hex characters'));

export function parseUint(v: string, field: string, max: bigint): bigint {
  if (!UINT.test(v)) return invalid(field, 'format', 'must be a decimal integer (digits only)');
  const n = BigInt(v);
  return n <= max ? n : invalid(field, 'out_of_range', 'is outside the allowed range');
}

export function parseLimit(v: string | undefined): number {
  if (v === undefined) return DEFAULT_LIMIT;
  const n = LIMIT.test(v) ? Number(v) : 0;
  return n >= 1 && n <= MAX_LIMIT ? n : invalid('limit', 'out_of_range', `must be an integer from 1 to ${MAX_LIMIT}`);
}

export function parseEnum<T extends string>(v: string, field: string, values: readonly T[]): T {
  const hit = values.find((x) => x === v);
  return hit !== undefined ? hit : invalid(field, 'not_allowed', 'is not one of the allowed values');
}

const daysIn = (y: number, m: number): number => (m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

/** ISO 8601 with an explicit zone -> whole epoch seconds (fraction truncated); years 1970..2100 */
export function parseIso(v: string, field: string): number {
  const m = ISO.exec(v);
  if (m === null) return invalid(field, 'format', 'must be an ISO 8601 date-time with a zone, e.g. 2026-11-25T10:00:00Z');
  const [y, mo, d, h, mi, s] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])] as [number, number, number, number, number, number];
  const zone = m[7] as string;
  const off = zone === 'Z' ? [0, 0] : [Number(zone.slice(1, 3)), Number(zone.slice(4, 6))];
  const okRange = y >= 1970 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo) && h <= 23 && mi <= 59 && s <= 59 && (off[0] as number) <= 14 && (off[1] as number) <= 59;
  if (!okRange) return invalid(field, 'range', 'is not a valid date-time');
  const sign = zone.startsWith('-') ? -1 : 1;
  const at = Date.UTC(y, mo - 1, d, h, mi, s) / 1000 - sign * ((off[0] as number) * 3600 + (off[1] as number) * 60);
  return at >= 0 ? at : invalid(field, 'range', 'is not a valid date-time');
}

export function parseWindow(from: number | undefined, to: number | undefined): void {
  if (from === undefined || to === undefined) return;
  if (to < from) invalid('to', 'window_reversed', 'must not be before from');
  if (to - from > MAX_WINDOW_SECONDS) invalid('to', 'window_too_long', 'the window may span at most 31 days');
}

export type FieldRule =
  | { type: 'address' | 'hash32' | 'iso' | 'limit' | 'cursor' | 'deploymentId'; required?: boolean }
  | { type: 'uint'; max: bigint; required?: boolean }
  | { type: 'enum'; values: readonly string[]; required?: boolean };
export type QuerySpec = Record<string, FieldRule>;
export type Parsed = Record<string, string | number | bigint | undefined>;

function parseField(name: string, rule: FieldRule, raw: string | undefined): string | number | bigint | undefined {
  if (rule.type === 'limit') return parseLimit(raw);
  if (raw === undefined) return rule.required === true ? invalid(name, 'required', 'is required') : undefined;
  switch (rule.type) {
    case 'address': return parseAddress(raw, name);
    case 'hash32': return parseHash32(raw, name);
    case 'uint': return parseUint(raw, name, rule.max);
    case 'enum': return parseEnum(raw, name, rule.values);
    case 'iso': return parseIso(raw, name);
    case 'deploymentId': return DEPLOYMENT.test(raw) ? raw : invalid(name, 'format', 'is not a deployment id');
    case 'cursor': return raw.length <= MAX_CURSOR_CHARS && CURSOR_CHARS.test(raw) ? raw : invalid(name, 'format', 'is not a valid cursor');
  }
}

/** `raw` is the query string without the leading '?'. Unknown or repeated parameters are refused; `limit` always has a value. */
export function parseQuery(raw: string, spec: QuerySpec): Parsed {
  if (raw.length > MAX_QUERY_BYTES) invalid('query', 'too_long', 'the query string is too long');
  const seen = new Map<string, string>();
  for (const [k, v] of new URLSearchParams(raw)) {
    if (!Object.hasOwn(spec, k)) invalid('query', 'unknown_parameter', 'unknown query parameter');
    if (seen.has(k)) invalid(k, 'repeated', 'must be given at most once');
    seen.set(k, v);
  }
  const out: Parsed = {};
  for (const [name, rule] of Object.entries(spec)) {
    const v = parseField(name, rule, seen.get(name));
    if (v !== undefined) out[name] = v;
  }
  return out;
}
