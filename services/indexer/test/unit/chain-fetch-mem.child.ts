/**
 * P7-6a A6 (F1): child of chain-fetch-mem.test.ts, run under the worker's heap limit. Runs fetchLogs over N blocks whose bloom
 * matches (so every block's receipts are asked), each eth_getBlockReceipts answer a FRESH ~KB-kilobyte object graph, and prints
 * { peakHeapMB, maxInFlight }. argv: <blocks> <kb>. Fake data only (made-up addresses and hashes).
 */
import type { Hex } from 'viem';
import { fetchLogs, type ChainHeader } from '../../src/ingest/chain-fetch.ts';
import type { RpcClient } from '../../src/ingest/rpc.ts';

const PM = `0x${'a1'.repeat(20)}` as Hex, POSM = `0x${'b2'.repeat(20)}` as Hex, ORACLE = `0x${'c3'.repeat(20)}` as Hex, OTHER = `0x${'d4'.repeat(20)}`;
const cfg = { chainId: 11155111, poolManager: PM, positionManager: POSM, oracles: [ORACLE], pools: [{ poolId: `0x${'5e'.repeat(32)}` }] } as never;
const N = Number(process.argv[2]), KB = Number(process.argv[3]);
const hash = (n: number) => `0x${n.toString(16).padStart(64, '0')}` as Hex;
const headers: ChainHeader[] = Array.from({ length: N }, (_, i) => ({ number: BigInt(1000 + i), hash: hash(1000 + i), parentHash: hash(999 + i), time: 0n, logsBloom: `0x${'ff'.repeat(256)}` }));
// ~420 bytes of JSON per receipt log, none of them wanted (other emitter): the batch passes and every answer is dead once checked
const oneLog = (i: number) => ({ address: OTHER, topics: ['0x' + '11'.repeat(32), '0x' + '22'.repeat(32)], data: '0x' + 'ab'.repeat(64), blockHash: '__H__', blockNumber: '0x3e8', transactionHash: '0x' + (i % 256).toString(16).padStart(2, '0').repeat(32), transactionIndex: '0x0', logIndex: '0x' + i.toString(16), removed: false });
const tpl = JSON.stringify([{ logs: Array.from({ length: Math.floor((KB * 1024) / 420) }, (_, i) => oneLog(i)) }]);

let inFlight = 0, maxInFlight = 0, peak = 0;
const sample = () => { peak = Math.max(peak, process.memoryUsage().heapUsed); };
const rpc = { call: async (m: string, p: unknown[]) => {
  if (m === 'eth_getLogs') return [];
  inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
  await new Promise((r) => setTimeout(r, 1));
  inFlight--;
  const fresh = JSON.parse(tpl.replaceAll('__H__', String(p[0]))); // a new object graph on every call
  sample();
  return fresh;
} } as unknown as RpcClient;
const timer = setInterval(sample, 2);
await fetchLogs(rpc, cfg, headers);
clearInterval(timer);
sample();
console.log(JSON.stringify({ peakHeapMB: Math.round(peak / 1048576), maxInFlight }));
