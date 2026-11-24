/**
 * P6 G3-C: forward ingest on the REAL web devstack (own Anvil, chain 31337) into REAL PostgreSQL (indexer_writer).
 * The manifest lists pool A and the TradeGuard pool but NOT pool B, so B's logs must never reach the database.
 * Faults come from a forwarding proxy in front of the node. Reorgs (anvil_reorg, always with exactly ONE replacement
 * transaction) are in reorg.anvil.ts. More fault cases: ingest-faults.anvil.ts.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { tryLock, unlock } from '../../src/ingest/store.ts';
import { setupEnv, TABLES, type Env } from '../helpers/ingest-env.ts';
import type { Proxy } from '../helpers/proxy-rpc.ts';

let e: Env;
before(async () => { e = await setupEnv(19600); });
after(async () => { await e?.teardown(); });

test('ingest from the devstack: every block, the manifest pools\' events, tokenId from the salt, tx senders; pool B never arrives', async () => {
  const { db, w } = await e.fresh();
  const res = await e.run(w);
  const head = await e.stack.node.client.getBlockNumber();
  const headHash = (await e.stack.node.client.getBlock({ blockNumber: head })).hash;
  assert.deepEqual([res.status, res.caughtUp, res.indexedHeight, res.indexedHash], ['SYNCING', true, head, headHash]);
  const n = (t: string, where = 'true') => e.num(db, `SELECT count(*) AS n FROM indexer.${t} WHERE ${where}`);
  assert.equal(await n('blocks'), Number(head - e.dep + 1n), 'one stored block per height');
  assert.equal(await n('pool_inits'), 2, 'pool A + TradeGuard pool');
  assert.equal(await n('swaps'), 2, 'our two swaps');
  assert.equal(await n('oracle_rounds'), 2, 'devstack round + ours');
  assert.ok((await n('position_mirrors')) >= 2);
  assert.equal(await n('raw_logs', `topics[2] = '${e.poolB}'`), 0, 'no pool B log stored');
  assert.equal(await n('pool_inits', `pool_id = '${e.poolB}'`), 0);
  assert.ok(res.logsDropped > 0, 'pool B positions/transfers arrive through the PositionManager filter and are dropped by decode');
  // tokenId: every stored Transfer id equals the salt of a stored ModifyPosition (never the PoolId)
  assert.equal(await n('nft_transfers t', `NOT EXISTS (SELECT 1 FROM indexer.position_mirrors m WHERE m.salt = '0x' || lpad(to_hex(t.token_id::bigint), 64, '0'))`), 0);
  assert.equal(await n('nft_transfers', `from_addr = '0x${'0'.repeat(40)}'`), 2, 'mints of pool A and of the TradeGuard pool (pool B mint dropped)');
  assert.equal(await n('nft_transfers', `from_addr <> '0x${'0'.repeat(40)}'`), 1, 'the later transfer of pool A\'s NFT is kept, pool B\'s is dropped');
  // every stored log equals the node's receipt log, and every log has its tx_meta
  for (const r of await e.q(db, 'SELECT tx_hash, log_index, topics::text[] AS topics, data, emitter FROM indexer.raw_logs')) {
    const rc = await e.stack.node.client.getTransactionReceipt({ hash: r['tx_hash'] as `0x${string}` });
    const l = rc.logs.find((x) => x.logIndex === r['log_index']);
    assert.ok(l, 'log exists in the receipt');
    assert.deepEqual([l.topics, l.data.toLowerCase(), l.address.toLowerCase()], [r['topics'], r['data'], r['emitter']]);
  }
  const order = await e.q(db, 'SELECT height::text AS h, log_index AS i FROM indexer.raw_logs ORDER BY ctid');
  assert.deepEqual(order, [...order].sort((a, b) => Number(BigInt(a['h'] as string) - BigInt(b['h'] as string)) || (a['i'] as number) - (b['i'] as number)), 'inserted in (block, logIndex) order');
  assert.equal(await n('raw_logs r', 'NOT EXISTS (SELECT 1 FROM indexer.tx_meta t WHERE t.tx_hash = r.tx_hash)'), 0);
  assert.deepEqual(await e.sync(db), { status: 'SYNCING', err: null, h: head.toString() });
  assert.deepEqual((await e.q(db, 'SELECT observed_head::text AS h, observed_head_hash AS hash FROM indexer.sync_state'))[0], { h: head.toString(), hash: headHash });
});

test('running the same range again is a no-op: identical data, no batch', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const before = await e.snapshot(db);
  const again = await e.run(w);
  assert.deepEqual([again.status, again.caughtUp, again.batches], ['SYNCING', true, 0]);
  assert.deepEqual(await e.snapshot(db), before);
});

test('restart mid-way continues from the checkpoint and ends with exactly the same data as one straight run (the late NFT transfer needs the token known from an earlier batch)', async () => {
  const { db, w } = await e.fresh();
  const first = await e.run(w, { maxRange: 5, maxBatches: 2 });
  assert.deepEqual([first.caughtUp, first.batches, first.indexedHeight], [false, 2, e.dep + 9n]);
  assert.equal(await e.num(db, 'SELECT count(*) AS n FROM indexer.blocks'), 10);
  assert.equal((await e.q(db, 'SELECT observed_head_hash AS hash FROM indexer.sync_state'))[0]?.['hash'], null, 'no head hash while the batch did not reach the head');
  const w2 = await db.asRole('indexer_writer'); // "new process": new connection, new client, same database
  const rest = await e.run(w2, { maxRange: 5 });
  assert.equal(rest.caughtUp, true);
  assert.ok(rest.batches >= 1);
  assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap);
});

test('two workers: the chain lock lets exactly one write; the other gets LOCK_HELD and touches nothing', async () => {
  const { db, w } = await e.fresh();
  const other = await db.asRole('indexer_writer');
  assert.equal(await tryLock(other, 31337), true, 'another worker is writing');
  const refused = await e.run(w);
  assert.deepEqual([refused.status, refused.batches], ['LOCK_HELD', 0]);
  assert.equal(await e.num(db, 'SELECT count(*) AS n FROM indexer.namespaces'), 0, 'refused worker wrote nothing, not even the namespace');
  await unlock(other, 31337);
  const [a, b] = await Promise.all([e.run(w), e.run(other)]); // a genuine race
  assert.ok([a.status, b.status].every((s) => s === 'SYNCING' || s === 'LOCK_HELD'), `${a.status} / ${b.status}`);
  assert.ok([a, b].some((r) => r.status === 'SYNCING' && r.caughtUp));
  assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap);
  const third = await db.asRole('indexer_writer');
  assert.equal(await tryLock(third, 31337), true, 'every run released the chain lock');
  await unlock(third, 31337);
});

test('RPC faults (hang, cut body, empty logs, 500): DEGRADED, checkpoint and data untouched; healthy again -> same data as a straight run', async () => {
  type Rule = Parameters<Proxy['setRule']>[0];
  const onLogs = (a: NonNullable<ReturnType<NonNullable<Rule>>>): Rule => (r) => (r.method === 'eth_getLogs' ? a : undefined);
  const faults: [string, Rule, string][] = [
    ['hang', onLogs({ fault: 'hang' }), 'rpc_unavailable'],
    ['cut body', onLogs({ fault: 'truncate' }), 'rpc_unavailable'],
    ['http 500', onLogs({ fault: 'status500' }), 'rpc_unavailable'],
    ['empty logs', onLogs({ result: () => [] }), 'logs_omitted'],
  ];
  for (const [name, rule, errorClass] of faults) {
    const { db, w } = await e.fresh();
    const proxy = await e.proxy();
    await e.run(w, { rpc: e.client(proxy.url), maxRange: 5, maxBatches: 1 });
    const before = await e.snapshot(db);
    proxy.setRule(rule);
    const bad = await e.run(w, { rpc: e.client(proxy.url, { timeoutMs: 200 }), maxRange: 500 });
    assert.deepEqual([name, bad.status, bad.errorClass, bad.caughtUp], [name, 'DEGRADED', errorClass, false]);
    assert.deepEqual(await e.snapshot(db), before, `${name}: checkpoint and data unchanged`);
    assert.deepEqual(await e.sync(db), { status: 'DEGRADED', err: errorClass, h: (e.dep + 4n).toString() });
    if (errorClass === 'rpc_unavailable') assert.ok(proxy.calls('eth_getLogs') >= 3, `${name}: the failed call was retried`);
    proxy.setRule(null);
    const ok = await e.run(w, { rpc: e.client(proxy.url) });
    assert.deepEqual([ok.status, ok.caughtUp], ['SYNCING', true]);
    assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap, `${name}: recovered to the same data`);
    assert.equal((await e.sync(db))?.['err'], null);
  }
});

test('logs of a pool outside the manifest are dropped even when the node returns them (filter removed by the proxy)', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  proxy.setRule((r) => (r.method === 'eth_getLogs' && (r.params[0] as { address?: string }).address === e.cfg.poolManager
    ? { params: (p) => [{ ...(p[0] as object), topics: [(p[0] as { topics: unknown[] }).topics[0]] }] } : undefined));
  const res = await e.run(w, { rpc: e.client(proxy.url) });
  assert.equal(res.status, 'SYNCING');
  const base = await e.reference;
  assert.ok(base && res.logsDropped > base.res.logsDropped, 'the extra pool B PoolManager logs were dropped by decode');
  assert.deepEqual(await e.snapshot(db), base?.snap, 'nothing of pool B stored');
});

test('wrong config: BLOCKED_CONFIG and nothing is written (wrong deployment hash, wrong chain)', async () => {
  const { parseManifest } = await import('../../src/ingest/config.ts');
  for (const [bad, code] of [
    [parseManifest({ ...e.manifest, pools: [e.manifest.pools[0]], deploymentBlockHash: `0x${'ab'.repeat(32)}` }, { expectedChainId: 31337 }), 'deployment_hash_mismatch'],
    [parseManifest({ ...e.manifest, pools: [e.manifest.pools[0]], chainId: 1 }, { expectedChainId: 1 }), 'chain_id_mismatch'],
  ] as const) {
    const { db, w } = await e.fresh();
    const res = await e.run(w, { cfg: bad });
    assert.deepEqual([res.status, res.errorClass, res.batches], ['BLOCKED_CONFIG', code, 0]);
    for (const t of ['namespaces', ...TABLES]) assert.equal(await e.num(db, `SELECT count(*) AS n FROM indexer.${t}`), 0, t);
  }
});

test('parentHash mismatch with an unchanged tip (a node contradicting itself): DEGRADED parent_hash_mismatch after the retries, earlier batches kept; once the node is consistent the run continues to the same data (inside a batch and at a batch boundary)', async () => {
  for (const [offset, expectedTip] of [[8n, e.dep + 4n], [5n, e.dep + 4n]] as const) {
    const { db, w } = await e.fresh();
    const proxy = await e.proxy();
    const bad = `0x${(e.dep + offset).toString(16)}`;
    proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === bad ? { result: (b) => ({ ...(b as object), parentHash: `0x${'cd'.repeat(32)}` }) } : undefined));
    const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 5 });
    assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'parent_hash_mismatch', 0], `offset ${offset}`);
    assert.equal(res.indexedHeight, expectedTip, 'the first batch is committed, the poisoned one is not');
    assert.deepEqual(await e.sync(db), { status: 'DEGRADED', err: 'parent_hash_mismatch', h: expectedTip.toString() });
    assert.equal(proxy.requests('eth_getBlockByNumber').filter((p) => p[0] === bad).length, 4, 'asked 1 + stallRetries(3) times, then gave up');
    proxy.setRule(null);
    const again = await e.run(w, { rpc: e.client(proxy.url), maxRange: 5 });
    assert.deepEqual([again.status, again.caughtUp], ['SYNCING', true], 'no resync: the next run just continues');
    assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap);
  }
});

test('a node that contradicts itself only ONCE per batch never stops the run (the stall counter restarts after every good batch)', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  const lied = new Set<string>();
  let wantLies = 0;
  // maxRange 5: the third header of every batch lies on its first request only; more batches than stallRetries
  proxy.setRule((r) => {
    if (r.method !== 'eth_getBlockByNumber' || typeof r.params[0] !== 'string') return undefined;
    const n = BigInt(r.params[0]);
    if (n < e.dep || (n - e.dep) % 5n !== 2n || lied.has(r.params[0])) return undefined;
    lied.add(r.params[0]); wantLies++;
    return { result: (b) => ({ ...(b as object), parentHash: `0x${'cd'.repeat(32)}` }) };
  });
  const res = await e.run(w, { rpc: e.client(proxy.url), maxRange: 5 });
  assert.deepEqual([res.status, res.caughtUp, res.errorClass], ['SYNCING', true, undefined]);
  assert.ok(wantLies > 4, `lied in ${wantLies} batches (more than stallRetries)`);
  assert.deepEqual(await e.snapshot(db), (await e.reference)?.snap);
});
