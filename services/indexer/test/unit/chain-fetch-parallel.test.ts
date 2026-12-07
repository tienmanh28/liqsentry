/**
 * P7-6a A2: crossCheck asks eth_getBlockReceipts for several blocks at once (at most RECEIPTS_CONCURRENCY = 8 in flight), yet it
 * must behave EXACTLY like the old one-block-at-a-time check: same logs out, same order, and on a lying or failing node the same
 * error (the lowest block that fails decides), nothing partial returned, never stuck on a later request once an earlier block failed.
 * The reference below is the sequential algorithm as it stood at 856b00e (chain-fetch.ts fetchLogs + crossCheck), written out here.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Hex } from 'viem';
import { bloomMayContain } from '../../src/ingest/bloom.ts';
import { fetchLogs, RECEIPTS_CONCURRENCY, type ChainHeader } from '../../src/ingest/chain-fetch.ts';
import type { IndexerConfig } from '../../src/ingest/config.ts';
import { WATCHED_TOPICS, type RpcLog } from '../../src/ingest/decode.ts';
import { IntegrityError } from '../../src/ingest/integrity-error.ts';
import { RpcError, type RpcClient } from '../../src/ingest/rpc.ts';

const PM = `0x${'a1'.repeat(20)}` as Hex, POSM = `0x${'b2'.repeat(20)}` as Hex, ORACLE = `0x${'c3'.repeat(20)}` as Hex, OTHER = `0x${'d4'.repeat(20)}` as Hex;
const POOL = `0x${'5e'.repeat(32)}` as Hex, OTHER_POOL = `0x${'6f'.repeat(32)}` as Hex;
const cfg = { chainId: 11155111, poolManager: PM, positionManager: POSM, oracles: [ORACLE], pools: [{ poolId: POOL }] } as unknown as IndexerConfig;
/** the Owner's fixed cap, written out (not read from the code under test) */
const CAP = 8;
const FULL = `0x${'ff'.repeat(256)}`, EMPTY = `0x${'00'.repeat(256)}`;
const hx = (n: bigint | number) => `0x${BigInt(n).toString(16)}`;
const hash = (n: number) => `0x${n.toString(16).padStart(64, '0')}` as Hex;
const lc = (x: unknown) => String(x).toLowerCase();

type World = { headers: ChainHeader[]; receipts: Map<string, { logs: RpcLog[] }[]> };
/**
 * `n` blocks from 1000. Each block holds, spread over two receipts: wanted PoolManager / PositionManager / oracle logs, plus logs
 * the filters must NOT select (other emitter, other pool). Every 5th block has an empty bloom and no log at all (not asked).
 */
function world(n: number): World {
  const headers: ChainHeader[] = [], receipts = new Map<string, { logs: RpcLog[] }[]>();
  for (let i = 0; i < n; i++) {
    const num = 1000 + i, h = hash(num);
    const quiet = i % 5 === 4;
    headers.push({ number: BigInt(num), hash: h, parentHash: hash(num - 1), time: BigInt(num * 12), logsBloom: quiet ? EMPTY : FULL });
    if (quiet) continue;
    const mk = (idx: number, address: Hex, topics: string[], tx: number): RpcLog => ({ address, topics, data: '0x', blockHash: h, blockNumber: hx(num), transactionHash: hash(num * 100 + tx), transactionIndex: hx(tx), logIndex: hx(idx) });
    // deliberately NOT in logIndex order inside a receipt list, to make the final sort matter
    receipts.set(h, [
      { logs: [mk(3, PM, [WATCHED_TOPICS.poolManager[0] as string, POOL], 0), mk(0, OTHER, ['0x01'], 0), mk(1, PM, [WATCHED_TOPICS.poolManager[0] as string, OTHER_POOL], 0)] },
      { logs: [mk(2, POSM, [WATCHED_TOPICS.positionManager[0] as string], 1), ...(i % 3 === 0 ? [mk(4, ORACLE, [WATCHED_TOPICS.oracle[0] as string], 1)] : [])] },
    ]);
  }
  return { headers, receipts };
}

/** what a correct node answers to one eth_getLogs filter over the world */
function logsFor(w: World, f: { fromBlock: string; toBlock: string; address: string | string[]; topics: (string | string[])[] }): RpcLog[] {
  const [from, to] = [BigInt(f.fromBlock), BigInt(f.toBlock)];
  const addrs = (Array.isArray(f.address) ? f.address : [f.address]).map(lc);
  const match = (l: RpcLog) => f.topics.every((t, i) => (Array.isArray(t) ? t.map(lc).includes(lc(l.topics[i])) : lc(t) === lc(l.topics[i])));
  return w.headers.filter((h) => h.number >= from && h.number <= to).flatMap((h) => (w.receipts.get(h.hash) ?? []).flatMap((r) => r.logs)).filter((l) => addrs.includes(lc(l.address)) && match(l));
}

type Fault = {
  logs?: (filterLogs: RpcLog[]) => RpcLog[];
  /** answer of eth_getBlockReceipts for block n: a value, a rejection, or 'hang' (never answers) */
  receipts?: (n: number, real: unknown) => unknown | Promise<unknown>;
  delayMs?: (n: number) => number;
};
type Mock = { rpc: RpcClient; maxInFlight: () => number; receiptCalls: () => number[] };
function mockRpc(w: World, fault: Fault = {}): Mock {
  let inFlight = 0, max = 0;
  const calls: number[] = [];
  const byHash = new Map(w.headers.map((h) => [h.hash as string, Number(h.number)]));
  const call = async (method: string, params: unknown[]): Promise<unknown> => {
    if (method === 'eth_getLogs') {
      const l = logsFor(w, params[0] as Parameters<typeof logsFor>[1]);
      return structuredClone(fault.logs ? fault.logs(l) : l);
    }
    if (method !== 'eth_getBlockReceipts') throw new Error(`unexpected ${method}`);
    const n = byHash.get(params[0] as string) as number;
    calls.push(n);
    inFlight++;
    max = Math.max(max, inFlight);
    try {
      await new Promise((r) => setTimeout(r, fault.delayMs ? fault.delayMs(n) : (n * 7) % 5)); // answers come back out of order
      const real = structuredClone(w.receipts.get(params[0] as string) ?? []);
      const v = fault.receipts ? fault.receipts(n, real) : real;
      if (v === 'hang') return await new Promise(() => undefined);
      return await v;
    } finally {
      inFlight--;
    }
  };
  return { rpc: { call } as unknown as RpcClient, maxInFlight: () => max, receiptCalls: () => calls };
}

// ---- the sequential reference (856b00e), verbatim in behaviour ----
const key = (l: { blockHash: unknown; logIndex: unknown; transactionHash: unknown }) => `${lc(l.blockHash)}:${Number(BigInt(String(l.logIndex)))}:${lc(l.transactionHash)}`;
function wanted(l: RpcLog): boolean {
  const a = lc(l.address), t0 = lc(l.topics[0]);
  if (a === cfg.poolManager) return (WATCHED_TOPICS.poolManager as string[]).includes(t0) && cfg.pools.some((p) => p.poolId === lc(l.topics[1]));
  if (a === cfg.positionManager) return (WATCHED_TOPICS.positionManager as string[]).includes(t0);
  return (cfg.oracles as string[]).includes(a) && (WATCHED_TOPICS.oracle as string[]).includes(t0);
}
async function referenceFetchLogs(rpc: RpcClient, headers: readonly ChainHeader[]): Promise<RpcLog[]> {
  const first = headers[0] as ChainHeader, last = headers[headers.length - 1] as ChainHeader;
  const range = { fromBlock: hx(first.number), toBlock: hx(last.number) };
  const logs: RpcLog[] = [];
  for (const f of [
    { ...range, address: cfg.poolManager, topics: [WATCHED_TOPICS.poolManager, cfg.pools.map((p) => p.poolId)] },
    { ...range, address: cfg.positionManager, topics: [WATCHED_TOPICS.positionManager] },
    { ...range, address: cfg.oracles, topics: [WATCHED_TOPICS.oracle] },
  ]) logs.push(...(await rpc.call<RpcLog[]>('eth_getLogs', [f])));
  const byHash = new Map(headers.map((h) => [h.hash as string, h]));
  const seen = new Set<string>();
  for (const l of logs) {
    const h = byHash.get(lc(l.blockHash));
    if (h === undefined || BigInt(l.blockNumber) !== h.number) throw new IntegrityError('log_outside_range', 'ref');
    if (seen.has(key(l))) throw new IntegrityError('log_duplicate', 'ref');
    seen.add(key(l));
  }
  const items = [cfg.poolManager, cfg.positionManager, ...cfg.oracles] as Hex[];
  const got = new Map<string, Set<string>>();
  for (const l of logs) got.set(lc(l.blockHash), (got.get(lc(l.blockHash)) ?? new Set<string>()).add(key(l)));
  for (const h of headers) {
    const have = got.get(h.hash) ?? new Set<string>();
    if (!items.some((a) => bloomMayContain(h.logsBloom, a))) {
      if (have.size > 0) throw new IntegrityError('bloom_inconsistent', 'ref');
      continue;
    }
    const receipts = await rpc.call<unknown>('eth_getBlockReceipts', [h.hash]);
    if (!Array.isArray(receipts)) throw new IntegrityError('receipts_missing', 'ref');
    const expected = new Set<string>(), inReceipts = new Set<string>();
    for (const rc of receipts as { logs?: RpcLog[] }[]) {
      for (const l of rc.logs ?? []) {
        if (lc(l.blockHash) !== h.hash) continue;
        inReceipts.add(key(l));
        if (wanted(l)) expected.add(key(l));
      }
    }
    for (const k of expected) if (!have.has(k)) throw new IntegrityError('logs_omitted', 'ref');
    for (const k of have) if (!inReceipts.has(k)) throw new IntegrityError('logs_extra', 'ref');
  }
  return logs.sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)));
}

const errClass = (e: unknown) => (e instanceof IntegrityError ? e.errorClass : e instanceof RpcError ? `rpc:${e.kind}` : `other:${String(e)}`);
/** both implementations on the same world + fault: the same outcome (same logs, or the same error class) */
async function both(w: World, fault: Fault = {}) {
  const run = async (f: (rpc: RpcClient) => Promise<RpcLog[]>) => {
    const m = mockRpc(w, fault);
    try {
      return { logs: await f(m.rpc), m };
    } catch (e) {
      return { error: e, m };
    }
  };
  const ref = await run((rpc) => referenceFetchLogs(rpc, w.headers));
  const par = await run((rpc) => fetchLogs(rpc, cfg, w.headers));
  return { ref, par };
}

test('the documented cap: 8 eth_getBlockReceipts requests in flight at most', () => {
  assert.equal(RECEIPTS_CONCURRENCY, CAP);
});

test('(1) same logs, same order as the sequential reference; (2) never more than 8 receipt requests in flight, and really in parallel', async () => {
  for (const n of [1, 3, 8, 9, 17, 40]) {
    const w = world(n);
    const { ref, par } = await both(w);
    assert.ok(ref.logs !== undefined && par.logs !== undefined, `n=${n}: ${String(ref.error ?? par.error)}`);
    assert.deepEqual(par.logs, ref.logs, `n=${n}: identical logs`);
    assert.ok(par.logs.length > 0 || n === 0);
    assert.deepEqual([...par.m.receiptCalls()].sort((a, b) => a - b), ref.m.receiptCalls(), `n=${n}: the same blocks are asked, each once`);
    assert.ok(par.m.maxInFlight() <= CAP, `n=${n}: ${par.m.maxInFlight()} in flight`);
    assert.equal(ref.m.maxInFlight(), 1);
  }
  const big = mockRpc(world(40), { delayMs: () => 5 });
  await fetchLogs(big.rpc, cfg, world(40).headers);
  assert.equal(big.maxInFlight(), CAP, 'the cap is reached (parallel), never passed');
});

test('(3) a block in the middle of a group has no receipts: receipts_missing for THAT block, nothing returned', async () => {
  const w = world(20);
  const bad = 1006;
  const { ref, par } = await both(w, { receipts: (n, r) => (n === bad ? null : r) });
  assert.equal(errClass(ref.error), 'receipts_missing');
  assert.equal(errClass(par.error), 'receipts_missing');
  assert.equal((par.error as IntegrityError).blockNumber, BigInt(bad));
  assert.equal(par.logs, undefined, 'no partial result');
});

test('(4) the node omits one wanted log of one block of the group: logs_omitted, as before', async () => {
  const w = world(20);
  const drop = hash(1011);
  const { ref, par } = await both(w, { logs: (l) => { const i = l.findIndex((x) => x.blockHash === drop); return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)]; } });
  assert.equal(errClass(ref.error), 'logs_omitted');
  assert.equal(errClass(par.error), 'logs_omitted');
  assert.equal((par.error as IntegrityError).blockNumber, 1011n);
});

test('(5) the node invents a log (in eth_getLogs, in no receipt): logs_extra', async () => {
  const w = world(20);
  const { ref, par } = await both(w, { logs: (l) => (l.length === 0 || l[0]?.address !== PM ? l : [...l, { ...(l.find((x) => x.blockHash === hash(1012)) as RpcLog), logIndex: '0x63' }]) });
  assert.equal(errClass(ref.error), 'logs_extra');
  assert.equal(errClass(par.error), 'logs_extra');
  assert.equal((par.error as IntegrityError).blockNumber, 1012n);
});

test('(6) a block whose bloom excludes every watched emitter but that has logs: bloom_inconsistent', async () => {
  const w = world(20);
  (w.headers[7] as ChainHeader).logsBloom = EMPTY;
  const { ref, par } = await both(w);
  assert.equal(errClass(ref.error), 'bloom_inconsistent');
  assert.equal(errClass(par.error), 'bloom_inconsistent');
  assert.equal((par.error as IntegrityError).blockNumber, 1007n);
});

test('(7) a receipts request fails with an RpcError in the middle of a group: the batch fails with THAT error, at once, even if a later request never answers', async () => {
  const w = world(30);
  const boom = new RpcError('unavailable', 'eth_getBlockReceipts: RPC unavailable after 6 tries (HTTP 503)', undefined, { method: 'eth_getBlockReceipts', httpStatus: 503 });
  const m = mockRpc(w, { receipts: (n, r) => (n === 1005 ? Promise.reject(boom) : n === 1007 ? 'hang' : r) });
  const t0 = Date.now();
  const e = await fetchLogs(m.rpc, cfg, w.headers).then(() => undefined, (x: unknown) => x);
  assert.equal(e, boom, 'the very same error object (same kind, nothing swallowed or rewrapped)');
  assert.equal((e as RpcError).blockNumber, 1005n);
  assert.ok(Date.now() - t0 < 2_000, 'not stuck on the hanging request of a later block');
  // the reference stops at the same block
  const r = await referenceFetchLogs(mockRpc(w, { receipts: (n, rr) => (n === 1005 ? Promise.reject(boom) : rr) }).rpc, w.headers).then(() => undefined, (x: unknown) => x);
  assert.equal(r, boom);
});

test('the LOWEST failing block decides, even when a later block of the group fails first (sequential semantics kept)', async () => {
  const w = world(20);
  const late = new RpcError('rpc', 'eth_getBlockReceipts: boom', -32000, { method: 'eth_getBlockReceipts' });
  const fault: Fault = {
    // block 1002 answers slowly and without receipts; block 1006 fails fast with an RpcError
    receipts: (n, r) => (n === 1002 ? null : n === 1006 ? Promise.reject(late) : r),
    delayMs: (n) => (n === 1002 ? 40 : 0),
  };
  const { ref, par } = await both(w, fault);
  assert.equal(errClass(ref.error), 'receipts_missing');
  assert.equal(errClass(par.error), 'receipts_missing');
  assert.equal((par.error as IntegrityError).blockNumber, 1002n);
});

test('a later failure after the batch already failed is not an unhandled rejection', async () => {
  const unhandled: unknown[] = [];
  const on = (e: unknown) => unhandled.push(e);
  process.on('unhandledRejection', on);
  try {
    const w = world(20);
    const late = new RpcError('rpc', 'late', -32000);
    const m = mockRpc(w, { receipts: (n, r) => (n === 1001 ? null : n > 1001 ? Promise.reject(late) : r), delayMs: (n) => (n > 1001 ? 20 : 0) });
    await assert.rejects(fetchLogs(m.rpc, cfg, w.headers), (e: unknown) => errClass(e) === 'receipts_missing');
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', on);
  }
});

test('random faults: the parallel check and the sequential reference always agree (same logs or same error class)', async () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let round = 0; round < 60; round++) {
    const w = world(5 + Math.floor(rnd() * 30));
    const pick = rnd();
    const target = 1000 + Math.floor(rnd() * w.headers.length);
    const fault: Fault = pick < 0.2 ? { receipts: (n, r) => (n === target ? null : r) }
      : pick < 0.4 ? { receipts: (n, r) => (n === target ? (r as { logs: RpcLog[] }[]).map((x) => ({ logs: x.logs.slice(1) })) : r) }
      : pick < 0.6 ? { receipts: (n, r) => (n === target ? Promise.reject(new RpcError('rate_limited', 'x')) : r) }
      : pick < 0.8 ? { logs: (l) => l.filter((x) => x.blockHash !== hash(target)) }
      : {};
    if (pick >= 0.8 && rnd() < 0.5) (w.headers[Math.floor(rnd() * w.headers.length)] as ChainHeader).logsBloom = EMPTY;
    fault.delayMs = () => Math.floor(rnd() * 4);
    const { ref, par } = await both(w, fault);
    assert.equal(par.error === undefined ? 'ok' : errClass(par.error), ref.error === undefined ? 'ok' : errClass(ref.error), `round ${round}`);
    if (ref.logs !== undefined) assert.deepEqual(par.logs, ref.logs, `round ${round}`);
    assert.ok(par.m.maxInFlight() <= CAP);
  }
});

// ---- P7-6a A6 (F2): the bloom of a header is judged in block order, like the sequential reference does ----
const MALFORMED = '0x1234';

test('(F2) a malformed bloom at block k does not beat the error of an earlier block: receipts_missing at 1003, not the plain bloom Error', async () => {
  const w = world(20);
  (w.headers[10] as ChainHeader).logsBloom = MALFORMED;
  const { ref, par } = await both(w, { receipts: (n, r) => (n === 1003 ? null : r) });
  assert.equal(errClass(ref.error), 'receipts_missing');
  assert.equal(errClass(par.error), 'receipts_missing');
  assert.equal((par.error as IntegrityError).blockNumber, 1003n);
});

test('(F2) same with an earlier bloom_inconsistent, and with an earlier RpcError', async () => {
  const w = world(20);
  (w.headers[3] as ChainHeader).logsBloom = EMPTY; // block 1003 has logs: bloom_inconsistent
  (w.headers[12] as ChainHeader).logsBloom = MALFORMED;
  const a = await both(w);
  assert.equal(errClass(a.ref.error), 'bloom_inconsistent');
  assert.equal(errClass(a.par.error), 'bloom_inconsistent');
  assert.equal((a.par.error as IntegrityError).blockNumber, 1003n);
  const w2 = world(20);
  (w2.headers[9] as ChainHeader).logsBloom = MALFORMED;
  const b = await both(w2, { receipts: (n, r) => (n === 1006 ? Promise.reject(new RpcError('rpc', 'eth_getBlockReceipts: boom', -32000)) : r) });
  assert.equal(errClass(b.ref.error), 'rpc:rpc');
  assert.equal(errClass(b.par.error), 'rpc:rpc');
});

test('(F2) the malformed bloom itself is still an error (never skipped), at its own turn, and no block after it is requested', async () => {
  const w = world(20);
  (w.headers[6] as ChainHeader).logsBloom = MALFORMED;
  const { ref, par } = await both(w);
  assert.match(errClass(ref.error), /^other:Error: logsBloom must be 256 bytes of hex/);
  assert.equal(errClass(par.error), errClass(ref.error));
  assert.ok(par.m.receiptCalls().every((n) => n < 1006), `asked past the malformed block: ${par.m.receiptCalls().join(',')}`);
  const first = (w.headers[0] as ChainHeader).logsBloom;
  (w.headers[0] as ChainHeader).logsBloom = MALFORMED;
  const z = await both(w);
  assert.equal(errClass(z.par.error), errClass(z.ref.error));
  assert.equal(z.par.m.receiptCalls().length, 0);
  (w.headers[0] as ChainHeader).logsBloom = first;
});

test('(F2) random faults WITH malformed blooms: the parallel check and the sequential reference agree (same logs or same error class)', async () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let round = 0; round < 80; round++) {
    const w = world(5 + Math.floor(rnd() * 30));
    for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) (w.headers[Math.floor(rnd() * w.headers.length)] as ChainHeader).logsBloom = rnd() < 0.5 ? MALFORMED : EMPTY;
    const target = 1000 + Math.floor(rnd() * w.headers.length), pick = rnd();
    const fault: Fault = pick < 0.3 ? { receipts: (n, r) => (n === target ? null : r) } : pick < 0.5 ? { receipts: (n, r) => (n === target ? Promise.reject(new RpcError('rate_limited', 'x')) : r) } : pick < 0.7 ? { logs: (l) => l.filter((x) => x.blockHash !== hash(target)) } : {};
    fault.delayMs = () => Math.floor(rnd() * 4);
    const { ref, par } = await both(w, fault);
    assert.equal(par.error === undefined ? 'ok' : errClass(par.error), ref.error === undefined ? 'ok' : errClass(ref.error), `round ${round}`);
    if (ref.logs !== undefined) assert.deepEqual(par.logs, ref.logs, `round ${round}`);
    assert.ok(par.m.maxInFlight() <= CAP);
  }
});
