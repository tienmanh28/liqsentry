/**
 * P6 G4-FIX R-02: a rate-limited node is asked AGAIN LATER, a bounded number of times, with growing waits; it is never
 * mistaken for "range too large" (no bisection: ~10x the requests against a node that already says "slow down").
 * Retry-After is honoured but capped. After the last try the client raises RpcError('rate_limited') (worker: DEGRADED
 * rpc_rate_limited). A size refusal that happens to contain the word "limit" or "too many" is still a size refusal.
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { getLogsSplit, isSizeRefusal } from '../../src/ingest/get-logs.ts';
import * as rpcModule from '../../src/ingest/rpc.ts';
import { RpcClient, RpcError } from '../../src/ingest/rpc.ts';
import { ok, rpcError, startFakeRpc, type FakeRpc, type Handler } from '../helpers/fake-rpc.ts';

let fake: FakeRpc | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; });
const waits: number[] = [];
const client = (url: string, o: Record<string, unknown> = {}) => {
  waits.length = 0;
  return new RpcClient({ url, retries: 5, ...o, sleep: async (ms: number) => { waits.push(ms); } } as never);
};
const limited = (headers: Record<string, string> = {}): Handler => (_r, res) => { res.statusCode = 429; for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); res.end('slow down'); };
const isLimited = (e: unknown) => e instanceof RpcError && (e.kind as string) === 'rate_limited';

test('the documented default: 4 retries for a rate limit (so 5 requests at most per call)', () => {
  assert.equal((rpcModule as Record<string, unknown>)['DEFAULT_RATE_LIMIT_RETRIES'], 4);
});

test('HTTP 429 forever: exactly 1 + rateLimitRetries requests (NOT the 6 of an ordinary outage), strictly growing waits, then kind "rate_limited"', async () => {
  fake = await startFakeRpc([limited()]);
  await assert.rejects(client(fake.url, { rateLimitRetries: 3 }).call('eth_getLogs', []), isLimited);
  assert.equal(fake.hits(), 4);
  assert.equal(waits.length, 3);
  for (let i = 1; i < waits.length; i++) assert.ok((waits[i] as number) > (waits[i - 1] as number), `wait ${i} grows: ${waits.join(',')}`);
  assert.ok(waits.every((w) => w >= 500 && w <= 30_000), `waits are real waits, not 0 and not endless: ${waits.join(',')}`);
});

test('rateLimitRetries 0: one request, no wait, still "rate_limited"', async () => {
  fake = await startFakeRpc([limited()]);
  await assert.rejects(client(fake.url, { rateLimitRetries: 0 }).call('eth_blockNumber', []), isLimited);
  assert.deepEqual([fake.hits(), waits.length], [1, 0]);
});

test('HTTP 429 and then a good answer: the answer is returned, after one wait', async () => {
  fake = await startFakeRpc([limited(), limited(), ok('0x9')]);
  assert.equal(await client(fake.url).call('eth_blockNumber', []), '0x9');
  assert.deepEqual([fake.hits(), waits.length], [3, 2]);
});

test('the transient retries of other failures (HTTP 503) are untouched by the rate-limit bound: 1 + 5 requests', async () => {
  fake = await startFakeRpc([(_r, res) => { res.statusCode = 503; res.end('x'); }]);
  await assert.rejects(client(fake.url, { rateLimitRetries: 1 }).call('eth_blockNumber', []), (e: unknown) => e instanceof RpcError && e.kind === 'unavailable');
  assert.equal(fake.hits(), 6);
});

test('Retry-After in seconds is honoured (waits at least that long) and an absurd one is capped at 30 s', async () => {
  fake = await startFakeRpc([limited({ 'retry-after': '7' }), ok('0x1')]);
  await client(fake.url).call('eth_blockNumber', []);
  assert.ok((waits[0] as number) >= 7000 && (waits[0] as number) <= 30_000, `waited ${waits[0]}`);
  await fake.close();
  fake = await startFakeRpc([limited({ 'retry-after': '86400' }), ok('0x1')]);
  await client(fake.url).call('eth_blockNumber', []);
  assert.equal(waits[0], 30_000);
});

test('Retry-After as a date a day away is capped at 30 s too', async () => {
  fake = await startFakeRpc([limited({ 'retry-after': new Date(Date.now() + 86_400_000).toUTCString() }), ok('0x1')]);
  await client(fake.url).call('eth_blockNumber', []);
  assert.equal(waits[0], 30_000);
});

test('Retry-After as an HTTP date is honoured; a garbage or negative value is ignored (the normal growing wait is used)', async () => {
  fake = await startFakeRpc([limited({ 'retry-after': new Date(Date.now() + 9_000).toUTCString() }), ok('0x1')]);
  await client(fake.url).call('eth_blockNumber', []);
  assert.ok((waits[0] as number) >= 6_000 && (waits[0] as number) <= 9_500, `waited ${waits[0]}`);
  for (const bad of ['soon', '-5', '']) {
    await fake.close();
    fake = await startFakeRpc([limited({ 'retry-after': bad }), ok('0x1')]);
    await client(fake.url).call('eth_blockNumber', []);
    assert.ok((waits[0] as number) >= 500 && (waits[0] as number) < 6_000, `"${bad}" -> ${waits[0]}`);
  }
});

const LIMITED_BODIES: [number, string][] = [
  [-32005, 'daily request count exceeded, request rate limited'], [-32000, 'rate limit exceeded'], [-32016, 'over rate limit'],
  [429, 'Too Many Requests'], [-32005, 'project ID request rate exceeded'], [-32097, 'Rate limit reached, throttled'],
  [429, 'quota'],
  [-32000, 'request throttled'],
];
for (const [code, msg] of LIMITED_BODIES) {
  test(`a JSON-RPC error body that means "rate limit" (${code} "${msg}") is retried 1 + rateLimitRetries times, then rate_limited`, async () => {
    fake = await startFakeRpc([rpcError(code, msg)]);
    await assert.rejects(client(fake.url, { rateLimitRetries: 2 }).call('eth_getLogs', []), isLimited);
    assert.equal(fake.hits(), 3);
  });
}

for (const [code, msg] of [[-32005, 'query returned more than 10000 results'], [-32602, 'block range too large'], [-32000, 'exceeds the range limit of 1000 blocks'], [-32005, 'Log response size exceeded']] as const) {
  test(`a SIZE refusal (${code} "${msg}") is not a rate limit: one request, kind "rpc", and isSizeRefusal says yes`, async () => {
    fake = await startFakeRpc([rpcError(code, msg)]);
    await assert.rejects(client(fake.url).call('eth_getLogs', []), (e: unknown) => { assert.ok(e instanceof RpcError && e.kind === 'rpc'); assert.equal(isSizeRefusal(e), true); return true; });
    assert.deepEqual([fake.hits(), waits.length], [1, 0]);
  });
}

test('getLogsSplit: a rate-limit error ends the call at ONCE, no bisection (calls === 1), whether it is typed or only worded', async () => {
  const errors = [new RpcError('rate_limited' as never, 'HTTP 429'), ...LIMITED_BODIES.map(([c, m]) => new RpcError('rpc', m, c))];
  for (const err of errors) {
    let calls = 0;
    const rpc = { call: async () => { calls++; throw err; } } as unknown as RpcClient;
    await assert.rejects(getLogsSplit(rpc, { fromBlock: '0x0', toBlock: '0x0' }, 0n, 499n), (e: unknown) => e === err);
    assert.equal(calls, 1, `${err.message}: ${calls} calls`);
    assert.equal(isSizeRefusal(err), false, err.message);
  }
});

test('getLogsSplit: a real size refusal is still bisected (500 blocks, node accepts 125 at most: 3 refusals, 4 good calls = 7 calls), logs in order', async () => {
  let calls = 0;
  const rpc = { call: async (_m: string, [f]: [{ fromBlock: string; toBlock: string }]) => {
    calls++;
    const [a, b] = [Number(f.fromBlock), Number(f.toBlock)];
    if (b - a + 1 > 125) throw new RpcError('rpc', 'query returned more than 10000 results', -32005);
    return [a];
  } } as unknown as RpcClient;
  const logs = await getLogsSplit(rpc, { fromBlock: '0x0', toBlock: '0x0' }, 0n, 499n);
  assert.deepEqual(logs, [0, 125, 250, 375]);
  assert.equal(calls, 7, `${calls} calls`);
});
