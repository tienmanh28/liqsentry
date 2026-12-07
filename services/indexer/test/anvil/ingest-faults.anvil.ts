/**
 * P6 G3-C: what the worker does with a node that lies or breaks, against the REAL devstack Anvil and REAL PostgreSQL.
 * Every case: first batch committed cleanly (tip = dep+4), then a faulty node -> a named stop, the database exactly as
 * before; the node healed -> the very same data as one straight run. `anvil_reorg` is not used here.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WATCHED_TOPICS } from '../../src/ingest/decode.ts';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import type { Rule } from '../helpers/proxy-rpc.ts';

let e: Env;
before(async () => { e = await setupEnv(19700); });
after(async () => { await e?.teardown(); });

const hex = (n: bigint) => `0x${n.toString(16)}`;
type Obj = Record<string, unknown>;
const onBlock = (n: bigint, f: (b: Obj) => unknown): Rule => (r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === hex(n) ? { result: (b) => f(b as Obj) } : undefined);
const onLogs = (f: (r: Obj[]) => Obj[]): Rule => (r) => (r.method === 'eth_getLogs' ? { result: (x) => f(x as Obj[]) } : undefined);
const nonEmpty = (f: (r: Obj[]) => Obj[]) => onLogs((r) => (r.length > 0 ? f(r) : r));

test('exactly three getLogs filters: PoolManager scoped to the manifest PoolIds, PositionManager, oracles; same range', async () => {
  const { w } = await e.fresh();
  const proxy = await e.proxy();
  const res = await e.run(w, { rpc: e.client(proxy.url) });
  assert.equal(res.status, 'SYNCING');
  const f = proxy.requests('eth_getLogs').map((p) => p[0] as { address: unknown; topics: unknown[]; fromBlock: string; toBlock: string });
  assert.equal(f.length, 3 * res.batches);
  const [pm, posm, oracle] = f as [(typeof f)[number], (typeof f)[number], (typeof f)[number]];
  assert.deepEqual(pm.address, e.cfg.poolManager);
  assert.deepEqual(pm.topics, [WATCHED_TOPICS.poolManager, e.cfg.pools.map((p) => p.poolId)]);
  assert.ok(e.cfg.pools.every((p) => p.poolId !== e.poolB) && !JSON.stringify(pm.topics).includes(e.poolB), 'pool B is not asked for');
  assert.deepEqual([posm.address, posm.topics], [e.cfg.positionManager, [WATCHED_TOPICS.positionManager]]);
  assert.deepEqual([oracle.address, oracle.topics], [e.cfg.oracles, [WATCHED_TOPICS.oracle]]);
  assert.deepEqual([posm.fromBlock, posm.toBlock, oracle.fromBlock, oracle.toBlock], [pm.fromBlock, pm.toBlock, pm.fromBlock, pm.toBlock]);
  assert.equal(pm.fromBlock, hex(e.dep));
});

test('a node that answers wrongly or contradicts itself: DEGRADED with the exact class, nothing written, same data once healed', async () => {
  const bad = e.dep + 6n;
  const cases: [string, Rule][] = [
    ['header_wrong_height', onBlock(bad, (b) => ({ ...b, number: '0x1' }))],
    ['header_missing', onBlock(bad, () => null)],
    ['header_malformed', onBlock(bad, (b) => ({ ...b, hash: '0x12' }))],
    ['tx_malformed', (r) => (r.method === 'eth_getTransactionByHash' ? { result: () => null } : undefined)],
    ['tx_malformed', (r) => (r.method === 'eth_getTransactionByHash' ? { result: (t) => ({ ...(t as Obj), hash: `0x${'11'.repeat(32)}` }) } : undefined)],
    ['tx_malformed', (r) => (r.method === 'eth_getTransactionByHash' ? { result: (t) => ({ ...(t as Obj), from: '0xnothex' }) } : undefined)],
    ['receipts_missing', (r) => (r.method === 'eth_getBlockReceipts' ? { result: () => null } : undefined)],
    ['logs_malformed', (r) => (r.method === 'eth_getLogs' ? { result: () => ({}) } : undefined)],
    ['logs_extra', nonEmpty((r) => [...r, { ...(r[0] as Obj), logIndex: '0x63' }])],
    ['log_duplicate', nonEmpty((r) => [...r, r[0] as Obj])],
    ['log_outside_range', nonEmpty((r) => [{ ...(r[0] as Obj), blockHash: `0x${'ee'.repeat(32)}` }, ...r.slice(1)])],
    ['logs_omitted', onLogs(() => [])],
    ['decode_error', nonEmpty((r) => [{ ...(r[0] as Obj), removed: true }, ...r.slice(1)])],
    ['bloom_inconsistent', (r) => (r.method === 'eth_getBlockByNumber' && BigInt(String(r.params[0])) > e.dep + 4n ? { result: (b) => ({ ...(b as Obj), logsBloom: `0x${'00'.repeat(256)}` }) } : undefined)],
  ];
  for (const [errorClass, rule] of cases) {
    const { db, w } = await e.fresh();
    const proxy = await e.proxy();
    await e.run(w, { maxRange: 5, maxBatches: 1 });
    const before = await e.snapshot(db);
    proxy.setRule(rule);
    const res = await e.run(w, { rpc: e.client(proxy.url) });
    assert.deepEqual([errorClass, res.status, res.errorClass, res.caughtUp], [errorClass, 'DEGRADED', errorClass, false]);
    // P7-6a: the pass log carries the IntegrityError code as `kind` (decode_error is not an RpcError/IntegrityError: no details)
    assert.equal(res.failure?.kind, errorClass === 'decode_error' ? undefined : errorClass, `${errorClass}: failure.kind`);
    assert.deepEqual(await e.snapshot(db), before, `${errorClass}: nothing written`);
    assert.deepEqual(await e.sync(db), { status: 'DEGRADED', err: errorClass, h: (e.dep + 4n).toString() });
    proxy.setRule(null);
    const ok = await e.run(w, { rpc: e.client(proxy.url) });
    assert.deepEqual([errorClass, ok.status, ok.caughtUp], [errorClass, 'SYNCING', true]);
    assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap, `${errorClass}: healed to the same data`);
  }
});

test('a conflicting duplicate in the database (LQ001) stops the worker: RESYNC_REQUIRED, the batch is rolled back, nothing overwritten', async () => {
  const { db, w } = await e.fresh();
  await e.run(w, { maxRange: 5, maxBatches: 1 });
  const b5 = await e.stack.node.client.getBlock({ blockNumber: e.dep + 5n });
  const ns = await e.num(db, 'SELECT id AS n FROM indexer.namespaces');
  // same block hash, other content (block_time): the store must refuse, never overwrite
  await db.owner.query('INSERT INTO indexer.blocks (ns, hash, height, parent_hash, block_time) VALUES ($1,$2,$3,$4,$5)', [ns, b5.hash, (e.dep + 5n).toString(), b5.parentHash, (b5.timestamp + 1n).toString()]);
  const before = await e.snapshot(db);
  const res = await e.run(w, { maxRange: 5 });
  assert.deepEqual([res.status, res.errorClass], ['RESYNC_REQUIRED', 'lq001_conflict']);
  assert.deepEqual(await e.snapshot(db), before, 'the whole batch rolled back');
  assert.equal(await e.num(db, `SELECT block_time::int AS n FROM indexer.blocks WHERE hash = '${b5.hash}'`), Number(b5.timestamp + 1n), 'the existing row was not overwritten');
  assert.deepEqual(await e.sync(db), { status: 'RESYNC_REQUIRED', err: 'lq001_conflict', h: (e.dep + 4n).toString() });
  assert.equal((await e.run(w)).errorClass, 'resync_pending');
});

// REPLACED in P6 G4-FIX (R-01). It used to assert that a node without our tip block caused a one-block "reorg" (revision 1,
// header_missing). A node that does not have our tip block while its other blocks agree with ours is behind, not forked:
// nothing is repaired, DEGRADED node_behind, and when it has the block again the data is the very same, revision 0.
test('the node has no block at our stored tip but agrees with us below it (R-01): DEGRADED node_behind, no repair at all; healed -> the same data, revision 0', async () => {
  const { db, w } = await e.fresh();
  const done = await e.run(w);
  const before = await e.snapshot(db);
  const proxy = await e.proxy();
  proxy.setRule(onBlock(done.indexedHeight as bigint, () => null));
  const res = await e.run(w, { rpc: e.client(proxy.url) });
  assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_behind', 0]);
  assert.deepEqual(await e.sync(db), { status: 'DEGRADED', err: 'node_behind', h: (done.indexedHeight as bigint).toString() }, 'the checkpoint did not move');
  proxy.setRule(null);
  assert.equal((await e.run(w)).caughtUp, true);
  assert.deepEqual(await e.snapshot(db), before);
  assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap, 'identical to a straight run, revision included');
});

test('the deployment block hash changes between the config check and the first batch: RESYNC_REQUIRED deployment_hash_changed, nothing written', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  let n = 0;
  proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === hex(e.dep) && ++n === 2 ? { result: (b) => ({ ...(b as Obj), hash: `0x${'ab'.repeat(32)}` }) } : undefined));
  const res = await e.run(w, { rpc: e.client(proxy.url) });
  assert.deepEqual([n, res.status, res.errorClass, res.batches], [2, 'RESYNC_REQUIRED', 'deployment_hash_changed', 0]);
  for (const t of ['blocks', 'raw_logs']) assert.equal(await e.num(db, `SELECT count(*) AS n FROM indexer.${t}`), 0, t);
});

test('receipt logs the filters would not select (same emitters, unwatched topic0) are not "omitted logs": the run is clean and the data identical', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  const emitters = new Set<string>([e.cfg.poolManager, e.cfg.positionManager, ...e.cfg.oracles]);
  proxy.setRule((r) => (r.method === 'eth_getBlockReceipts' ? { result: (rcs) => (rcs as { logs: Obj[] }[]).map((rc) => ({ ...rc, logs: [...rc.logs, ...rc.logs.filter((l) => emitters.has(String(l['address']).toLowerCase())).map((l) => ({ ...l, topics: [`0x${'77'.repeat(32)}`, ...(l['topics'] as string[]).slice(1)], logIndex: hex(BigInt(String(l['logIndex'])) + 1000n) }))] })) } : undefined));
  const res = await e.run(w, { rpc: e.client(proxy.url) });
  assert.deepEqual([res.status, res.errorClass], ['SYNCING', undefined]);
  assert.ok(proxy.calls('eth_getBlockReceipts') > 0);
  assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap);
});
