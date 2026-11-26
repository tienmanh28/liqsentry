/**
 * P6 G5: the whole API stack (real HTTP server -> router -> ApiDb as api_reader -> real PostgreSQL) under hostile input and faults:
 * SQL-injection strings, huge / Unicode / empty values in EVERY parameter of EVERY route, forged cursors, concurrent requests,
 * a slow query, a dead database, a handler that fails with a secret in its message, and a scan of every answer for leaked internals.
 */
import assert from 'node:assert/strict';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { ApiDb } from '../../src/api/db.ts';
import { createApiServer, stopServer } from '../../src/api/http.ts';
import { TokenBuckets } from '../../src/api/ratelimit.ts';
import { handleApi } from '../../src/api/router.ts';
import { P1, P2, U2, setSync, tx } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Json } from '../helpers/api-world.ts';

let t: ApiWorld;
const internal: unknown[] = [];
const stops: Array<() => Promise<void>> = [];
before(async () => { t = await bootWorld(); });
after(async () => { for (const s of stops) await s(); await t?.close(); });

type Reply = { status: number; headers: Record<string, string | string[] | undefined>; text: string; json: Json };
const send = (port: number, path: string): Promise<Reply> => new Promise((resolve, reject) => {
  const r = request({ host: '127.0.0.1', port, path, agent: false }, (res) => {
    const parts: Buffer[] = [];
    res.on('data', (d: Buffer) => parts.push(d));
    res.on('end', () => { const text = Buffer.concat(parts).toString('utf8'); resolve({ status: res.statusCode as number, headers: res.headers, text, json: JSON.parse(text) }); });
  });
  r.on('error', reject);
  r.end();
});

async function serve(db: Pick<ApiDb, 'withSnapshot'>, onInternal: (e: unknown) => void = (e) => { internal.push(e); }) {
  const server: Server = createApiServer({
    allowOrigin: 'http://127.0.0.1:5173', limiter: new TokenBuckets({ burst: 100_000, perMinute: 6_000_000 }),
    handle: (path, query, id) => handleApi(db, { windowW: 64, confirmations: 0n, onInternal }, path, query, id),
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  stops.push(() => stopServer(server, 500));
  return { port, get: (p: string) => send(port, p) };
}

const KNOWN = new Set(['INVALID_INPUT', 'SCOPE_MISMATCH', 'CURSOR_SCOPE_MISMATCH', 'UNSUPPORTED_POOL', 'NOT_FOUND', 'STALE_CURSOR', 'URI_TOO_LONG', 'NOT_READY', 'RESYNC_REQUIRED', 'INDEX_INCOMPLETE']);
const PAYLOADS = [
  "' OR 1=1 --", '1; DROP TABLE indexer.swaps; --', '" OR ""="', "'; SELECT pg_sleep(30); --", '%', '%00', '\u0000', '‮‭', '😀'.repeat(40), 'ａｂｃ１２３', 'a'.repeat(5000),
  '', ' ', '0x' + 'g'.repeat(64), '0x' + '0'.repeat(63) + '\n', '../../etc/passwd', '${jndi:ldap://x/a}', '{{7*7}}', '<script>alert(1)</script>', 'null', 'NaN', '-1', '1e5', '9'.repeat(100), '[]', '{}',
];
/** every parameter of every route: [route template, parameter, kind]; the other parameters are valid */
const PATH_SLOTS: Array<[string, string]> = [
  ['/v1/pools/:v', 'poolId'], ['/v1/pools/:v/swaps', 'poolId'], ['/v1/pools/:v/liquidity', 'poolId'], ['/v1/pools/:v/guard', 'poolId'],
  ['/v1/positions/:v', 'tokenId'], ['/v1/positions/:v/history', 'tokenId'], ['/v1/tx/:v', 'txHash'],
];
const QUERY_SLOTS: Array<[string, string]> = [
  ['/v1/pools', 'chainId'], ['/v1/pools', 'deploymentId'], ['/v1/pools', 'limit'], ['/v1/pools', 'cursor'],
  [`/v1/pools/${P1}/swaps`, 'fromTime'], [`/v1/pools/${P1}/swaps`, 'toTime'], [`/v1/pools/${P1}/swaps`, 'limit'], [`/v1/pools/${P1}/liquidity`, 'cursor'],
  ['/v1/positions', 'owner'], ['/v1/positions', 'limit'], ['/v1/positions/7/history', 'cursor'],
  ['/v1/activity', 'address'], ['/v1/activity', 'role'], ['/v1/activity', 'limit'], ['/v1/activity', 'cursor'], ['/v1/sync', 'chainId'], ['/v1/health', 'x'],
];
const baseQuery = (route: string): string => `${SCOPE}${route === '/v1/positions' ? `&owner=${U2}` : ''}${route === '/v1/activity' ? `&address=${U2}&role=owner` : ''}`;

const rowCount = async (): Promise<number> => Number(((await t.owner.query('SELECT (SELECT count(*) FROM indexer.swaps) + (SELECT count(*) FROM indexer.blocks) AS n')).rows[0] as { n: string }).n);

test('hostile values in every parameter of every route: only 400 / 404 / 414 with a known code, never 200 or 500, the value is never echoed, and the data is untouched', async () => {
  const api = await serve(t.open());
  const rowsBefore = await rowCount();
  const seen = new Map<number, number>();
  const check = async (path: string, payload: string, label: string): Promise<void> => {
    const r = await api.get(path);
    seen.set(r.status, (seen.get(r.status) ?? 0) + 1);
    assert.ok([400, 404, 414].includes(r.status), `${label} ${JSON.stringify(payload.slice(0, 30))}: status ${r.status}`);
    assert.ok(KNOWN.has(r.json.error.code), `${label}: code ${String(r.json.error.code)}`);
    assert.equal(r.headers['content-type'], 'application/json; charset=utf-8');
    if (payload.length >= 6) assert.ok(!r.text.includes(payload) && !r.text.includes(encodeURIComponent(payload)), `${label}: the value is echoed back`);
  };
  for (const payload of PAYLOADS) {
    const enc = encodeURIComponent(payload);
    for (const [tpl, name] of PATH_SLOTS) await check(`${tpl.replace(':v', enc)}?${SCOPE}`, payload, `${name} in ${tpl}`);
    for (const [route, name] of QUERY_SLOTS) {
      if (route === '/v1/health' || (route === '/v1/sync' && name !== 'chainId')) continue;
      const rest = baseQuery(route).split('&').filter((kv) => !kv.startsWith(`${name}=`)).join('&');
      await check(`${route}?${rest}&${name}=${enc}`, payload, `${name} in ${route}`);
      // the same value as a raw (not percent-encoded) byte string where it is a legal URL character
      if (/^[\x21-\x7e]+$/.test(payload) && !/[#&+%]/.test(payload)) await check(`${route}?${rest}&${name}=${payload}`, payload, `raw ${name} in ${route}`);
    }
    await check(`/v1/pools?${SCOPE}&${enc}=1`, payload, 'parameter NAME');
  }
  assert.ok((seen.get(400) ?? 0) > 400, `many 400s: ${JSON.stringify([...seen])}`);
  assert.ok(seen.has(414), 'the 5000-character values hit the URL limit');
  assert.deepEqual(internal, [], 'no hostile input reached the INTERNAL path');
  const rowsAfter = await rowCount();
  assert.equal(rowsAfter, rowsBefore, 'nothing was dropped or written');
  assert.equal((await api.get(`/v1/pools/${P1}/swaps?${SCOPE}`)).status, 200, 'and the API still answers');
});

test('a forged cursor, field by field: never 200, never 500 (400 for a malformed, out-of-range (int4 tx/log index, int8 height) or foreign one, 409 for one from another revision), on /swaps and /activity', async () => {
  const api = await serve(t.open());
  const first = await api.get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1`);
  const cursor = first.json.page.nextCursor as string;
  const good = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as Record<string, unknown>;
  const enc = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged: Array<[string, string]> = [['plain text', 'notacursor'], ['empty json', enc({})], ['array', enc([1, 2, 3])], ['null', enc(null)]];
  for (const [k, v] of [['ns', '1 OR 1=1'], ['ns', '999'], ['scopeDigest', '0'.repeat(16)], ['scopeDigest', "'; DROP TABLE x; --"], ['rev', '-1'], ['rev', '99'], ['asOfHeight', '99999999999999999999999'],
    ['asOfHeight', '1; SELECT 1'], ['asOfHash', '0x' + '1'.repeat(64)], ['asOfHash', "' OR ''='"], ['last', [-1, 0, 0]], ['last', ["1 OR 1=1", 0, 0]], ['last', [1e30, 0, 0]], ['last', [1, 2]], ['last', 'x'], ['v', 2], ['extra', 1],
    ['last', [4, 2 ** 31, 0]], ['last', [4, 0, 2 ** 40]], ['last', [4, 2 ** 53 - 1, 0]], ['asOfHeight', '9223372036854775808']] as Array<[string, unknown]>) {
    forged.push([`${k}=${JSON.stringify(v).slice(0, 30)}`, enc({ ...good, [k]: v })]);
  }
  for (const [name, c] of forged) {
    const r = await api.get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${c}`);
    assert.ok([400, 409].includes(r.status), `${name}: ${r.status}`);
  }
  // B2-02: the same int4 overflow on another keyset route (its own scope)
  const act = JSON.parse(Buffer.from((await api.get(`/v1/activity?${SCOPE}&limit=1`)).json.page.nextCursor as string, 'base64url').toString()) as Record<string, unknown>;
  for (const last of [[4, 2 ** 31, 0], [4, 0, 2 ** 31], [4, 2 ** 53 - 1, 0]]) {
    const r = await api.get(`/v1/activity?${SCOPE}&limit=1&cursor=${enc({ ...act, last })}`);
    assert.deepEqual([r.status, r.json.error?.code], [400, 'INVALID_INPUT'], `activity last=${JSON.stringify(last)}`);
  }
  const lost = await api.get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${enc({ ...good, last: [0, 0, 0] })}`);
  assert.equal(lost.status, 200, 'a well-formed cursor of this scope just continues (here: nothing older than height 0)');
  assert.deepEqual(lost.json.data, []);
  await setSync(t.owner, t.w.ns, { height: 6, rev: 4, observed: 6 });
  const stale = await api.get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${cursor}`);
  assert.deepEqual([stale.status, stale.json.error.code, stale.json.error.retryable], [409, 'STALE_CURSOR', false], 'the dataset revision moved between two pages');
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3, observed: 6 });
  assert.equal((await api.get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${cursor}`)).status, 200);
  assert.deepEqual(internal, []);
});

test('concurrency: 60 requests at once over all routes give the same answers as one at a time (data and as-of), none fails', async () => {
  const api = await serve(t.open({ poolSize: 5 }));
  const paths = [`/v1/pools?${SCOPE}`, `/v1/pools/${P1}?${SCOPE}`, `/v1/pools/${P1}/swaps?${SCOPE}`, `/v1/pools/${P2}/guard?${SCOPE}`, `/v1/positions?${SCOPE}&owner=${U2}`,
    `/v1/positions/7/history?${SCOPE}`, `/v1/activity?${SCOPE}&limit=3`, `/v1/tx/${tx(3)}?${SCOPE}`, '/v1/sync', '/v1/health'];
  const strip = (r: Reply) => ({ status: r.status, data: r.json.data, asOf: r.json.meta.asOf, rev: r.json.meta.datasetRevision });
  const alone = new Map<string, unknown>();
  for (const p of paths) alone.set(p, strip(await api.get(p)));
  const all = await Promise.all(Array.from({ length: 60 }, (_, i) => api.get(paths[i % paths.length] as string).then((r) => [paths[i % paths.length] as string, r] as const)));
  for (const [p, r] of all) assert.deepEqual(strip(r), alone.get(p), p);
  assert.ok(all.every(([, r]) => r.status === 200 || r.status === 404), 'no 5xx');
});

test('a slow query: a table lock held by someone else makes the request a retryable 503 NOT_READY after the statement timeout, not a hang; afterwards it works', async () => {
  const api = await serve(t.open({ statementTimeoutMs: 400 }));
  await t.owner.query('BEGIN');
  try {
    await t.owner.query('LOCK TABLE indexer.swaps IN ACCESS EXCLUSIVE MODE');
    const t0 = Date.now();
    const r = await api.get(`/v1/pools/${P1}/swaps?${SCOPE}`);
    assert.deepEqual([r.status, r.json.error.code, r.json.error.retryable], [503, 'NOT_READY', true]);
    assert.ok(Date.now() - t0 < 4000, `answered in ${Date.now() - t0} ms`);
    assert.ok(!/swaps|lock|57014|timeout/i.test(r.json.error.message), 'no database wording in the message');
    assert.equal((await api.get(`/v1/pools?${SCOPE}`)).status, 200, 'a route that does not touch the locked table still works');
  } finally {
    await t.owner.query('ROLLBACK');
  }
  assert.equal((await api.get(`/v1/pools/${P1}/swaps?${SCOPE}`)).status, 200);
});

test('a dead database: 503 NOT_READY within a few seconds on every route, no connection detail in the body, and the server keeps running', async () => {
  const dead = ApiDb.open({ url: 'postgres://api_reader:pw-from-the-test@127.0.0.1:1/none', chainId: 31337n, confirmations: 0n, staleAfterS: 60, statementTimeoutMs: 1000, connectTimeoutMs: 800, poolSize: 2 });
  stops.push(() => dead.close());
  const api = await serve(dead);
  for (const p of [`/v1/pools?${SCOPE}`, '/v1/health', '/v1/sync', `/v1/positions/7?${SCOPE}`]) {
    const t0 = Date.now();
    const r = await api.get(p);
    assert.deepEqual([r.status, r.json.error.code, r.json.error.retryable], [503, 'NOT_READY', true], p);
    assert.ok(Date.now() - t0 < 5000, `${p}: ${Date.now() - t0} ms`);
    assert.ok(!/ECONNREFUSED|127\.0\.0\.1|pw-from-the-test|postgres/i.test(r.text), `${p}: connection detail`);
  }
  assert.equal((await api.get('/v1/nothing')).status, 404, 'routes that need no database still answer');
});

test('a failure inside the stack is INTERNAL with a fixed message: the secret in the exception text, the SQL and the stack stay in the log call only', async () => {
  const boom: Pick<ApiDb, 'withSnapshot'> = { withSnapshot: () => Promise.reject(new Error('relation "indexer.swaps" does not exist; password=hunter2 at /home/tienm/x.ts:1')) };
  const logged: unknown[] = [];
  const api = await serve(boom, (e) => { logged.push(e); });
  const r = await api.get(`/v1/pools?${SCOPE}`);
  assert.deepEqual([r.status, r.json.error.code, r.json.error.message, r.json.error.retryable], [500, 'INTERNAL', 'internal error', false]);
  assert.ok(!/hunter2|relation|swaps|\/home|\.ts/.test(r.text));
  assert.equal(logged.length, 1);
  // and the router itself answers (does not throw) when the HTTP shell is not there to catch it
  const direct = await handleApi(boom, { windowW: 64, confirmations: 0n, onInternal: () => undefined }, '/v1/pools', SCOPE, 'req-direct');
  assert.deepEqual([direct.status, (direct.body as { error: { code: string } }).error.code], [500, 'INTERNAL']);
});

test('no answer leaks internals: not in the data, the errors or the headers; the JSON keys carry no secret-like name', async () => {
  const api = await serve(t.open());
  const answers: Reply[] = [];
  for (const p of [`/v1/pools?${SCOPE}`, `/v1/pools/${P1}?${SCOPE}`, `/v1/pools/${P1}/swaps?${SCOPE}`, `/v1/pools/${P1}/liquidity?${SCOPE}`, `/v1/pools/${P2}/guard?${SCOPE}`, `/v1/positions?${SCOPE}&owner=${U2}`,
    `/v1/positions/7?${SCOPE}`, `/v1/positions/7/history?${SCOPE}`, `/v1/activity?${SCOPE}`, `/v1/tx/${tx(3)}?${SCOPE}`, '/v1/sync', '/v1/health', `/v1/pools/${P1}/guard?${SCOPE}`, `/v1/pools/zz?${SCOPE}`, '/v1/none', `/v1/pools?${SCOPE}&limit=x`])
    answers.push(await api.get(p));
  assert.ok(answers.some((a) => a.status === 200) && answers.some((a) => a.status >= 400));
  const keys = new Set<string>();
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.add(k); walk(x); } };
  for (const a of answers) {
    walk(a.json);
    assert.ok(!/postgres(ql)?:\/\/|api_reader|indexer_writer|indexer_owner|node_modules|\.ts:\d+|\/home\/|\bat \w+ \(|SELECT |FROM indexer|syntax error|relation "|stack/i.test(a.text), a.text.slice(0, 200));
    assert.equal(a.headers['x-powered-by'], undefined);
    assert.equal(a.headers['server'], undefined);
    assert.equal(a.headers['x-content-type-options'], 'nosniff');
  }
  const secretLike = [...keys].filter((k) => /pass(word)?|secret|private|mnemonic|seed|dsn|credential|connection|hostname|stack|sql|apikey|auth/i.test(k));
  assert.deepEqual(secretLike, [], `keys seen: ${[...keys].sort().join(',')}`);
});
