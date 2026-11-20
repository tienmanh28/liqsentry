/** P6 G3-C: RPC client: 10 s timeout, at most 5 retries with increasing waits, then a typed "unavailable" error. */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { DEFAULT_RETRIES, DEFAULT_TIMEOUT_MS, RpcClient, RpcError } from '../../src/ingest/rpc.ts';
import { hang, httpStatus, ok, rpcError, startFakeRpc, truncated, type FakeRpc } from '../helpers/fake-rpc.ts';

let fake: FakeRpc | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; });
const waits: number[] = [];
const client = (url: string, o: { timeoutMs?: number; retries?: number } = {}) => {
  waits.length = 0;
  return new RpcClient({ url, ...o, sleep: async (ms) => { waits.push(ms); } });
};

test('the documented defaults: 10 s timeout and 5 retries', () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 10_000);
  assert.equal(DEFAULT_RETRIES, 5);
});

test('a good answer returns the result, with the method and params sent as JSON-RPC', async () => {
  fake = await startFakeRpc([ok('0x7a69')]);
  assert.equal(await client(fake.url).call('eth_chainId', []), '0x7a69');
  assert.deepEqual(fake.bodies(), [{ method: 'eth_chainId', params: [] }]);
  assert.deepEqual(waits, []);
});

test('a transient failure (HTTP 503, then a cut stream) is retried and the call then succeeds', async () => {
  fake = await startFakeRpc([httpStatus(503), truncated, ok('0x1')]);
  assert.equal(await client(fake.url).call('eth_blockNumber', []), '0x1');
  assert.equal(fake.hits(), 3);
  assert.equal(waits.length, 2);
});

test('persistent failure: 1 try + 5 retries, strictly increasing waits, then RpcError kind "unavailable"', async () => {
  fake = await startFakeRpc([httpStatus(502)]);
  await assert.rejects(client(fake.url).call('eth_blockNumber', []), (e: unknown) => e instanceof RpcError && e.kind === 'unavailable');
  assert.equal(fake.hits(), 6);
  assert.equal(waits.length, 5);
  for (let i = 1; i < waits.length; i++) assert.ok((waits[i] as number) > (waits[i - 1] as number), `wait ${i} grows: ${waits.join(',')}`);
});

test('a request that never answers hits the timeout and counts as a failed try', async () => {
  fake = await startFakeRpc([hang]);
  await assert.rejects(client(fake.url, { timeoutMs: 40, retries: 2 }).call('eth_blockNumber', []), (e: unknown) => e instanceof RpcError && e.kind === 'unavailable');
  assert.equal(fake.hits(), 3);
});

test('a JSON-RPC error object is deterministic: not retried, kind "rpc" with code and message', async () => {
  fake = await startFakeRpc([rpcError(-32601, 'method not found'), ok('0x1')]);
  await assert.rejects(client(fake.url).call('nope_method', []), (e: unknown) => e instanceof RpcError && e.kind === 'rpc' && e.code === -32601 && /method not found/.test(e.message));
  assert.equal(fake.hits(), 1);
});

test('a refused connection is retried the same way and ends as "unavailable"', async () => {
  fake = await startFakeRpc([ok('0x1')]);
  const url = fake.url;
  await fake.close();
  fake = undefined;
  await assert.rejects(client(url, { retries: 2 }).call('eth_blockNumber', []), (e: unknown) => e instanceof RpcError && e.kind === 'unavailable');
  assert.equal(waits.length, 2);
});

test('a body with neither result nor error is invalid and retried (never read as an empty result)', async () => {
  fake = await startFakeRpc([(r, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id })); }]);
  await assert.rejects(client(fake.url, { retries: 1 }).call('eth_getLogs', []), (e: unknown) => e instanceof RpcError && e.kind === 'unavailable');
  assert.equal(fake.hits(), 2);
});
