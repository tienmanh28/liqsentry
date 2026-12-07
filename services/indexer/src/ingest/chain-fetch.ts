/**
 * Reads the chain for one block range: validated headers, the three eth_getLogs filters (PoolManager scoped to the
 * manifest PoolIds, PositionManager, oracles) and tx senders. Nothing here trusts the node blindly:
 *  - a log must sit in a header we fetched, with the same blockHash;
 *  - the logs of every block are cross-checked against its receipts (eth_getBlockReceipts) and its logsBloom, so a
 *    node that silently omits (or invents) a log makes the batch fail instead of leaving a hole in the data. The receipts are
 *    requested up to RECEIPTS_CONCURRENCY blocks at a time, the checks still run block by block in order (P7-6a).
 */
import type { Hex } from 'viem';
import { bloomMayContain } from './bloom.ts';
import type { IndexerConfig } from './config.ts';
import { WATCHED_TOPICS, type RpcLog } from './decode.ts';
import { getLogsSplit } from './get-logs.ts';
import { IntegrityError } from './integrity-error.ts';
import { RpcError, type RpcClient } from './rpc.ts';

export { IntegrityError };

export type ChainHeader = { number: bigint; hash: Hex; parentHash: Hex; time: bigint; logsBloom: string };
export type TxMeta = { hash: string; from: string; to: string | null };

const HEX32 = /^0x[0-9a-f]{64}$/;
const HEXQ = /^0x(0|[1-9a-f][0-9a-f]{0,14})$/;
const ADDR = /^0x[0-9a-f]{40}$/;
const lc = (x: unknown) => (typeof x === 'string' ? x.toLowerCase() : x);
const q = (n: bigint) => `0x${n.toString(16)}`;
const CHUNK = 16;

/** P7-6a: an RpcError about one block says which block (log line only; the error and its kind are unchanged). */
const atBlock = (n: bigint) => (e: unknown): never => {
  if (e instanceof RpcError && e.blockNumber === undefined) e.blockNumber = n;
  throw e;
};

function header(raw: unknown, expected: bigint): ChainHeader {
  const r = raw as Record<string, unknown> | null;
  if (r === null || typeof r !== 'object') throw new IntegrityError('header_missing', `block ${expected}: node returned no header`, { method: 'eth_getBlockByNumber', blockNumber: expected });
  const [hash, parent, number, time, bloom] = [lc(r['hash']), lc(r['parentHash']), lc(r['number']), lc(r['timestamp']), lc(r['logsBloom'])];
  if (typeof hash !== 'string' || !HEX32.test(hash) || typeof parent !== 'string' || !HEX32.test(parent) || typeof number !== 'string' || !HEXQ.test(number) || typeof time !== 'string' || !HEXQ.test(time) || typeof bloom !== 'string') {
    throw new IntegrityError('header_malformed', `block ${expected}: malformed header`, { method: 'eth_getBlockByNumber', blockNumber: expected });
  }
  if (BigInt(number) !== expected) throw new IntegrityError('header_wrong_height', `asked for block ${expected}, node answered ${BigInt(number)}`, { method: 'eth_getBlockByNumber', blockNumber: expected });
  return { number: expected, hash: hash as Hex, parentHash: parent as Hex, time: BigInt(time), logsBloom: bloom };
}

export async function fetchHeader(rpc: RpcClient, n: bigint): Promise<ChainHeader | undefined> {
  const raw = await rpc.call<unknown>('eth_getBlockByNumber', [q(n), false]).catch(atBlock(n));
  return raw === null ? undefined : header(raw, n);
}

/** Every block from..to, in order. A missing header inside a range already below the head is an IntegrityError. */
export async function fetchHeaders(rpc: RpcClient, from: bigint, to: bigint): Promise<ChainHeader[]> {
  const out: ChainHeader[] = [];
  for (let start = from; start <= to; start += BigInt(CHUNK)) {
    const end = start + BigInt(CHUNK) - 1n > to ? to : start + BigInt(CHUNK) - 1n;
    const nums = Array.from({ length: Number(end - start) + 1 }, (_, i) => start + BigInt(i));
    out.push(...(await Promise.all(nums.map(async (n) => (await fetchHeader(rpc, n)) ?? Promise.reject(new IntegrityError('header_missing', `block ${n} is missing below the head`, { method: 'eth_getBlockByNumber', blockNumber: n }))))));
  }
  return out;
}

/** The three filters. All of them see exactly the same block range. */
function filters(cfg: IndexerConfig, from: bigint, to: bigint) {
  const range = { fromBlock: q(from), toBlock: q(to) };
  return [
    { ...range, address: cfg.poolManager, topics: [WATCHED_TOPICS.poolManager, cfg.pools.map((p) => p.poolId)] },
    { ...range, address: cfg.positionManager, topics: [WATCHED_TOPICS.positionManager] },
    ...(cfg.oracles.length === 0 ? [] : [{ ...range, address: cfg.oracles, topics: [WATCHED_TOPICS.oracle] }]),
  ];
}

const key = (l: { blockHash: unknown; logIndex: unknown; transactionHash: unknown }) => `${String(lc(l.blockHash))}:${Number(BigInt(String(l.logIndex)))}:${String(lc(l.transactionHash))}`;

/** What the three filters would select out of a block's receipts: same emitter, topic0 and (PoolManager) PoolId rule. */
function wanted(cfg: IndexerConfig, l: RpcLog): boolean {
  const a = String(lc(l.address)), t0 = String(lc(l.topics[0]));
  if (a === cfg.poolManager) return (WATCHED_TOPICS.poolManager as string[]).includes(t0) && cfg.pools.some((p) => p.poolId === lc(l.topics[1]));
  if (a === cfg.positionManager) return (WATCHED_TOPICS.positionManager as string[]).includes(t0);
  return (cfg.oracles as string[]).includes(a) && (WATCHED_TOPICS.oracle as string[]).includes(t0);
}

/**
 * Logs of the blocks in `headers` for the manifest, cross-checked with the receipts and blooms of those headers.
 * Returns the logs in (block, logIndex) order.
 */
export async function fetchLogs(rpc: RpcClient, cfg: IndexerConfig, headers: readonly ChainHeader[], maxLogRange?: bigint): Promise<RpcLog[]> {
  const first = headers[0], last = headers[headers.length - 1];
  if (first === undefined || last === undefined) return [];
  const byHash = new Map(headers.map((h) => [h.hash as string, h]));
  const logs: RpcLog[] = [];
  for (const f of filters(cfg, first.number, last.number)) {
    logs.push(...((await getLogsSplit(rpc, f, first.number, last.number, maxLogRange)) as RpcLog[]));
  }
  const seen = new Set<string>();
  for (const l of logs) {
    const h = byHash.get(String(lc(l.blockHash)));
    if (h === undefined || typeof l.blockNumber !== 'string' || BigInt(l.blockNumber) !== h.number) throw new IntegrityError('log_outside_range', `log in block ${String(l.blockNumber)} (${String(l.blockHash)}) does not belong to the fetched headers`, { method: 'eth_getLogs', ...(h === undefined ? {} : { blockNumber: h.number }) });
    if (seen.has(key(l))) throw new IntegrityError('log_duplicate', `log ${key(l)} returned twice`, { method: 'eth_getLogs', blockNumber: h.number });
    seen.add(key(l));
  }
  await crossCheck(rpc, cfg, headers, logs);
  return logs.sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)));
}

/**
 * P7-6a: eth_getBlockReceipts requests in flight at once, at most (a constant, not a setting). Receipts of a busy block are
 * 300-500 KB; one at a time the worker caught up ~4 blocks/s against a public node. Each request still goes through RpcClient
 * (its retries and its rate-limit waits), there is no second retry mechanism here.
 */
export const RECEIPTS_CONCURRENCY = 8;

/**
 * Every header is CHECKED in order, exactly as when the receipts were fetched one block at a time: the lowest block that fails
 * decides the error, and nothing is returned. Only the requests run ahead: while block k is checked, the receipts of the next
 * blocks to ask for are already requested, never more than RECEIPTS_CONCURRENCY at once. Once a block fails, the answers (or
 * failures) of the requests already started for later blocks are ignored.
 */
async function crossCheck(rpc: RpcClient, cfg: IndexerConfig, headers: readonly ChainHeader[], logs: readonly RpcLog[]): Promise<void> {
  const items = [cfg.poolManager, cfg.positionManager, ...cfg.oracles] as Hex[];
  const got = new Map<string, Set<string>>();
  for (const l of logs) {
    const h = String(lc(l.blockHash));
    got.set(h, (got.get(h) ?? new Set<string>()).add(key(l)));
  }
  // A6 (F2): a header's bloom is judged when its turn (or the look-ahead) comes, not all up front: a malformed bloom of block k
  // must not beat the error of a block before k, as when the blocks were checked one at a time. The look-ahead stops at it.
  type Verdict = { asked: boolean } | { err: unknown };
  const verdicts: Verdict[] = [];
  const judge = (i: number): Verdict => verdicts[i] ??= ((): Verdict => {
    try { return { asked: items.some((a) => bloomMayContain((headers[i] as ChainHeader).logsBloom, a)) }; } catch (err) { return { err }; }
  })();
  const pending: (Promise<unknown> | undefined)[] = []; // by header index
  let scan = 0, outstanding = 0; // next header the look-ahead looks at; receipts requested and not yet checked
  const startAhead = (): void => {
    for (; scan < headers.length && outstanding < RECEIPTS_CONCURRENCY; scan++) {
      const v = judge(scan);
      if ('err' in v) return;
      if (!v.asked) continue;
      const h = headers[scan] as ChainHeader;
      const p = rpc.call<unknown>('eth_getBlockReceipts', [h.hash]).catch(atBlock(h.number));
      p.catch(() => undefined); // awaited below, in order; a failure of a later block after the batch already failed is dropped, not unhandled
      pending[scan] = p;
      outstanding++;
    }
  };
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i] as ChainHeader;
    const have = got.get(h.hash) ?? new Set<string>();
    const v = judge(i);
    if ('err' in v) throw v.err;
    if (!v.asked) {
      if (have.size > 0) throw new IntegrityError('bloom_inconsistent', `block ${h.number}: logs returned but its logsBloom excludes every watched emitter`, { method: 'eth_getBlockByNumber', blockNumber: h.number });
      continue;
    }
    startAhead();
    const receipts = await pending[i];
    pending[i] = undefined; // P7-6a A6 (F1): the answer of a block is dropped once it was awaited, or a 500-block batch holds them all (OOM under 96 MB)
    outstanding--;
    if (!Array.isArray(receipts)) throw new IntegrityError('receipts_missing', `block ${h.number}: no receipts from the node`, { method: 'eth_getBlockReceipts', blockNumber: h.number });
    const expected = new Set<string>(), inReceipts = new Set<string>();
    for (const rc of receipts as { logs?: RpcLog[] }[]) {
      for (const l of rc.logs ?? []) {
        if (lc(l.blockHash) !== h.hash) continue;
        inReceipts.add(key(l));
        if (wanted(cfg, l)) expected.add(key(l));
      }
    }
    for (const k of expected) if (!have.has(k)) throw new IntegrityError('logs_omitted', `block ${h.number}: receipt log ${k} missing from eth_getLogs`, { method: 'eth_getBlockReceipts', blockNumber: h.number });
    // a lax node may return more than asked (decode drops those); a log that no receipt has is invented
    for (const k of have) if (!inReceipts.has(k)) throw new IntegrityError('logs_extra', `block ${h.number}: eth_getLogs log ${k} not in the receipts`, { method: 'eth_getBlockReceipts', blockNumber: h.number });
  }
}

/** Sender / recipient of each distinct transaction that emitted a kept log. */
export async function fetchTxMeta(rpc: RpcClient, hashes: readonly string[]): Promise<TxMeta[]> {
  const out: TxMeta[] = [];
  for (const hash of [...new Set(hashes)]) {
    const t = await rpc.call<{ hash?: string; from?: string; to?: string | null } | null>('eth_getTransactionByHash', [hash]);
    const from = lc(t?.from), to = t?.to === null ? null : lc(t?.to);
    if (lc(t?.hash) !== hash || typeof from !== 'string' || !ADDR.test(from) || (to !== null && (typeof to !== 'string' || !ADDR.test(to)))) {
      throw new IntegrityError('tx_malformed', `transaction ${hash}: node returned no usable sender/recipient`, { method: 'eth_getTransactionByHash' });
    }
    out.push({ hash, from, to });
  }
  return out;
}
