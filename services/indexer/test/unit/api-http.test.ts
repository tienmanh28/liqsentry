/** P6 G5: the HTTP shell with a fake handler (no database): methods, size limits, CORS, security headers, rate limit, timeouts, shutdown. */
import assert from 'node:assert/strict';
import { connect, type AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { afterEach, test } from 'node:test';
import { createApiServer, MAX_URL_CHARS, stopServer, type Handled, type ServerOptions } from '../../src/api/http.ts';
import { TokenBuckets } from '../../src/api/ratelimit.ts';

const ORIGIN = 'http://127.0.0.1:5173';
type Seen = { path: string; query: string; id: string };
type Reply = { status: number; headers: Record<string, string | string[] | undefined>; json: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

// a failing test must not leave a listening server behind: the process would never exit and the failure would look like a hang
const live: Server[] = [];
afterEach(() => { for (const s of live.splice(0)) { s.closeAllConnections(); s.close(); } });

async function boot(o: Partial<ServerOptions> = {}, handle?: ServerOptions['handle']) {
  const seen: Seen[] = [];
  const server: Server = createApiServer({
    allowOrigin: ORIGIN, limiter: new TokenBuckets({ burst: 1000, perMinute: 60_000 }),
    handle: handle ?? (async (path, query, id): Promise<Handled> => { seen.push({ path, query, id }); return { status: 200, body: { data: { path, query, id } } }; }),
    ...o,
  });
  live.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return { server, port, seen, stop: () => stopServer(server, 500) };
}

const call = (port: number, o: { method?: string; path?: string; headers?: Record<string, string> } = {}): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port, method: o.method ?? 'GET', path: o.path ?? '/v1/x', headers: o.headers, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => {
        const text = Buffer.concat(parts).toString('utf8');
        resolve({ status: res.statusCode as number, headers: res.headers, json: text === '' ? {} : JSON.parse(text) });
      });
    });
    r.on('error', reject);
    r.end();
  });

const rawExchange = (port: number, text: string, waitMs = 3_000): Promise<{ data: string; closedAfterMs: number }> =>
  new Promise((resolve) => {
    const t0 = Date.now();
    const s = connect(port, '127.0.0.1');
    let data = '';
    s.on('data', (d) => { data += d.toString(); });
    s.on('close', () => resolve({ data, closedAfterMs: Date.now() - t0 }));
    s.on('error', () => undefined);
    s.write(text);
    setTimeout(() => s.destroy(), waitMs).unref();
  });

test('a GET is passed on with the path and the raw query split at the FIRST question mark; the answer keeps status and body', async () => {
  const t = await boot();
  const r = await call(t.port, { path: '/v1/pools?a=1?b=2&c=%27' });
  assert.deepEqual([r.status, r.json['data'].path, r.json['data'].query], [200, '/v1/pools', 'a=1?b=2&c=%27']);
  assert.equal((await call(t.port, { path: '/v1/pools' })).json['data'].query, '');
  assert.match(r.json['data'].id, /^[0-9a-f-]{36}$/);
  assert.notEqual((await call(t.port)).json['data'].id, (await call(t.port)).json['data'].id, 'a fresh request id per request');
  await t.stop();
});

test('every answer carries the fixed security headers and JSON', async () => {
  const t = await boot();
  const h = (await call(t.port)).headers;
  assert.deepEqual([h['content-type'], h['x-content-type-options'], h['cache-control'], h['x-frame-options'], h['referrer-policy']], ['application/json; charset=utf-8', 'nosniff', 'no-store', 'DENY', 'no-referrer']);
  assert.equal(h['content-security-policy'], "default-src 'none'; frame-ancestors 'none'");
  assert.equal(h['x-powered-by'], undefined);
  const e = (await call(t.port, { method: 'POST' })).headers;
  assert.equal(e['x-content-type-options'], 'nosniff', 'errors too');
  await t.stop();
});

test('methods: only GET; everything else is 405 METHOD_NOT_ALLOWED with Allow: GET and the handler is never called', async () => {
  const t = await boot();
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'TRACE']) {
    const r = await call(t.port, { method });
    assert.deepEqual([r.status, r.json['error'].code, r.json['error'].retryable, r.headers['allow']], [405, 'METHOD_NOT_ALLOWED', false, 'GET'], method);
    assert.equal(typeof r.json['error'].requestId, 'string');
  }
  const head = await new Promise<number>((res) => { request({ host: '127.0.0.1', port: t.port, method: 'HEAD', path: '/v1/x', agent: false }, (x) => { x.resume(); res(x.statusCode as number); }).end(); });
  assert.equal(head, 405);
  assert.equal(t.seen.length, 0);
  await t.stop();
});

test('URL size: up to MAX_URL_CHARS is passed on, one more is 414 URI_TOO_LONG', async () => {
  const t = await boot();
  const at = '/v1/p?q=' + 'a'.repeat(MAX_URL_CHARS - '/v1/p?q='.length);
  assert.equal(at.length, MAX_URL_CHARS);
  assert.equal((await call(t.port, { path: at })).status, 200);
  const over = await call(t.port, { path: at + 'a' });
  assert.deepEqual([over.status, over.json['error'].code], [414, 'URI_TOO_LONG']);
  assert.equal(t.seen.length, 1);
  await t.stop();
});

test('header size: a header block over the limit is 431 HEADERS_TOO_LARGE as JSON', async () => {
  const t = await boot();
  const r = await call(t.port, { headers: { 'X-Big': 'a'.repeat(9_000) } });
  assert.deepEqual([r.status, r.json['error'].code, r.json['error'].retryable], [431, 'HEADERS_TOO_LARGE', false]);
  assert.equal((await call(t.port, { headers: { 'X-Ok': 'a'.repeat(3_000) } })).status, 200);
  const small = await boot({ maxHeaderBytes: 600 });
  assert.equal((await call(small.port, { headers: { 'X-Big': 'a'.repeat(1_000) } })).status, 431, 'the limit is the configured one');
  await t.stop();
  await small.stop();
});

test('malformed HTTP is a JSON 400, not a hang or a crash', async () => {
  const t = await boot();
  const { data } = await rawExchange(t.port, 'THIS IS NOT HTTP\r\n\r\n');
  assert.match(data, /^HTTP\/1\.1 400 Bad Request\r\n/);
  const body = JSON.parse(data.slice(data.indexOf('\r\n\r\n') + 4));
  assert.deepEqual([body.error.code, body.error.details], ['INVALID_INPUT', { field: 'request', reason: 'malformed' }]);
  assert.equal((await call(t.port)).status, 200, 'the server is still serving');
  await t.stop();
});

test('CORS: only the configured origin, exactly; others get no Access-Control headers; Vary: Origin always', async () => {
  const t = await boot();
  const ok = (await call(t.port, { headers: { Origin: ORIGIN } })).headers;
  assert.deepEqual([ok['access-control-allow-origin'], ok['access-control-allow-methods'], ok['vary']], [ORIGIN, 'GET', 'Origin']);
  assert.equal(ok['access-control-allow-headers'], undefined);
  assert.equal(ok['access-control-allow-credentials'], undefined);
  for (const origin of ['http://127.0.0.1:5174', `${ORIGIN}.evil.example`, 'https://127.0.0.1:5173', 'null', '*', ORIGIN.toUpperCase()]) {
    const h = (await call(t.port, { headers: { Origin: origin } })).headers;
    assert.equal(h['access-control-allow-origin'], undefined, origin);
    assert.equal(h['vary'], 'Origin');
  }
  assert.equal((await call(t.port)).headers['access-control-allow-origin'], undefined);
  assert.equal((await call(t.port, { method: 'POST', headers: { Origin: ORIGIN } })).headers['access-control-allow-origin'], ORIGIN, 'the UI can read the errors too');
  await t.stop();
});

test('rate limit: per TCP peer, 429 RATE_LIMITED with Retry-After before the handler; X-Forwarded-For is ignored; tokens come back with time', async () => {
  let clock = 1_000_000;
  const t = await boot({ limiter: new TokenBuckets({ burst: 3, perMinute: 60, now: () => clock }) });
  for (let i = 0; i < 3; i++) assert.equal((await call(t.port, { headers: { 'X-Forwarded-For': `9.9.9.${i}` } })).status, 200);
  const r = await call(t.port, { headers: { 'X-Forwarded-For': '1.2.3.4' } });
  assert.deepEqual([r.status, r.json['error'].code, r.json['error'].retryable, r.headers['retry-after']], [429, 'RATE_LIMITED', true, '1']);
  assert.equal(t.seen.length, 3);
  assert.equal((await call(t.port, { method: 'POST' })).status, 405, 'a wrong method is answered 405 even with an empty bucket');
  clock += 1_000;
  assert.equal((await call(t.port)).status, 200);
  await t.stop();
});

test('the bucket is per TCP peer: a second source address has its own tokens', async () => {
  const t = await boot({ limiter: new TokenBuckets({ burst: 1, perMinute: 1, now: () => 1_000_000 }) });
  const from = (localAddress: string): Promise<number> => new Promise((res, rej) => {
    request({ host: '127.0.0.1', port: t.port, path: '/v1/x', localAddress, agent: false }, (x) => { x.resume(); res(x.statusCode as number); }).on('error', rej).end();
  });
  assert.deepEqual([await from('127.0.0.1'), await from('127.0.0.1'), await from('127.0.0.2'), await from('127.0.0.2')], [200, 429, 200, 429]);
  await t.stop();
});

test('defaults: headers not finished within ~5 s are cut, and an idle keep-alive connection (also one that promised a body it never sent) is closed after ~5 s', async () => {
  const t = await boot();
  const [slow, idle, stalled] = await Promise.all([
    rawExchange(t.port, 'GET /v1/x HTTP/1.1\r\nHost: x\r\nX-Slow: 1\r\n', 9_000),
    rawExchange(t.port, 'GET /v1/x HTTP/1.1\r\nHost: x\r\nConnection: keep-alive\r\n\r\n', 9_000),
    rawExchange(t.port, 'GET /v1/x HTTP/1.1\r\nHost: x\r\nContent-Length: 10\r\n\r\n', 9_000), // answered at once (the handler does not read a body); the connection then idles out
  ]);
  for (const x of [slow, idle, stalled]) assert.ok(x.closedAfterMs >= 4_000 && x.closedAfterMs < 8_000, `closed after ${x.closedAfterMs} ms`);
  assert.match(idle.data, /^HTTP\/1\.1 200 OK/);
  await t.stop();
});

test('a client that sends headers too slowly is cut off within the header timeout', async () => {
  const t = await boot({ headerTimeoutMs: 300, requestTimeoutMs: 300 });
  const slow = await rawExchange(t.port, 'GET /v1/x HTTP/1.1\r\nHost: x\r\nX-Slow: 1\r\n', 4_000);
  assert.ok(slow.closedAfterMs < 3_000, `closed after ${slow.closedAfterMs} ms`);
  assert.equal(t.seen.length, 0);
  assert.equal((await call(t.port)).status, 200);
  await t.stop();
});

test('a handler that throws is INTERNAL 500 with a fixed message: no exception text, no stack', async () => {
  const t = await boot({}, async () => { throw new Error('SELECT secret FROM /home/x/key.ts'); });
  const r = await call(t.port);
  assert.deepEqual([r.status, r.json['error'].code, r.json['error'].message, r.json['error'].retryable], [500, 'INTERNAL', 'internal error', false]);
  assert.ok(!JSON.stringify(r.json).includes('secret'));
  assert.equal((await call(t.port)).status, 500, 'and the server keeps serving');
  await t.stop();
});

test('shutdown: a request in flight finishes, idle connections are closed, new connections are refused; a stuck request is cut after the grace', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  const t = await boot({}, async () => { await gate; return { status: 200, body: { data: 'late' } }; });
  const inflight = call(t.port);
  await new Promise((r) => setTimeout(r, 100));
  const stopping = stopServer(t.server, 5_000);
  await new Promise((r) => setTimeout(r, 100));
  await assert.rejects(call(t.port), /ECONNREFUSED|ECONNRESET/);
  release();
  assert.deepEqual([(await inflight).status, (await inflight).json['data']], [200, 'late']);
  await stopping;
  const stuck = await boot({}, () => new Promise<Handled>(() => undefined));
  const hung = call(stuck.port).catch((e: Error) => e.message);
  await new Promise((r) => setTimeout(r, 100));
  const t0 = Date.now();
  await stopServer(stuck.server, 300);
  assert.ok(Date.now() - t0 < 2_000);
  assert.match(String(await hung), /socket hang up|ECONNRESET/);
});

test('a handler cannot weaken the security headers; a bigint in a body is written as a decimal string, not a crash', async () => {
  const t = await boot({}, async () => ({ status: 200, headers: { 'X-Frame-Options': 'SAMEORIGIN', 'Content-Type': 'text/html', 'X-Custom': 'kept' }, body: { data: { n: 2n ** 70n } } }));
  const r = await call(t.port);
  assert.deepEqual([r.status, r.headers['x-frame-options'], r.headers['content-type'], r.headers['x-custom']], [200, 'DENY', 'application/json; charset=utf-8', 'kept']);
  assert.equal(r.json['data'].n, (2n ** 70n).toString());
  await t.stop();
});

test('a GET that carries a body is answered and the connection serves the next request', async () => {
  const t = await boot();
  const two = 'GET /v1/a HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\nhelloGET /v1/b HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n';
  const x = await rawExchange(t.port, two, 2_000);
  assert.equal((x.data.match(/HTTP\/1\.1 200 OK/g) ?? []).length, 2);
  assert.deepEqual(t.seen.map((q) => q.path), ['/v1/a', '/v1/b']);
  await t.stop();
});

test('stopping leaves no timer behind (the grace timer is cleared when the server has closed)', async () => {
  const timers = (): number => process.getActiveResourcesInfo().filter((k) => k === 'Timeout').length;
  const before = timers();
  const t = await boot();
  await call(t.port);
  await stopServer(t.server, 5_000);
  assert.equal(timers(), before);
});

test('stopping closes an idle keep-alive connection at once instead of waiting for the grace or the keep-alive timeout', async () => {
  const t = await boot();
  const c = connect(t.port, '127.0.0.1');
  await new Promise<void>((r) => { c.once('data', () => r()); c.write('GET /v1/x HTTP/1.1\r\nHost: x\r\nConnection: keep-alive\r\n\r\n'); });
  const t0 = Date.now();
  await stopServer(t.server, 4_000);
  assert.ok(Date.now() - t0 < 1_000, `stop took ${Date.now() - t0} ms`);
  c.destroy();
});

test('B2-03: the answers node gives itself (431 headers too large, 400 malformed HTTP, both via clientError) carry the SAME security headers as every other answer', async () => {
  const t = await boot();
  const KEYS = ['content-type', 'x-content-type-options', 'cache-control', 'x-frame-options', 'referrer-policy', 'content-security-policy'];
  const pick = (h: Record<string, string | string[] | undefined>) => Object.fromEntries(KEYS.map((k) => [k, h[k]]));
  const want = pick((await call(t.port)).headers);
  assert.ok(KEYS.every((k) => typeof want[k] === 'string' && want[k] !== ''), `a normal answer has them all: ${JSON.stringify(want)}`);
  const big = await call(t.port, { headers: { 'X-Big': 'a'.repeat(20_000) } });
  assert.equal(big.status, 431);
  assert.deepEqual(pick(big.headers), want, '431');
  const { data } = await rawExchange(t.port, 'THIS IS NOT HTTP\r\n\r\n');
  const head = data.slice(0, data.indexOf('\r\n\r\n')).split('\r\n');
  assert.match(head[0] ?? '', /^HTTP\/1\.1 400 /);
  const raw: Record<string, string> = {};
  for (const line of head.slice(1)) { const i = line.indexOf(':'); raw[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
  assert.deepEqual(pick(raw), want, '400 malformed');
});
