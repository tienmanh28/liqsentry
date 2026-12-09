import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineChain, getAddress } from 'viem';
import type { IndexClient } from '../../../packages/sdk/src/index.ts';
import { parseRuntimeConfig, type RuntimeConfig } from '../src/config/runtime.ts';
import { createRpcClients } from '../src/lib/rpcClients.ts';
import { createIndex, loadPortfolio } from '../src/app/positions.ts';
import { DEFAULT_SEPOLIA_LOGS_RPC_URL, hostedRuntime, readSepoliaPublic } from '../scripts/hosted-build.ts';

/**
 * P7-6c-1 G2: the LP inventory scan (PositionEventIndex.sync: eth_getLogs over history) has its own RPC client, because the main public RPC prunes old
 * history (JSON-RPC 4444). Every other read keeps the main client.
 */
const RPC = 'https://rpc.sepolia.example';
const LOGS = 'https://logs.sepolia.example';
const HASH = `0x${'ab'.repeat(32)}`;
const env = { VITE_LIQSENTRY_API_URL: 'https://api.sepolia.example', LIQSENTRY_WEB_RPC_URL: RPC, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH };
const cfgWith = (logs?: string): RuntimeConfig => {
  const rt = hostedRuntime(readSepoliaPublic(), { ...env, ...(logs === undefined ? {} : { LIQSENTRY_WEB_LOGS_RPC_URL: logs }) });
  return parseRuntimeConfig(rt, 11155111);
};
const chain = defineChain({ id: 11155111, name: 'Sepolia', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const url = (c: unknown): unknown => (c as { transport: { url?: unknown } }).transport.url;

test('runtime config: logsRpcUrl is read and checked like rpcUrl; when absent it is the main rpcUrl (local runtime files are unchanged)', () => {
  const rt = hostedRuntime(readSepoliaPublic(), { ...env, LIQSENTRY_WEB_LOGS_RPC_URL: LOGS });
  assert.equal(parseRuntimeConfig(rt, 11155111).logsRpcUrl, LOGS);
  const { logsRpcUrl: _drop, ...withoutLogs } = rt;
  assert.equal(parseRuntimeConfig(withoutLogs, 11155111).logsRpcUrl, RPC);
  for (const bad of ['http://logs.sepolia.example', `${LOGS}/v2/key`, `${LOGS}/?apikey=x`, 'https://127.0.0.1', 42]) {
    assert.throws(() => parseRuntimeConfig({ ...rt, logsRpcUrl: bad }, 11155111), /logsRpcUrl/, String(bad));
  }
});

test('createRpcClients: the LP-scan client uses the configured logs URL; the main client keeps rpcUrl', () => {
  const c = createRpcClients(cfgWith(LOGS), chain);
  assert.equal(url(c.client), RPC);
  assert.equal(url(c.logsClient), LOGS);
  const d = createRpcClients(cfgWith(), chain);
  assert.equal(url(d.client), RPC, 'the main client never follows the logs default');
  assert.equal(url(d.logsClient), DEFAULT_SEPOLIA_LOGS_RPC_URL);
  const same = cfgWith(RPC);
  const s = createRpcClients(same, chain);
  assert.equal(s.logsClient, s.client, 'one RPC configured for both: one client');
});

/** a fake chain: head 12262785 (10 blocks after the deployment block), no logs */
function fakeClient(name: string, calls: string[], logsAllowed: boolean): IndexClient {
  const head = 12262785n;
  const rec = (m: string) => calls.push(`${name}.${m}`);
  return {
    getChainId: async () => (rec('getChainId'), 11155111),
    getBlockNumber: async () => (rec('getBlockNumber'), head),
    getBlock: async (a?: { blockNumber?: bigint }) => (rec('getBlock'), { number: a?.blockNumber ?? head, hash: `0x${'cd'.repeat(32)}` }),
    getLogs: async () => {
      rec('getLogs');
      if (!logsAllowed) throw new Error('pruned history unavailable');
      return [];
    },
    readContract: async () => (rec('readContract'), getAddress('0x0000000000000000000000000000000000000001')),
  } as unknown as IndexClient;
}

test('loadPortfolio: eth_getLogs (and the index block checks) go to the logs client only; the head and ownership reads stay on the main client', async () => {
  const cfg = cfgWith(LOGS);
  const calls: string[] = [];
  const main = fakeClient('main', calls, false);
  const logs = fakeClient('logs', calls, true);
  const v = await loadPortfolio(main, logs, cfg, createIndex(cfg), getAddress('0x00000000000000000000000000000000000000aa'));
  assert.ok(calls.includes('logs.getLogs'), calls.join(','));
  assert.ok(!calls.includes('main.getLogs'), 'the main (pruned) RPC must not be asked for logs');
  assert.ok(calls.includes('main.getBlockNumber'), 'the verification head comes from the main client');
  assert.equal(v.coverage.complete, true);
  assert.equal(v.blockNumber, 12262785n);
});
