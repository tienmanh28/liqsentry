/**
 * P7-6a A1: a failed pass says WHICH method failed and WHY (method, kind, httpStatus / rpcCode, blockNumber, detail), next to the
 * keys the pass line always had, and never prints a url, a key or the raw params.
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fetchLogs, type ChainHeader } from '../../src/ingest/chain-fetch.ts';
import type { IndexerConfig } from '../../src/ingest/config.ts';
import { DETAIL_INPUT_MAX, DETAIL_MAX, failureDetail, passEvent, sanitizeDetail } from '../../src/ingest/error-detail.ts';
import { IntegrityError } from '../../src/ingest/integrity-error.ts';
import { RpcClient, RpcError } from '../../src/ingest/rpc.ts';
import type { RunResult } from '../../src/ingest/worker.ts';
import { httpStatus, rpcError, startFakeRpc, type FakeRpc } from '../helpers/fake-rpc.ts';

let fake: FakeRpc | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; });

// fake secrets: a url with a key in its path and its query, as a provider error text might echo it back
const FAKE_KEY = 'sentinelKEY0123456789abcdef';
const FAKE_URL = `https://eth-sepolia.provider.invalid/v2/${FAKE_KEY}?apikey=${FAKE_KEY}`;
const CLIENT_KEY = 'sentinel-client-path-key';
const client = (url: string) => new RpcClient({ url: `${url}/${CLIENT_KEY}`, retries: 0, rateLimitRetries: 0, sleep: async () => undefined });
const json = (o: unknown) => JSON.stringify(o, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
const caught = async (p: Promise<unknown>): Promise<unknown> => p.then(() => assert.fail('expected a failure'), (e: unknown) => e);
const failed = (failure: ReturnType<typeof failureDetail>, errorClass: string): RunResult => ({
  status: 'DEGRADED', errorClass, message: 'm', caughtUp: false, ns: 1, indexedHeight: 7n, indexedHash: null, batches: 0, logsKept: 0, logsDropped: 0, reorgs: 0,
  ...(failure === undefined ? {} : { failure }),
});
const OLD_KEYS = ['event', 'i', 'status', 'errorClass', 'caughtUp', 'indexedHeight', 'batches', 'reorgs'];

test('RpcError kind rpc from a JSON-RPC error object: method, kind, rpcCode (and the HTTP status of that answer)', async () => {
  fake = await startFakeRpc([rpcError(-32601, 'the method eth_getBlockReceipts does not exist/is not available')]);
  const e = await caught(client(fake.url).call('eth_getBlockReceipts', ['0xabc']));
  assert.ok(e instanceof RpcError);
  const d = failureDetail(e);
  assert.deepEqual({ ...d }, { method: 'eth_getBlockReceipts', kind: 'rpc', httpStatus: 200, rpcCode: -32601, detail: 'eth_getBlockReceipts: the method eth_getBlockReceipts does not exist/is not available' });
});

test('RpcError kind rpc from an HTTP refusal: httpStatus, no rpcCode', async () => {
  fake = await startFakeRpc([httpStatus(403)]);
  const d = failureDetail(await caught(client(fake.url).call('eth_getLogs', [{}])));
  assert.deepEqual({ ...d }, { method: 'eth_getLogs', kind: 'rpc', httpStatus: 403, detail: 'eth_getLogs: HTTP 403' });
});

test('RpcError unavailable (HTTP 503) and rate_limited (HTTP 429): kind and httpStatus', async () => {
  fake = await startFakeRpc([httpStatus(503)]);
  const u = failureDetail(await caught(client(fake.url).call('eth_blockNumber', [])));
  assert.deepEqual([u?.method, u?.kind, u?.httpStatus, u?.rpcCode], ['eth_blockNumber', 'unavailable', 503, undefined]);
  await fake.close();
  fake = await startFakeRpc([httpStatus(429)]);
  const r = failureDetail(await caught(client(fake.url).call('eth_getBlockByNumber', ['0x1', false])));
  assert.deepEqual([r?.method, r?.kind, r?.httpStatus], ['eth_getBlockByNumber', 'rate_limited', 429]);
});

test('an RpcError on a block fetch carries the block number; the error and its kind are unchanged', async () => {
  const cfg = { poolManager: '0x' + '11'.repeat(20), positionManager: '0x' + '22'.repeat(20), oracles: [], pools: [] } as unknown as IndexerConfig;
  const h: ChainHeader = { number: 12264554n, hash: `0x${'aa'.repeat(32)}`, parentHash: `0x${'bb'.repeat(32)}`, time: 1n, logsBloom: `0x${'ff'.repeat(256)}` };
  // eth_getLogs answers first (2 filters, no oracle), then the receipts call fails
  let n = 0;
  fake = await startFakeRpc([(r, res) => {
    res.setHeader('content-type', 'application/json');
    if (r.method === 'eth_getLogs') return void res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, result: [] }));
    n++;
    res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, error: { code: -32000, message: 'header not found' } }));
  }]);
  const e = await caught(fetchLogs(client(fake.url), cfg, [h]));
  assert.ok(e instanceof RpcError && e.kind === 'rpc' && e.code === -32000);
  assert.equal(n, 1);
  assert.deepEqual({ ...failureDetail(e) }, { method: 'eth_getBlockReceipts', kind: 'rpc', httpStatus: 200, rpcCode: -32000, blockNumber: 12264554n, detail: 'eth_getBlockReceipts: header not found' });
});

test('IntegrityError: kind = its code (unchanged), method and blockNumber', () => {
  const e = new IntegrityError('receipts_missing', 'block 12264554: no receipts from the node', { method: 'eth_getBlockReceipts', blockNumber: 12264554n });
  assert.equal(e.errorClass, 'receipts_missing');
  assert.deepEqual({ ...failureDetail(e) }, { method: 'eth_getBlockReceipts', kind: 'receipts_missing', blockNumber: 12264554n, detail: 'block 12264554: no receipts from the node' });
  // an IntegrityError made the old way still works (no method / block)
  assert.deepEqual({ ...failureDetail(new IntegrityError('logs_malformed', 'x')) }, { kind: 'logs_malformed', detail: 'x' });
  assert.equal(failureDetail(new Error('other')), undefined);
});

test('the pass line keeps every old key in the old order; a failure appends method/kind/httpStatus/rpcCode/blockNumber/detail', () => {
  const ok = passEvent(failed(undefined, 'x'), 3);
  assert.deepEqual(Object.keys(ok), OLD_KEYS);
  const e = new RpcError('rpc', 'eth_getBlockReceipts: nope', -32601, { method: 'eth_getBlockReceipts', httpStatus: 200 });
  e.blockNumber = 9n;
  const line = JSON.parse(json(passEvent(failed(failureDetail(e), 'rpc_error'), 4))) as Record<string, unknown>;
  assert.deepEqual(Object.keys(line), [...OLD_KEYS, 'method', 'kind', 'httpStatus', 'rpcCode', 'blockNumber', 'detail']);
  assert.deepEqual(line, { event: 'pass', i: 4, status: 'DEGRADED', errorClass: 'rpc_error', caughtUp: false, indexedHeight: '7', batches: 0, reorgs: 0, method: 'eth_getBlockReceipts', kind: 'rpc', httpStatus: 200, rpcCode: -32601, blockNumber: '9', detail: 'eth_getBlockReceipts: nope' });
});

test('a url (with a key) inside the node error text never reaches the log line, nor the client url, nor the params', async () => {
  fake = await startFakeRpc([rpcError(-32603, `upstream ${FAKE_URL} failed; retry via wss://ws.provider.invalid/${FAKE_KEY} later`)]);
  const e = await caught(client(fake.url).call('eth_getBlockReceipts', ['0xsentinelparam']));
  assert.ok(e instanceof RpcError && e.message.includes(FAKE_KEY), 'the raw message does hold the fake key (the test is meaningful)');
  const line = json(passEvent(failed(failureDetail(e), 'rpc_error'), 1));
  for (const s of [FAKE_KEY, 'provider.invalid', 'https://', 'wss://', CLIENT_KEY, fake.url, '127.0.0.1', '0xsentinelparam']) assert.ok(!line.includes(s), `the log line must not contain ${s}: ${line}`);
  assert.match(line, /upstream <url> failed; retry via <url> later/);
  // same for an IntegrityError message
  const i = json(passEvent(failed(failureDetail(new IntegrityError('logs_extra', `see ${FAKE_URL}`)), 'logs_extra'), 2));
  assert.ok(!i.includes(FAKE_KEY) && i.includes('see <url>'), i);
});

test(`detail is cut to at most ${DETAIL_MAX} characters`, () => {
  assert.equal(DETAIL_MAX, 200);
  // words, not one 5000-character run: since P7-6a A6 a run of 20+ token characters is blanked as an opaque token (key-like)
  const long = `eth_getLogs: ${'x '.repeat(2500)}`;
  const d = failureDetail(new RpcError('rpc', long, -32000, { method: 'eth_getLogs' }));
  assert.ok(d !== undefined && d.detail.length <= DETAIL_MAX && d.detail.startsWith('eth_getLogs: x x x'), String(d?.detail.length));
  // the url filter runs BEFORE the cut: a url straddling the cut is never left half-printed
  const s = sanitizeDetail(`${'y'.repeat(190)} ${FAKE_URL}`);
  assert.ok(s.length <= DETAIL_MAX && !s.includes('https') && !s.includes(FAKE_KEY), s);
  assert.equal(sanitizeDetail('short'), 'short');
});

// P7-6a A7: the input is cut before the filters, so a huge message cannot stall the worker's error loop (it was quadratic: 100k chars ~ 20 s)
const LONG: readonly (readonly [string, string])[] = [
  ['x', 'x'.repeat(1_000_000)], ['a', 'a'.repeat(1_000_000)], ['a:', 'a:'.repeat(500_000)], ['%', '%'.repeat(1_000_000)],
];
for (const [name, input] of LONG) {
  test(`sanitizeDetail: a 1,000,000-char ${JSON.stringify(name)} run finishes in < 200 ms`, { timeout: 5000 }, () => {
    const t = performance.now();
    const s = sanitizeDetail(input);
    const ms = performance.now() - t;
    assert.ok(ms < 200, `took ${ms} ms`);
    assert.ok(s.length <= DETAIL_MAX && !s.includes('\n'), s);
  });
}

test('sanitizeDetail: nothing after character DETAIL_INPUT_MAX reaches the output', () => {
  assert.equal(DETAIL_INPUT_MAX, 1000);
  const s = sanitizeDetail(`${'. '.repeat(DETAIL_INPUT_MAX / 2)}TAILMARK after the cut`);
  assert.ok(!s.includes('TAILMARK') && s.length <= DETAIL_MAX, s);
  assert.ok(sanitizeDetail(`${'. '.repeat(10)}HEADMARK`).includes('HEADMARK'));
});
