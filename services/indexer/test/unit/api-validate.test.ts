/** P6 G5: every API input goes through src/api/validate.ts. Concrete cases first, then a fixed-seed fuzz. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../../src/api/errors.ts';
import { MAX_QUERY_BYTES, parseAddress, parseEnum, parseHash32, parseIso, parseLimit, parseQuery, parseUint, parseWindow, type QuerySpec } from '../../src/api/validate.ts';

const A = '0x' + 'aB'.repeat(20);
const H = '0x' + 'Cd'.repeat(32);
const bad = (f: () => unknown, field: string, reason?: string) => {
  assert.throws(f, (e: unknown) => {
    assert.ok(e instanceof ApiError, `ApiError, got ${String(e)}`);
    assert.equal(e.code, 'INVALID_INPUT');
    assert.equal(e.details?.field, field);
    if (reason !== undefined) assert.equal(e.details?.reason, reason);
    return true;
  });
};

test('address: 0x + 40 hex, any case in, lowercase out', () => {
  assert.equal(parseAddress(A, 'address'), A.toLowerCase());
  for (const v of ['', '0x', A.slice(0, -1), A + '0', A.replace('0x', '0X'), '0x' + 'g'.repeat(40), ` ${A}`, `${A}\n`, A.slice(2), '0x' + 'a'.repeat(64)]) bad(() => parseAddress(v, 'address'), 'address');
});

test('hash32: 0x + 64 hex, lowercase out; an address is not a hash', () => {
  assert.equal(parseHash32(H, 'txHash'), H.toLowerCase());
  for (const v of ['', H.slice(0, -1), H + '0', A, '0x' + 'z'.repeat(64)]) bad(() => parseHash32(v, 'txHash'), 'txHash');
});

test('uint: decimal digits only, 1..78 of them, within the domain maximum', () => {
  assert.equal(parseUint('0', 'tokenId', 2n ** 256n - 1n), 0n);
  assert.equal(parseUint('00042', 'tokenId', 2n ** 256n - 1n), 42n);
  assert.equal(parseUint((2n ** 256n - 1n).toString(), 'tokenId', 2n ** 256n - 1n), 2n ** 256n - 1n);
  bad(() => parseUint((2n ** 256n).toString(), 'tokenId', 2n ** 256n - 1n), 'tokenId', 'out_of_range');
  bad(() => parseUint('9'.repeat(79), 'tokenId', 2n ** 256n - 1n), 'tokenId', 'format');
  bad(() => parseUint('32768', 'chainId', 32767n), 'chainId', 'out_of_range');
  for (const v of ['', '-1', '+1', '1.0', '1e3', '0x10', ' 1', '1 ', '١٢٣', '１２３', '1_0']) bad(() => parseUint(v, 'tokenId', 2n ** 256n - 1n), 'tokenId');
});

test('limit: default 25, 1..100, nothing else', () => {
  assert.equal(parseLimit(undefined), 25);
  assert.equal(parseLimit('1'), 1);
  assert.equal(parseLimit('100'), 100);
  for (const v of ['0', '101', '-1', '1.5', '', 'abc', '1000', '００１', '1e1']) bad(() => parseLimit(v), 'limit');
});

test('enum: allowlist, exact (case-sensitive)', () => {
  const roles = ['eventSender', 'txFrom', 'owner', 'locker'] as const;
  assert.equal(parseEnum('owner', 'role', roles), 'owner');
  for (const v of ['Owner', 'OWNER', '', 'owner ', 'any', 'constructor', '__proto__', 'toString']) bad(() => parseEnum(v, 'role', roles), 'role');
});

test('iso time: full ISO 8601 with zone, real calendar dates, epoch seconds out', () => {
  assert.equal(parseIso('2026-11-25T10:00:00Z', 'from'), 1795600800);
  assert.equal(parseIso('2026-11-25T10:00:00.250Z', 'from'), 1795600800);
  assert.equal(parseIso('2026-11-25T17:00:00+07:00', 'from'), 1795600800);
  assert.equal(parseIso('2028-02-29T00:00:00Z', 'from'), Date.UTC(2028, 1, 29) / 1000);
  for (const v of ['2026-11-25', '2026-11-25T10:00:00', '2026-13-01T00:00:00Z', '2026-02-29T00:00:00Z', '2026-11-31T00:00:00Z', '2026-11-25T24:00:00Z', '2026-11-25T10:60:00Z', 'yesterday', '', '1969-12-31T23:59:59Z', '2101-01-01T00:00:00Z', '2026-11-25T10:00:00+25:00', '2026-11-25T10:00:60Z', '2100-02-29T00:00:00Z', '1969-12-31T23:00:00-02:00', '0070-01-01T00:00:00Z', '2026-11-25T10:00:00.1234567890Z']) bad(() => parseIso(v, 'from'), 'from');
  assert.equal(parseIso('2000-02-29T00:00:00Z', 'from'), Date.UTC(2000, 1, 29) / 1000, '2000 is a leap year');
  assert.equal(parseIso('2026-11-25T10:00:00.123456789Z', 'from'), 1795600800);
});

test('window: to after from, at most 31 days; either side may be absent', () => {
  assert.doesNotThrow(() => parseWindow(1000, 1000 + 31 * 86400));
  assert.doesNotThrow(() => parseWindow(1000, 1000), 'an empty window is fine');
  assert.doesNotThrow(() => parseWindow(1000, undefined));
  assert.doesNotThrow(() => parseWindow(undefined, undefined));
  bad(() => parseWindow(1000, 1000 + 31 * 86400 + 1), 'to', 'window_too_long');
  bad(() => parseWindow(2000, 1000), 'to', 'window_reversed');
});

const SPEC: QuerySpec = { chainId: { type: 'uint', max: 2n ** 63n - 1n, required: true }, limit: { type: 'limit' }, role: { type: 'enum', values: ['owner', 'txFrom'] }, address: { type: 'address' } };

test('query: unknown, repeated, over-long and empty-name parameters are refused; required ones must be there', () => {
  assert.deepEqual(parseQuery('chainId=31337&limit=5&address=' + A, SPEC), { chainId: 31337n, limit: 5, address: A.toLowerCase() });
  assert.deepEqual(parseQuery('chainId=1', SPEC), { chainId: 1n, limit: 25 });
  bad(() => parseQuery('chainId=1&evil=1', SPEC), 'query', 'unknown_parameter');
  bad(() => parseQuery('chainId=1&chainId=2', SPEC), 'chainId', 'repeated');
  bad(() => parseQuery('limit=5', SPEC), 'chainId', 'required');
  bad(() => parseQuery('chainId=1&=5', SPEC), 'query', 'unknown_parameter');
  bad(() => parseQuery('chainId=1&' + 'a'.repeat(MAX_QUERY_BYTES), SPEC), 'query', 'too_long');
  bad(() => parseQuery('chainId=1&' + 'a'.repeat(MAX_QUERY_BYTES - 10), SPEC), 'query', 'unknown_parameter'); // exactly 2048 chars: the size check lets it through
  bad(() => parseQuery('chainId=1&role=%FF', SPEC), 'role');
  bad(() => parseQuery('chainId=%0a1', SPEC), 'chainId');
  bad(() => parseQuery('__proto__=1&chainId=1', SPEC), 'query', 'unknown_parameter');
});

test('deploymentId: d- plus exactly 8 lowercase hex', () => {
  const S: QuerySpec = { deploymentId: { type: 'deploymentId' } };
  assert.deepEqual(parseQuery('deploymentId=d-0a1b2c3d', S), { deploymentId: 'd-0a1b2c3d' });
  for (const v of ['d-0a1b2c3', 'd-0a1b2c3d4', 'D-0a1b2c3d', 'd-0A1B2C3D', 'd-0a1b2c3g', '0a1b2c3d', '']) bad(() => parseQuery('deploymentId=' + v, S), 'deploymentId');
});

test('errors never echo the input back (no reflected content, no SQL, no stack)', () => {
  const evil = "'; DROP TABLE swaps; --<script>alert(1)</script>";
  for (const f of [() => parseAddress(evil, 'address'), () => parseHash32(evil, 'txHash'), () => parseUint(evil, 'tokenId', 5n), () => parseLimit(evil), () => parseEnum(evil, 'role', ['a']), () => parseIso(evil, 'from'), () => parseQuery(encodeURIComponent(evil) + '=1', SPEC)]) {
    assert.throws(f, (e: unknown) => {
      const text = JSON.stringify({ m: (e as ApiError).message, d: (e as ApiError).details });
      assert.ok(!/DROP|script|swaps|--/.test(text), text);
      assert.ok(!/\bat \w|\.ts:\d|node_modules/.test(text));
      return true;
    });
  }
});

// ---- fixed-seed fuzz: the validators accept or raise ApiError('INVALID_INPUT'); nothing else, ever ----
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ALPHABET = ['0', '1', '9', 'a', 'f', 'F', 'g', 'x', 'X', '0x', '-', '+', '.', ' ', '\n', '\0', "'", '"', ';', '--', '%', '%00', '\\', '😀', 'é', '١', '１', 'Ⅻ', '‮', ':', 'T', 'Z', '/', '?', '&', '=', '[', ']', '{', '}', '$1', 'OR 1=1', 'UNION SELECT', '__proto__', 'constructor'];
function junk(r: () => number): string {
  const n = Math.floor(r() * (r() < 0.05 ? 400 : 90));
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[Math.floor(r() * ALPHABET.length)];
  return s;
}
const mutate = (r: () => number, ok: string): string => {
  const i = Math.floor(r() * (ok.length + 1));
  const pick = ALPHABET[Math.floor(r() * ALPHABET.length)] ?? '';
  return r() < 0.5 ? ok.slice(0, i) + pick + ok.slice(i) : ok.slice(0, i) + ok.slice(i + 1);
};

test('fuzz (seed 20261125, 20000 inputs per validator): accepted values are canonical, rejections are ApiError INVALID_INPUT', () => {
  const r = rng(20261125);
  const run = (name: string, f: (s: string) => unknown, canon: (v: unknown) => boolean, ok: string) => {
    let accepted = 0;
    for (let i = 0; i < 20_000; i++) {
      const s = i % 3 === 0 ? junk(r) : i % 3 === 1 ? mutate(r, ok) : ok;
      try {
        const v = f(s);
        accepted++;
        assert.ok(canon(v), `${name}: accepted ${JSON.stringify(s)} -> ${String(v)}`);
      } catch (e) {
        assert.ok(e instanceof ApiError && e.code === 'INVALID_INPUT', `${name}: ${JSON.stringify(s).slice(0, 80)} raised ${String(e)}`);
      }
    }
    assert.ok(accepted > 1000 && accepted < 20_000, `${name}: both outcomes exercised (${accepted} accepted)`);
  };
  run('address', (s) => parseAddress(s, 'a'), (v) => /^0x[0-9a-f]{40}$/.test(v as string), A);
  run('hash32', (s) => parseHash32(s, 'h'), (v) => /^0x[0-9a-f]{64}$/.test(v as string), H);
  run('uint', (s) => parseUint(s, 't', 2n ** 256n - 1n), (v) => typeof v === 'bigint' && v >= 0n && v < 2n ** 256n, '12345');
  run('limit', (s) => parseLimit(s), (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100, '50');
  run('enum', (s) => parseEnum(s, 'role', ['owner', 'txFrom']), (v) => v === 'owner' || v === 'txFrom', 'owner');
  run('iso', (s) => parseIso(s, 'from'), (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 4_200_000_000, '2026-11-25T10:00:00Z');
  run('query', (s) => parseQuery(s, SPEC), (v) => (v as { chainId: bigint }).chainId >= 0n, 'chainId=31337&limit=5');
});
