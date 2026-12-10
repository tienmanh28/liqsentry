import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { foundry } from 'viem/chains';
import type { RuntimeConfig } from '../src/config/runtime.ts';
import { createRpcClients } from '../src/lib/rpcClients.ts';

/**
 * P7-6c-15 G4: a load-balanced RPC sometimes answers a read pinned to the newest block with -32001 "block not found" (the node behind the
 * balancer has not seen the block yet). The app's read clients retry THAT class a few times; every other error (a revert, bad params,
 * a real missing resource) surfaces at once, with one request. A real viem http transport against a local JSON-RPC server.
 */
type Script = { failures: number; error: { code: number; message: string } };
let script: Script = { failures: 0, error: { code: -32001, message: 'block not found' } };
let calls = 0;
const server: Server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const msg = JSON.parse(body) as { id: number; method: string };
    calls++;
    res.setHeader('content-type', 'application/json');
    if (calls <= script.failures) return void res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: script.error }));
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: '0x2a' }));
  });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
after(() => server.close());
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const client = () => createRpcClients({ rpcUrl: url, logsRpcUrl: url } as RuntimeConfig, foundry).client;
const run = (s: Script) => {
  script = s;
  calls = 0;
  return client().getBlockNumber({ cacheTime: 0 });
};

test('G4: -32001 "block not found" twice, then the answer: the read succeeds after retrying', async () => {
  assert.equal(await run({ failures: 2, error: { code: -32001, message: 'block not found' } }), 42n);
  assert.equal(calls, 3);
});

test('G4: "header not found" (geth wording, -32000) is the same transient class', async () => {
  assert.equal(await run({ failures: 1, error: { code: -32000, message: 'header not found' } }), 42n);
  assert.equal(calls, 2);
});

test('G4: the retry is bounded: a node that keeps saying "block not found" fails after 3 attempts, with the RPC error', async () => {
  await assert.rejects(run({ failures: 99, error: { code: -32001, message: 'block not found' } }), /block not found|not found/i);
  assert.equal(calls, 3);
});

test('G4: any other error surfaces at once, one request: revert, invalid params, another -32001 resource', async () => {
  for (const error of [
    { code: 3, message: 'execution reverted' },
    { code: -32602, message: 'invalid params' },
    { code: -32001, message: 'transaction not found' },
    { code: -32000, message: 'insufficient funds for gas' },
  ]) {
    await assert.rejects(run({ failures: 1, error }));
    assert.equal(calls, 1, `${error.code} ${error.message}: no retry`);
  }
});

test('G4 classifier: only "block/header not found" / "unknown block" with code -32001 or -32000, found anywhere in the cause chain', async () => {
  const { isTransientRpcError } = await import('../src/lib/rpcRetry.ts');
  assert.equal(isTransientRpcError({ code: -32001, details: 'block not found' }), true);
  assert.equal(isTransientRpcError({ name: 'ResourceNotFoundRpcError', code: -32001, cause: { code: -32001, details: 'unknown block' } }), true);
  assert.equal(isTransientRpcError({ shortMessage: 'wrapped', cause: { cause: { code: -32000, message: 'header not found' } } }), true);
  assert.equal(isTransientRpcError({ code: -32001, details: 'transaction not found' }), false);
  assert.equal(isTransientRpcError({ code: -32603, details: 'block not found' }), false, 'another code is not this class');
  assert.equal(isTransientRpcError({ code: 3, details: 'execution reverted' }), false);
  assert.equal(isTransientRpcError(new Error('block not found')), false, 'no RPC code: not from the node');
  assert.equal(isTransientRpcError(null), false);
});
