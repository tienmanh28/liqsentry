/**
 * P6 G4-FIX R-01: a node that is only BEHIND (head below our checkpoint, and the block it has at its head is the one we
 * stored) is not a reorg. Proxy "slow node" = the real chain with fewer blocks. Nothing may be orphaned, logged or
 * bumped; the pass is DEGRADED node_behind and tries again; it heals by itself, however far behind (also beyond W).
 * Chain 31337 only: K passes in a row of that state count as evm_revert (rewind to the node head, reason
 * head_regressed). Any other chain never rewinds from it. A head below ours with ANOTHER hash is a real reorg.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { parseManifest } from '../../src/ingest/config.ts';
import { newWorkerState } from '../../src/ingest/worker.ts';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { laggingNode } from '../helpers/proxy-rpc.ts';
import type { TestDb } from '../helpers/db-fixture.ts';
import { assertMatchesNode, ensureHeight, head, mine, oracleRound, orphans, reorg, reorgLog, reorgReasons, revert, snapshot, tailWithEvents } from '../helpers/reorg-chain.ts';

const W = 64;
let e: Env;
before(async () => { e = await setupEnv(19960); await ensureHeight(e, W + 20); });
after(async () => { await e?.teardown(); });

/** everything a false reorg would touch: checkpoint, revision, orphans, reorg_log, what the API view shows, status */
const state = async (db: TestDb) => ({
  sync: (await e.q(db, 'SELECT status, last_error_class AS err, indexed_height::text AS h, indexed_hash AS hash, dataset_revision::text AS rev FROM indexer.sync_state'))[0],
  orphans: await orphans(e, db),
  reorgLog: (await reorgLog(e, db)).length,
  rounds: await e.num(db, 'SELECT count(*) AS n FROM indexer.v_oracle_rounds'),
});
const untouched = (s: Awaited<ReturnType<typeof state>>) => ({ ...s, sync: { ...s.sync, status: undefined, err: undefined } });

for (const lag of [3n, BigInt(W + 6)]) {
  test(`node ${lag} block(s) behind our checkpoint${lag > BigInt(W) ? ` (more than W=${W})` : ''}: DEGRADED node_behind on every pass, nothing orphaned/logged/bumped, never RESYNC; the healed node gives the very same data`, async () => {
    const { db, w } = await e.fresh();
    await tailWithEvents(e, 3, 9000n + lag);
    assert.equal((await e.run(w)).caughtUp, true);
    const real = await head(e);
    const before = await state(db);
    const snap = await e.snapshot(db);
    const p = await e.proxy();
    p.setRule(laggingNode(() => real, () => lag));
    for (let i = 0; i < 4; i++) {
      const res = await e.run(w, { rpc: e.client(p.url) });
      assert.deepEqual([res.status, res.errorClass, res.reorgs, res.caughtUp], ['DEGRADED', 'node_behind', 0, false], `pass ${i}: ${res.message}`);
      assert.deepEqual(untouched(await state(db)), untouched(before), `pass ${i}: nothing written`);
      assert.deepEqual((await state(db)).sync, { ...before.sync, status: 'DEGRADED', err: 'node_behind' });
    }
    p.setRule(null);
    const healed = await e.run(w);
    assert.deepEqual([healed.status, healed.caughtUp, healed.reorgs], ['SYNCING', true, 0]);
    assert.deepEqual(await e.snapshot(db), snap, 'same data, same revision (0), same checkpoint');
    assert.equal((await state(db)).reorgLog, 0);
  });
}

test('a node that never reaches us still never leads to RESYNC_REQUIRED, and "behind" does not feed the reorg storm guard (maxReorgs 1, 5 passes)', async () => {
  const { db, w } = await e.fresh();
  assert.equal((await e.run(w)).caughtUp, true);
  const real = await head(e);
  const p = await e.proxy();
  p.setRule(laggingNode(() => real, () => BigInt(W) + 2n));
  const st = newWorkerState();
  for (let i = 0; i < 5; i++) {
    const res = await e.run(w, { rpc: e.client(p.url), maxReorgs: 1, state: st, regressPolls: 1000 });
    assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_behind', 0]);
  }
  assert.equal((await state(db)).sync?.['rev'], '0');
});

test('load-balanced RPC: two nodes, one 2 blocks behind, alternating per pass AND per request, chain growing: revision 0, no orphan, no reorg_log; healthy node afterwards = database equals node', async () => {
  for (const per of ['pass', 'request'] as const) {
    const { db, w } = await e.fresh();
    assert.equal((await e.run(w)).caughtUp, true);
    const p = await e.proxy();
    const st = newWorkerState();
    let calls = 0, real = await head(e);
    for (let i = 0; i < 8; i++) {
      await tailWithEvents(e, 1, 9500n + BigInt(i) + (per === 'pass' ? 0n : 100n));
      real = await head(e);
      const slow = per === 'pass' ? () => i % 2 === 1 : () => ++calls % 2 === 0;
      p.setRule(laggingNode(() => real, () => (slow() ? 2n : 0n)));
      const res = await e.run(w, { rpc: e.client(p.url), state: st, regressPolls: 1000 });
      assert.ok(res.status === 'SYNCING' || res.status === 'DEGRADED', `${per} ${i}: ${res.status} ${res.errorClass ?? ''} ${res.message ?? ''}`);
      const s = await state(db);
      assert.deepEqual([s.sync?.['rev'], s.orphans, s.reorgLog], ['0', 0, 0], `${per} run ${i}: ${JSON.stringify(s)}`);
    }
    p.setRule(null);
    assert.equal((await e.run(w)).caughtUp, true);
    assert.equal((await assertMatchesNode(e, db)).revision, 0n);
  }
});

test('REAL evm_revert on chain 31337: K=3 passes in a row of "node behind" change nothing (DEGRADED node_behind), the 3rd rewinds to the node head: reorg_log reason head_regressed, new tip unknown, revision +1', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const snap = await snapshot(e);
  const base = await head(e);
  await oracleRound(e, 301n); await oracleRound(e, 302n); await mine(e, 1);
  assert.equal((await e.run(w)).caughtUp, true);
  await assertMatchesNode(e, db);
  await revert(e, snap);
  const before = await state(db);
  const st = newWorkerState();
  for (const i of [1, 2]) {
    const res = await e.run(w, { state: st });
    assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_behind', 0], `poll ${i}: ${res.message}`);
    assert.deepEqual(untouched(await state(db)), untouched(before), `poll ${i}: nothing written yet`);
  }
  const res = await e.run(w, { state: st });
  assert.deepEqual([res.status, res.caughtUp, res.reorgs], ['SYNCING', true, 1], res.message);
  const m = await assertMatchesNode(e, db);
  assert.deepEqual([m.height, m.revision], [base, 1n]);
  assert.deepEqual(await reorgReasons(e, db), [{ rev: 1, reason: 'head_regressed', depth: 3, new_hash: null }]);
  assert.deepEqual([(await e.run(w, { state: st })).batches, st.behindPolls], [0, 0], 'a later pass is a plain no-op and the count starts over');
});

test('B1-01: a SLOW node on 31337 that is catching up (its head rises every poll, still below ours) is never taken for evm_revert: 6 polls with K=3, no rewind, no orphan, no reorg_log, no revision bump; a head that stops rising then counts again', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, 3, 9800n);
  assert.equal((await e.run(w)).caughtUp, true);
  const real = await head(e);
  const before = await state(db);
  const p = await e.proxy();
  const st = newWorkerState();
  let lag = 0n;
  p.setRule(laggingNode(() => real, () => lag));
  const pass = () => e.run(w, { rpc: e.client(p.url), state: st, regressPolls: 3 });
  for (const l of [7n, 6n, 5n, 4n, 3n, 2n]) {
    lag = l;
    const r = await pass();
    assert.deepEqual([`lag ${l}`, r.status, r.errorClass, r.reorgs], [`lag ${l}`, 'DEGRADED', 'node_behind', 0], r.message);
    assert.deepEqual(untouched(await state(db)), untouched(before), `lag ${l}: nothing written`);
  }
  // the head stops rising (lag 2 again, twice): those are polls 1..2 of a new streak, still no rewind; the 3rd rewinds
  for (const i of [1, 2]) assert.deepEqual([i, (await pass()).reorgs], [i, 0]);
  assert.equal((await state(db)).reorgLog, 0, 'two polls without the head rising: still nothing');
  assert.equal(st.behindPolls, 2, 'the streak counts only the polls in which the head did not rise');
  lag = 0n;
  p.setRule(null);
  const healed = await e.run(w, { state: st });
  assert.equal(healed.caughtUp, true, healed.message);
  const m = await assertMatchesNode(e, db);
  assert.deepEqual([m.height, m.revision], [real, 0n], 'the healed node: same tip, revision 0');
  assert.deepEqual([(await state(db)).reorgLog, await orphans(e, db)], [0, before.orphans]);
});

test('regressPolls is honoured (5), and a healthy pass in between starts the count over (3 behind, 1 healthy, 3 behind = still no rewind; the 5th in a row rewinds)', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, 3, 9700n);
  await e.run(w);
  const real = await head(e);
  const p = await e.proxy();
  const st = newWorkerState();
  const behind = laggingNode(() => real, () => 2n);
  const pass = async (slow: boolean) => { p.setRule(slow ? behind : null); return e.run(w, { rpc: e.client(p.url), state: st, regressPolls: 5 }); };
  for (const slow of [true, true, true, false, true, true, true]) {
    const r = await pass(slow);
    assert.equal(r.reorgs, 0, `${slow ? 'behind' : 'healthy'}: ${r.message}`);
  }
  assert.equal((await state(db)).reorgLog, 0, 'the healthy pass reset the count: still nothing');
  for (const i of [4, 5]) {
    const r = await pass(true);
    assert.deepEqual([i, r.status === 'SYNCING', r.reorgs], [i, i === 5, i === 5 ? 1 : 0], `${r.status} ${r.message ?? ''}`);
  }
  assert.deepEqual((await reorgReasons(e, db)).map((r) => r['reason']), ['head_regressed']);
});

test('any chain but 31337 never rewinds from "node behind" (pretended chain id via the proxy, 12 passes, a plain lag AND a real evm_revert): DEGRADED node_behind every time, nothing written', async () => {
  const cfg = parseManifest({ ...e.manifest, pools: [e.manifest.pools[0]], chainId: 11155111 }, { expectedChainId: 11155111 });
  const { db, w } = await e.fresh();
  const p = await e.proxy();
  const st = newWorkerState();
  const run = () => e.run(w, { cfg, rpc: e.client(p.url), state: st, regressPolls: 3 });
  const snap = await snapshot(e);
  await oracleRound(e, 401n); await oracleRound(e, 402n); await mine(e, 1);
  const real = await head(e);
  p.setRule(laggingNode(() => real, () => 0n, 11155111n));
  assert.equal((await run()).caughtUp, true);
  const before = await state(db);
  for (const how of ['lag', 'revert'] as const) {
    if (how === 'revert') await revert(e, snap);
    const top = await head(e);
    p.setRule(laggingNode(() => (how === 'lag' ? real : top), () => (how === 'lag' ? 2n : 0n), 11155111n));
    for (let i = 0; i < 12; i++) {
      const res = await run();
      assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_behind', 0], `${how} ${i}: ${res.message}`);
    }
    assert.deepEqual(untouched(await state(db)), untouched(before), `${how}: nothing written`);
  }
});

test('a REAL reorg whose new head is LOWER than ours (other hash at that height) is still repaired at once, reason reorg, even without a state object', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const snap = await snapshot(e);
  const base = await head(e);
  await oracleRound(e, 501n); await oracleRound(e, 502n); await mine(e, 1);
  assert.equal((await e.run(w)).caughtUp, true);
  await revert(e, snap);
  await oracleRound(e, 599n); // 1 new block above base: lower than our old head, another hash at base+1
  assert.equal(await head(e), base + 1n);
  const res = await e.run(w);
  assert.deepEqual([res.status, res.caughtUp, res.reorgs], ['SYNCING', true, 1], res.message);
  const m = await assertMatchesNode(e, db);
  assert.deepEqual([m.height, m.revision], [base + 1n, 1n]);
  assert.deepEqual((await reorgReasons(e, db)).map((r) => [r['reason'], r['depth']]), [['reorg', 3]]);
});

test('a node whose answer for our tip alternates forever (wrong, right, wrong, ...) is not a reorg and cannot loop the worker: DEGRADED node_flapping after maxReorgs looks, reorgs 0, nothing written, bounded calls', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const before = await state(db);
  const p = await e.proxy();
  const tipHex = `0x${(await head(e)).toString(16)}`;
  let calls = 0;
  p.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === tipHex && ++calls % 2 === 1 ? { result: (b) => ({ ...(b as object), hash: `0x${'ee'.repeat(32)}` }) } : undefined));
  const res = await e.run(w, { rpc: e.client(p.url), maxReorgs: 3 });
  assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_flapping', 0], res.message);
  assert.ok(calls <= 12, `bounded: ${calls} requests for the tip`);
  assert.deepEqual(untouched(await state(db)), untouched(before));
});

test('without a worker state there is no streak: even regressPolls 0 never rewinds from "node behind" (a one-shot caller cannot tell a revert from a slow node)', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const real = await head(e);
  const before = await state(db);
  const p = await e.proxy();
  p.setRule(laggingNode(() => real, () => 2n));
  for (let i = 0; i < 4; i++) {
    const res = await e.run(w, { rpc: e.client(p.url), regressPolls: 0 });
    assert.deepEqual([res.status, res.errorClass, res.reorgs], ['DEGRADED', 'node_behind', 0]);
  }
  assert.deepEqual(untouched(await state(db)), untouched(before));
});

// ---- G5 part 0 (G4F review leftovers): the observed head pair, the streak across other errors ----

test('G4F-R-01b: while the node is behind, observed_head and observed_head_hash are ONE consistent pair (the hash is the node\'s block at observed_head) - never the hash of a block above it', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, 3, 9800n);
  assert.equal((await e.run(w)).caughtUp, true);
  const real = await head(e);
  const p = await e.proxy();
  p.setRule(laggingNode(() => real, () => 3n));
  const pair = async () => (await e.q(db, 'SELECT observed_head::text AS h, observed_head_hash AS hash FROM indexer.sync_state'))[0] as { h: string; hash: string | null };
  const hashAt = async (h: string) => ((await (await fetch(e.stack.node.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: [`0x${BigInt(h).toString(16)}`, false] }) })).json()) as { result: { hash: string } }).result.hash;
  assert.deepEqual([(await pair()).h, (await pair()).hash === await hashAt((await pair()).h)], [String(real), true], 'a healthy pass: the pair is the real head');
  const res = await e.run(w, { rpc: e.client(p.url) });
  assert.equal(res.errorClass, 'node_behind');
  const after = await pair();
  assert.equal(after.h, String(real - 3n), 'observed_head is the node\'s low head');
  assert.equal(after.hash?.toLowerCase(), (await hashAt(after.h)).toLowerCase(), `observed_head_hash ${after.hash} is not the node's block at ${after.h} (the node showed it to us, so it is stored)`);
});

test('G4F-R-01c: the streak of "node behind" polls starts over when a pass ends for ANOTHER reason (RPC down, rate limited): 2 behind, 1 outage, then 2 behind is still no rewind; the 3rd in a row rewinds', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, 3, 9900n);
  assert.equal((await e.run(w)).caughtUp, true);
  const real = await head(e);
  const p = await e.proxy();
  const st = newWorkerState();
  const behind = laggingNode(() => real, () => 2n);
  const pass = async (rule: ReturnType<typeof laggingNode> | null) => { p.setRule(rule); return e.run(w, { rpc: e.client(p.url), state: st, regressPolls: 3 }); };
  const interruptions: [string, ReturnType<typeof laggingNode>, string][] = [
    ['an outage after the namespace is open (our tip cannot be read)', (r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === `0x${real.toString(16)}` ? { fault: 'status500' } : undefined), 'rpc_unavailable'],
    ['a config mismatch (another chain id)', laggingNode(() => real, () => 2n, 1n), 'chain_id_mismatch'],
  ];
  for (const [what, rule, cls] of interruptions) {
    for (const rule2 of [behind, behind]) assert.equal((await pass(rule2)).errorClass, 'node_behind');
    const pairBefore = JSON.stringify(await e.q(db, 'SELECT observed_head::text, observed_head_hash FROM indexer.sync_state'));
    const other = await pass(rule);
    assert.equal(JSON.stringify(await e.q(db, 'SELECT observed_head::text, observed_head_hash FROM indexer.sync_state')), pairBefore, `${what}: the observed pair is left alone`);
    assert.equal(other.errorClass, cls, `${what}: ${other.message}`);
    assert.equal(st.behindPolls, 0, `${what} in between: the count starts over`);
    for (const i of [1, 2]) { const r = await pass(behind); assert.deepEqual([what, i, r.errorClass, r.reorgs], [what, i, 'node_behind', 0], r.message); }
    assert.equal((await state(db)).reorgLog, 0, `two behind polls since ${what}: no rewind yet`);
    st.behindPolls = 0;
  }
  for (const rule2 of [behind, behind]) assert.equal((await pass(rule2)).errorClass, 'node_behind');
  const third = await pass(behind);
  assert.equal(third.reorgs, 1, `the 3rd in a row rewinds: ${third.message}`);
});
