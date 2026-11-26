import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigError, DEFAULT_API_URL, createClient, resolveBaseUrl, resolveScope, type Failure } from '../src/lib/indexer/client.ts';
import { CHAIN_ID, DEPLOYMENT_ID, POOL_ID, OWNER, envelope, errorBodyFixture, h32, metaFixture, single, swapItem, syncFixture } from './fixtures/api.ts';

type Call = { url: URL; headers: Record<string, string> | undefined };
const reply = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function harness(handler: (u: URL, signal: AbortSignal | null | undefined) => Response | Promise<Response>, timeoutMs = 2000) {
  const calls: Call[] = [];
  const fetchFn = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, headers: init?.headers as Record<string, string> | undefined });
    return Promise.resolve(handler(url, init?.signal));
  }) as typeof fetch;
  const scope = { chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID };
  return { calls, client: createClient({ baseUrl: 'http://127.0.0.1:8787', fetchFn, timeoutMs, scope }) };
}
const failureOf = (r: { ok: boolean } & Record<string, unknown>): Failure => {
  assert.equal(r.ok, false);
  return r['failure'] as Failure;
};

test('base URL: default local API port; env override; invalid values fail closed', () => {
  assert.equal(DEFAULT_API_URL, 'http://127.0.0.1:8787');
  assert.equal(resolveBaseUrl({}), 'http://127.0.0.1:8787');
  assert.equal(resolveBaseUrl({ VITE_LIQSENTRY_API_URL: '' }), 'http://127.0.0.1:8787');
  assert.equal(resolveBaseUrl({ VITE_LIQSENTRY_API_URL: 'http://localhost:9000/' }), 'http://localhost:9000');
  for (const v of ['javascript:alert(1)', 'ftp://x', 'not a url', 'http://user:pw@127.0.0.1:1', 'http://127.0.0.1:1/api?x=1', 'http://127.0.0.1:1#frag']) {
    assert.throws(() => resolveBaseUrl({ VITE_LIQSENTRY_API_URL: v }), ConfigError, v);
  }
});

test('requests: data routes carry chainId + deploymentId; paging/filters become query params; unscoped routes carry none', async () => {
  const h = harness((u) => reply(200, u.pathname.endsWith('/sync') ? single(syncFixture()) : envelope([swapItem(0)], { next: 'cur_1' })));
  await h.client.poolSwaps(POOL_ID, { limit: 5, cursor: 'c.u-r' });
  const u = h.calls[0]!.url;
  assert.equal(u.pathname, `/v1/pools/${POOL_ID}/swaps`);
  assert.deepEqual([u.searchParams.get('chainId'), u.searchParams.get('deploymentId'), u.searchParams.get('limit'), u.searchParams.get('cursor')], [CHAIN_ID, DEPLOYMENT_ID, '5', 'c.u-r']);
  await h.client.sync();
  assert.equal(h.calls[1]!.url.search, '');
  await h.client.positions(OWNER, {});
  assert.equal(h.calls[2]!.url.searchParams.get('owner'), OWNER);
  await h.client.activity({ address: OWNER, role: 'owner' });
  assert.deepEqual([h.calls[3]!.url.searchParams.get('address'), h.calls[3]!.url.searchParams.get('role')], [OWNER, 'owner']);
  await h.client.poolSwaps(POOL_ID, {});
  assert.equal(h.calls[4]!.url.searchParams.has('cursor'), false);
  assert.equal(h.calls[4]!.url.searchParams.has('limit'), false);
});

test('path parameters are percent-encoded; a scoped route without a scope is a programmer error', async () => {
  const h = harness(() => reply(200, single(syncFixture())));
  await h.client.pool('a/b?c');
  assert.equal(h.calls[0]!.url.pathname, '/v1/pools/a%2Fb%3Fc');
  const noScope = createClient({ baseUrl: 'http://127.0.0.1:8787', fetchFn: (() => Promise.reject(new Error('never'))) as typeof fetch, timeoutMs: 50 });
  await assert.rejects(() => noScope.pools({}), /scope/);
});

test('a valid 200 returns validated data, page and meta', async () => {
  const h = harness(() => reply(200, envelope([swapItem(0)], { next: 'abc', limit: 1 })));
  const r = await h.client.poolSwaps(POOL_ID, { limit: 1 });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual([r.data.length, r.page?.nextCursor, r.meta.syncStatus], [1, 'abc', 'READY']);
});

test('failures: wrong schema, junk body, big body, wrong status/body pairing are bad_response (never partial data)', async () => {
  const odd = [reply(200, { data: [{ nope: 1 }], page: { limit: 1, nextCursor: null }, meta: metaFixture() }), reply(200, 'not json {'), reply(200, '[]'), reply(200, ''), reply(200, 'x'.repeat(2_100_000)),
    reply(200, errorBodyFixture('INTERNAL', 'x')), reply(400, envelope([swapItem(0)])), reply(404, 'plain text'), reply(302, envelope([swapItem(0)]), { location: 'http://127.0.0.1:1/' }),
    reply(200, JSON.stringify(envelope([swapItem(0)])) + ' '.repeat(2_100_000))];
  for (const res of odd) {
    const h = harness(() => res.clone());
    const f = failureOf(await h.client.poolSwaps(POOL_ID, {}));
    assert.equal(f.kind, 'bad_response', `status ${res.status}`);
  }
});

test('409 STALE_CURSOR -> stale_cursor (the caller restarts from the first page)', async () => {
  const h = harness(() => reply(409, errorBodyFixture('STALE_CURSOR', 'the data changed since this page was issued', { meta: metaFixture() })));
  assert.equal(failureOf(await h.client.poolSwaps(POOL_ID, { cursor: 'x' })).kind, 'stale_cursor');
});

test('409 only means stale_cursor with the STALE_CURSOR code', async () => {
  const h = harness(() => reply(409, errorBodyFixture('NOT_FOUND', 'x')));
  assert.equal(failureOf(await h.client.pools({})).kind, 'request_rejected');
});

test('429 -> rate_limited with Retry-After seconds (capped; missing -> null), also when the body is not ours', async () => {
  let h = harness(() => reply(429, errorBodyFixture('RATE_LIMITED', 'slow down', { retryable: true }), { 'retry-after': '7' }));
  let f = failureOf(await h.client.pools({}));
  assert.deepEqual(f, { kind: 'rate_limited', retryAfterSec: 7 });
  h = harness(() => reply(429, 'Too Many Requests', { 'retry-after': '0' }));
  assert.deepEqual(failureOf(await h.client.pools({})), { kind: 'rate_limited', retryAfterSec: 1 }, 'never an instant retry loop');
  h = harness(() => reply(429, 'Too Many Requests', { 'retry-after': '99999' }));
  assert.deepEqual(failureOf(await h.client.pools({})), { kind: 'rate_limited', retryAfterSec: 300 });
  h = harness(() => reply(429, '<html>proxy</html>'));
  assert.deepEqual(failureOf(await h.client.pools({})), { kind: 'rate_limited', retryAfterSec: null });
  h = harness(() => reply(429, errorBodyFixture('RATE_LIMITED', 'x', { retryable: true }), { 'retry-after': 'soon' }));
  f = failureOf(await h.client.pools({}));
  assert.equal(f.kind === 'rate_limited' && f.retryAfterSec, null);
});

test('503: RESYNC_REQUIRED -> resync_required; NOT_READY / INDEX_INCOMPLETE / junk -> not_ready', async () => {
  let h = harness(() => reply(503, errorBodyFixture('RESYNC_REQUIRED', 'resync', { retryable: true, meta: { apiVersion: '1', syncStatus: 'RESYNC_REQUIRED' } })));
  assert.equal(failureOf(await h.client.pools({})).kind, 'resync_required');
  h = harness(() => reply(503, errorBodyFixture('NOT_READY', 'starting', { retryable: true, meta: { apiVersion: '1', syncStatus: 'DB_UNAVAILABLE' } })));
  assert.equal(failureOf(await h.client.pools({})).kind, 'not_ready');
  h = harness(() => reply(503, errorBodyFixture('INDEX_INCOMPLETE', 'not yet', { retryable: true, meta: metaFixture() })));
  assert.equal(failureOf(await h.client.pools({})).kind, 'not_ready');
  h = harness(() => reply(503, 'Service Unavailable'));
  assert.equal(failureOf(await h.client.pools({})).kind, 'not_ready');
});

test('4xx/5xx with a valid error body: rejected (400/404) or server_error (500); message is text', async () => {
  let h = harness(() => reply(404, errorBodyFixture('NOT_FOUND', '<script>alert(1)</script>')));
  let f = failureOf(await h.client.pool(POOL_ID));
  assert.deepEqual(f, { kind: 'request_rejected', code: 'NOT_FOUND', httpStatus: 404, message: '<script>alert(1)</script>' });
  h = harness(() => reply(400, errorBodyFixture('CURSOR_SCOPE_MISMATCH', 'cursor is for another query')));
  f = failureOf(await h.client.pools({ cursor: 'x' }));
  assert.equal(f.kind === 'request_rejected' && f.code, 'CURSOR_SCOPE_MISMATCH');
  h = harness(() => reply(500, errorBodyFixture('INTERNAL', 'internal error')));
  assert.equal(failureOf(await h.client.pools({})).kind, 'server_error');
});

test('connection lost and timeout are different failures; a hung server is cut at the deadline', async () => {
  const lost = createClient({ baseUrl: 'http://127.0.0.1:8787', timeoutMs: 1000, scope: { chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID }, fetchFn: (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch });
  assert.deepEqual(failureOf(await lost.pools({})), { kind: 'network' });
  const h = harness((_u, signal) => new Promise<Response>((_res, rej) => signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))), 30);
  const t0 = Date.now();
  assert.deepEqual(failureOf(await h.client.pools({})), { kind: 'timeout' });
  assert.ok(Date.now() - t0 < 1500, 'did not wait forever');
});

test('a body that stalls after the headers is also cut by the deadline', async () => {
  const h = harness((_u, signal) => {
    const body = new ReadableStream({ start(c) { signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError'))); } });
    return new Response(body, { status: 200 });
  }, 30);
  assert.deepEqual(failureOf(await h.client.pools({})), { kind: 'timeout' });
});

test('scope bootstrap: deploymentId comes from /v1/sync meta, and only for the chain this web is configured for', () => {
  assert.deepEqual(resolveScope(metaFixtureParsed(), '31337'), { ok: true, scope: { chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID } });
  assert.deepEqual(resolveScope(metaFixtureParsed(), '11155111'), { ok: false, reason: 'chain_mismatch' });
  assert.deepEqual(resolveScope(metaFixtureParsed({ chainId: '31337' }), undefined), { ok: true, scope: { chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID } });
  assert.ok(h32('1'));
});

import { parseMeta } from '../src/lib/indexer/schema.ts';
function metaFixtureParsed(over: Record<string, unknown> = {}) {
  return parseMeta(metaFixture(over));
}

// FB-2 item 7 (mutant C6): the read API never receives the user's cookies or HTTP auth, and answers are not cached.
test('requests go out without credentials (credentials: omit), uncached, GET only', async () => {
  const inits: (RequestInit | undefined)[] = [];
  const fetchFn = ((_input: string | URL | Request, init?: RequestInit) => {
    inits.push(init);
    return Promise.resolve(reply(200, single(syncFixture())));
  }) as typeof fetch;
  const c = createClient({ baseUrl: 'http://127.0.0.1:8787', fetchFn, timeoutMs: 2000, scope: { chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID } });
  await c.sync();
  await c.pools({});
  assert.equal(inits.length, 2);
  for (const init of inits) {
    assert.equal(init?.credentials, 'omit', 'credentials must be omit');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.method, 'GET');
  }
});

// FB-2 item 7 (mutant C3): the deadline timer is cleared once the answer is in, so a finished request's signal is never
// aborted later (and no timer per request is left pending until the deadline).
test('a finished request does not abort its signal at the old deadline', async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  const h = harness((_u, signal) => {
    signals.push(signal);
    return reply(200, envelope([]));
  }, 30);
  assert.equal((await h.client.pools({})).ok, true);
  await new Promise((r) => setTimeout(r, 120)); // well past the 30 ms deadline
  assert.equal(signals.length, 1);
  assert.equal(signals[0]?.aborted, false, 'signal aborted after the request had finished: the deadline timer was not cleared');
});
