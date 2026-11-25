/**
 * P6 G5 part 0a (review G4F-R-01): rate-limit wordings that are NOT "rate limit" / HTTP 429 must still be waited out,
 * not bisected, even when the node says it with HTTP 200 + a JSON-RPC error. And one getLogs call may split at most
 * MAX_SPLITS times, so a node that answers every range with a vague refusal cannot make us send thousands of requests.
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { getLogsSplit, isSizeRefusal, MAX_SPLITS } from '../../src/ingest/get-logs.ts';
import { isRateLimitBody, RpcClient, RpcError } from '../../src/ingest/rpc.ts';
import { rpcError, startFakeRpc, type FakeRpc, type Handler } from '../helpers/fake-rpc.ts';

let fake: FakeRpc | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; });
const RATE: [number, string][] = [
  [-32007, '15/second request limit reached - reduce calls per second or upgrade your account at quicknode.com'],
  [-32005, "You've exceeded the RPS limit available on the current plan."],
  [-32005, 'limit exceeded'],
  [-32000, 'request limit reached'],
  [-32005, 'Daily request count exceeded, request rate limited'],
  [-32600, 'Exceeded the monthly quota for compute units'],
  [-32016, 'The request limit has been exceeded'],
  [-32000, 'RPS cap hit, back off'],
  [-32000, 'request limit hit'],
  [-32000, 'only 25 calls allowed per second'],
  [-32007, 'blocked'],
  [-32000, 'daily limit reached'],
];
const SIZE: [number, string][] = [
  [-32602, 'Log response size exceeded. You can make eth_getLogs requests with up to a 2K block range and no limit on the response size, or you can request any block range with a cap of 10K logs in the response.'],
  [-32000, 'exceeded maximum limit'],
  [-32005, 'query returned more than 10000 results'],
  [-32005, 'block range limit exceeded'],
  [-32602, 'eth_getLogs is limited to a 10000 block range'],
  [-32000, 'query exceeds max results 20000'],
];

for (const [code, msg] of RATE) {
  test(`rate limit worded "${msg.slice(0, 42)}" (${code}), HTTP 200: waited out (1 + 4 requests), NOT bisected`, async () => {
    assert.equal(isRateLimitBody(code, msg), true);
    assert.equal(isSizeRefusal(new RpcError('rpc', msg, code)), false);
    fake = await startFakeRpc([rpcError(code, msg)]);
    const rpc = new RpcClient({ url: fake.url, sleep: async () => undefined });
    await assert.rejects(getLogsSplit(rpc, { fromBlock: '0x0', toBlock: '0x0' }, 0n, 499n), (e: unknown) => e instanceof RpcError && e.kind === 'rate_limited');
    assert.equal(fake.hits(), 5);
  });
}
for (const [code, msg] of SIZE) {
  test(`size refusal worded "${msg.slice(0, 42)}" (${code}) is still a size refusal, not a rate limit`, () => {
    assert.equal(isRateLimitBody(code, msg), false);
    assert.equal(isSizeRefusal(new RpcError('rpc', msg, code)), true);
  });
}

const wide: Handler = (r, res) => {
  const f = (r.params[0] ?? {}) as { fromBlock: string; toBlock: string };
  res.setHeader('content-type', 'application/json');
  const one = f.fromBlock === f.toBlock;
  res.end(JSON.stringify(one ? { jsonrpc: '2.0', id: r.id, result: [] } : { jsonrpc: '2.0', id: r.id, error: { code: -32005, message: 'query returned more than 10000 results' } }));
};
test('a node that refuses every range wider than ONE block: at most MAX_SPLITS splits (2 * MAX_SPLITS + 1 requests), then a clear error, not 999 requests', async () => {
  fake = await startFakeRpc([wide]);
  const rpc = new RpcClient({ url: fake.url, sleep: async () => undefined });
  await assert.rejects(getLogsSplit(rpc, { fromBlock: '0x0', toBlock: '0x0' }, 0n, 499n), (e: unknown) => e instanceof RpcError && e.kind === 'rpc' && /split/i.test(e.message));
  assert.ok(MAX_SPLITS >= 16 && MAX_SPLITS <= 128, `MAX_SPLITS is a sane bound: ${MAX_SPLITS}`);
  assert.ok(fake.hits() <= 2 * MAX_SPLITS + 1, `requests ${fake.hits()} <= ${2 * MAX_SPLITS + 1}`);
  assert.ok(fake.hits() >= MAX_SPLITS, `it did split ${MAX_SPLITS} times before giving up: ${fake.hits()}`);
});

test('the bound counts refusal-driven splits only: a legitimate maxSpan of 1 over 300 blocks still makes 300 requests', async () => {
  fake = await startFakeRpc([(r, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, result: [] })); }]);
  const rpc = new RpcClient({ url: fake.url, sleep: async () => undefined });
  assert.deepEqual(await getLogsSplit(rpc, { fromBlock: '0x0', toBlock: '0x0' }, 0n, 299n, 1n), []);
  assert.equal(fake.hits(), 300);
});
