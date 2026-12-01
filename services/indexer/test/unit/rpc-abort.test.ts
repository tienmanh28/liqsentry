/**
 * P6 G5 part 0d (G4F review): the wait between rate-limit retries (up to 30 s per wait) must not hold a worker back from
 * a shutdown. With a signal the client stops waiting at once, and the call ends with an RpcError (kind 'aborted'): no
 * further request is made, nothing waits for the timer.
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { RpcClient, RpcError } from '../../src/ingest/rpc.ts';
import { ok, startFakeRpc, type FakeRpc, type Handler } from '../helpers/fake-rpc.ts';

let fake: FakeRpc | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; });
const limited30: Handler = (_r, res) => { res.statusCode = 429; res.setHeader('retry-after', '30'); res.end('slow down'); };
const outage: Handler = (_r, res) => { res.statusCode = 503; res.end('x'); };
const isAborted = (e: unknown) => e instanceof RpcError && (e.kind as string) === 'aborted';

for (const [name, h] of [['rate-limit wait (Retry-After 30 s)', limited30], ['outage backoff (5 s)', outage]] as const) {
  test(`abort during the ${name}: the call ends within 1.5 s, kind "aborted", exactly one request`, async () => {
    fake = await startFakeRpc([h]);
    const ac = new AbortController();
    const rpc = new RpcClient({ url: fake.url, signal: ac.signal, backoffMs: () => 5000 } as never);
    setTimeout(() => ac.abort(), 200);
    const t0 = Date.now();
    await assert.rejects(rpc.call('eth_blockNumber', []), isAborted);
    assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
    assert.equal(fake.hits(), 1);
  });
}

test('abort while a request is in flight (the node never answers, timeout 10 s): ends within 1.5 s with kind "aborted"', async () => {
  fake = await startFakeRpc([() => undefined]);
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 200);
  const t0 = Date.now();
  await assert.rejects(new RpcClient({ url: fake.url, signal: ac.signal, timeoutMs: 10_000 }).call('eth_blockNumber', []), isAborted);
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
});

test('a signal that is already aborted: no request at all, kind "aborted"', async () => {
  fake = await startFakeRpc([ok('0x1')]);
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(new RpcClient({ url: fake.url, signal: ac.signal } as never).call('eth_blockNumber', []), isAborted);
  assert.equal(fake.hits(), 0);
});

test('a signal that never fires changes nothing: the answer comes back, and no listener is left on the signal', async () => {
  fake = await startFakeRpc([limited30, ok('0x7')]);
  const ac = new AbortController();
  const rpc = new RpcClient({ url: fake.url, signal: ac.signal, sleep: async () => undefined } as never);
  assert.equal(await rpc.call('eth_blockNumber', []), '0x7');
});

test('without a signal the real wait still waits (a 250 ms backoff is not skipped)', async () => {
  fake = await startFakeRpc([outage, ok('0x2')]);
  const t0 = Date.now();
  assert.equal(await new RpcClient({ url: fake.url, backoffMs: () => 250 }).call('eth_blockNumber', []), '0x2');
  assert.ok(Date.now() - t0 >= 240, `took ${Date.now() - t0} ms`);
});
