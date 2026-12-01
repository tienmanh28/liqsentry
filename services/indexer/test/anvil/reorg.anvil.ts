/**
 * P6 G4: reorg handling of the worker on the REAL devstack (own Anvil) into REAL PostgreSQL (indexer_writer).
 * anvil_reorg is always called with exactly ONE replacement transaction (one oracle round). Old-branch events are
 * oracle rounds in the replaced blocks; after repair the read model must show exactly the node's rounds.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { newWorkerState } from '../../src/ingest/worker.ts';
import { assertMatchesNode, ensureHeight, hashAt, head, mine, oracleRound, orphans, reorg, reorgLog, reorgReasons, revert, snapshot, tailWithEvents } from '../helpers/reorg-chain.ts';

const W = 64;
let e: Env;
before(async () => { e = await setupEnv(19800); await ensureHeight(e, W + 12); });
after(async () => { await e?.teardown(); });

for (const depth of [1, 2, W]) {
  test(`shallow reorg of ${depth} block(s): canonical = new chain, old events gone from the view (not deleted), revision +1 each time, re-run is a no-op`, async () => {
    const { db, w } = await e.fresh();
    await tailWithEvents(e, depth, 100n);
    assert.equal((await e.run(w, {})).caughtUp, true);
    const synced = await assertMatchesNode(e, db);
    const oldTip = await hashAt(e, synced.height);
    const roundsBefore = await e.num(db, 'SELECT count(*) AS n FROM indexer.v_oracle_rounds');

    for (const round of [1, 2]) {
      const before = await head(e);
      await reorg(e, depth, 5000n + BigInt(round));
      assert.equal(await head(e), before, 'anvil_reorg keeps the height');
      const res = await e.run(w, {});
      assert.deepEqual([res.status, res.caughtUp, res.errorClass], ['SYNCING', true, undefined], `round ${round}: ${res.message}`);
      const now = await assertMatchesNode(e, db);
      assert.equal(now.revision, BigInt(round), 'datasetRevision +1 per reorg');
      const log = await reorgLog(e, db);
      assert.equal(log.length, round);
      const last = log[round - 1] as Record<string, unknown>;
      assert.deepEqual([last['rev'], last['depth'], last['ah']], [round, depth, (before - BigInt(depth)).toString()]);
      assert.equal(last['new_hash'], await hashAt(e, before), 'the log names the node\'s new tip');
      if (round === 1) assert.equal(last['old_hash'], oldTip);
      assert.equal(await orphans(e, db), depth * round, 'replaced blocks are kept as orphans, never deleted');
      // the old events are still stored, but only the new branch\'s single round is visible in place of them
      if (round === 1) assert.equal(await e.num(db, 'SELECT count(*) AS n FROM indexer.v_oracle_rounds'), roundsBefore - Math.min(depth, 3) + 1);
      assert.ok((await e.num(db, 'SELECT count(*) AS n FROM indexer.oracle_rounds')) > (await e.num(db, 'SELECT count(*) AS n FROM indexer.v_oracle_rounds')));
      const snap = await e.snapshot(db);
      const again = await e.run(w, {});
      assert.deepEqual([again.status, again.batches], ['SYNCING', 0]);
      assert.deepEqual(await e.snapshot(db), snap, 're-running changes nothing');
      await tailWithEvents(e, depth, 200n + BigInt(round * 10)); // fresh old-branch events for the next round
      assert.equal((await e.run(w, {})).caughtUp, true);
      assert.equal((await assertMatchesNode(e, db)).revision, BigInt(round), 'plain growth is not a reorg: the revision stays');
    }
  });
}

// CHANGED in P6 G4-FIX (R-01): a shorter node chain with the same blocks is a slow node or an evm_revert; on Anvil it is a
// revert only after regressPolls polls in a row (here 1). The full story (K=3, other chains, real reorgs) is in node-behind.anvil.ts.
test('the chain got SHORTER (snapshot/revert, regressPolls 1): rewind to the fork point, new tip unknown (new_hash NULL), reason head_regressed, nothing left above', async () => {
  const { db, w } = await e.fresh();
  await e.run(w, {});
  const snap = await snapshot(e);
  const base = await head(e);
  await oracleRound(e, 301n); await oracleRound(e, 302n); await mine(e, 1);
  assert.equal((await e.run(w, {})).caughtUp, true);
  await assertMatchesNode(e, db);
  await revert(e, snap);
  const res = await e.run(w, { state: newWorkerState(), regressPolls: 1 });
  assert.deepEqual([res.status, res.caughtUp], ['SYNCING', true], res.message);
  const m = await assertMatchesNode(e, db);
  assert.equal(m.height, base);
  const last = (await reorgLog(e, db)).at(-1) as Record<string, unknown>;
  assert.deepEqual([last['depth'], last['ah'], last['new_hash']], [3, base.toString(), null]);
  assert.deepEqual((await reorgReasons(e, db)).map((r) => r['reason']), ['head_regressed']);
});

test(`a reorg deeper than W=${W} (${W + 1} blocks): RESYNC_REQUIRED, nothing repaired, nothing deleted, later runs refuse`, async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, W + 1, 400n);
  await e.run(w, {});
  await assertMatchesNode(e, db);
  const before = await e.snapshot(db);
  await reorg(e, W + 1, 6000n);
  const res = await e.run(w, {});
  assert.deepEqual([res.status, res.errorClass], ['RESYNC_REQUIRED', 'reorg_too_deep'], res.message);
  assert.deepEqual(await e.snapshot(db), before, 'checkpoint, blocks and facts untouched');
  assert.equal((await reorgLog(e, db)).length, 0);
  assert.deepEqual(await e.sync(db), { status: 'RESYNC_REQUIRED', err: 'reorg_too_deep', h: before['sync'] === undefined ? '' : ((before['sync'] as Record<string, string>)['h'] as string) });
  const again = await e.run(w, {});
  assert.deepEqual([again.status, again.errorClass, again.batches], ['RESYNC_REQUIRED', 'resync_pending', 0]);
  assert.deepEqual(await e.snapshot(db), before);
});

test('a node that keeps changing the tip hash cannot loop the worker: reorg_storm after maxReorgs repairs, DEGRADED, state consistent', async () => {
  const { db, w } = await e.fresh();
  await e.run(w, {});
  const proxy = await e.proxy();
  let seq = 0;
  const tipHex = `0x${(await head(e)).toString(16)}`;
  proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === tipHex
    ? { result: (b) => ({ ...(b as object), hash: `0x${(++seq).toString(16).padStart(64, 'a')}` }) } : undefined));
  const res = await e.run(w, { rpc: e.client(proxy.url), maxReorgs: 3 });
  assert.deepEqual([res.status, res.errorClass], ['DEGRADED', 'reorg_storm'], res.message);
  assert.equal((await reorgLog(e, db)).length, 3, 'exactly maxReorgs repairs happened, each its own log row');
  proxy.setRule(null);
  assert.equal((await e.run(w, {})).caughtUp, true);
  await assertMatchesNode(e, db);
});

test('RPC outage at ANY point of the reorg handling leaves no half state; the next healthy run repairs it', async () => {
  for (const from of [1, 2, 3, 4, 5, 6, 8]) {
    const { db, w } = await e.fresh();
    await tailWithEvents(e, 3, 500n);
    await e.run(w, {});
    await reorg(e, 3, 7000n + BigInt(from));
    const before = await e.snapshot(db);
    const proxy = await e.proxy();
    let n = 0;
    proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && ++n >= from ? { fault: 'status500' } : undefined));
    const res = await e.run(w, { rpc: e.client(proxy.url) });
    assert.equal(res.status, 'DEGRADED', `outage from call ${from}: ${res.message}`);
    const rows = await reorgLog(e, db);
    if (rows.length === 0) assert.deepEqual(await e.snapshot(db), before, `no half state (outage from call ${from})`);
    else assert.equal(rows.length, 1, 'or the whole repair is there, once');
    proxy.setRule(null);
    assert.equal((await e.run(w, {})).caughtUp, true);
    const m = await assertMatchesNode(e, db);
    assert.equal(m.revision, 1n);
  }
});

test('a failure INSIDE the repair transaction (worker level) rolls back every orphan flag and the checkpoint; the worker is usable afterwards', async () => {
  const { db, w } = await e.fresh();
  await tailWithEvents(e, 3, 600n);
  await e.run(w, {});
  await reorg(e, 3, 8000n);
  const before = await e.snapshot(db);
  await db.owner.query(`CREATE FUNCTION indexer.boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom' USING ERRCODE = 'XX001'; END $$;
                        CREATE TRIGGER boom BEFORE INSERT ON indexer.reorg_log FOR EACH ROW EXECUTE FUNCTION indexer.boom()`);
  await assert.rejects(e.run(w, {}), /boom/);
  assert.deepEqual(await e.snapshot(db), before, 'orphan flags and checkpoint rolled back');
  assert.equal(await orphans(e, db), 0);
  await db.owner.query('DROP TRIGGER boom ON indexer.reorg_log');
  assert.equal((await e.run(w, {})).caughtUp, true);
  await assertMatchesNode(e, db);
});

test('CasLost at worker level: someone else moved the dataset revision between our read and our write -> DEGRADED cas_lost, nothing of ours is stored; the next run recovers', async () => {
  for (const [label, method] of [['during the repair', 'eth_getBlockByNumber'], ['during a forward batch', 'eth_getLogs']] as const) {
    const { db, w } = await e.fresh();
    await tailWithEvents(e, 2, 700n);
    if (method === 'eth_getLogs') await e.run(w, { maxBatches: 1, maxRange: 5 });
    else { await e.run(w, {}); await reorg(e, 2, 9000n); }
    const before = await e.snapshot(db);
    const proxy = await e.proxy();
    let done = false, tipCalls = 0;
    const tipHex = `0x${(await head(e)).toString(16)}`;
    // repair: the 2nd header request for the tip height is the start of the ancestor walk (the 1st is the tip check), i.e. after our checkpoint read
    proxy.setRule((r) => (r.method === method && !done && (method !== 'eth_getBlockByNumber' || (r.params[0] === tipHex && ++tipCalls === 2)) ? { before: async () => { done = true; await db.owner.query('UPDATE indexer.sync_state SET dataset_revision = dataset_revision + 1'); } } : undefined));
    const res = await e.run(w, { rpc: e.client(proxy.url), ...(method === 'eth_getLogs' ? { maxRange: 5 } : {}) });
    assert.deepEqual([res.status, res.errorClass], ['DEGRADED', 'cas_lost'], `${label}: ${res.message}`);
    const after = await e.snapshot(db);
    assert.deepEqual({ ...after, sync: undefined }, { ...before, sync: undefined }, `${label}: no block or fact of the lost run is stored`);
    assert.equal(((after['sync'] as Record<string, string>)['rev'] as string), String(BigInt((before['sync'] as Record<string, string>)['rev'] as string) + 1n));
    assert.equal((await reorgLog(e, db)).length, 0);
    proxy.setRule(null);
    assert.equal((await e.run(w, {})).caughtUp, true, label);
    await assertMatchesNode(e, db);
  }
});

test('the tip hash differs for ONE request only (a flapping node): nothing is repaired, no revision bump, no orphan, the run completes', async () => {
  const { db, w } = await e.fresh();
  await e.run(w, {});
  const before = await e.snapshot(db);
  const proxy = await e.proxy();
  const tipHex = `0x${(await head(e)).toString(16)}`;
  let seen = 0;
  proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === tipHex && ++seen === 1 ? { result: (b) => ({ ...(b as object), hash: `0x${'ee'.repeat(32)}` }) } : undefined));
  const res = await e.run(w, { rpc: e.client(proxy.url) });
  // CHANGED in P6 G4-FIX: reorgs counts REAL reorgs only; the flapping answer is looked at again and counted as nothing (was 1)
  assert.deepEqual([res.status, res.caughtUp, res.reorgs], ['SYNCING', true, 0], res.message);
  assert.deepEqual(await e.snapshot(db), before, 'the data and the revision did not move');
  assert.equal((await reorgLog(e, db)).length, 0);
  assert.equal(await orphans(e, db), 0);
});

test('the node\'s chain gets reverted DURING the run (after the config check; regressPolls 1): the head is read again after the rewind, the run ends caught up', async () => {
  const { db, w } = await e.fresh();
  await e.run(w);
  const snap = await snapshot(e);
  const base = await head(e);
  await mine(e, 2);
  await e.run(w);
  const proxy = await e.proxy();
  const tipHex = `0x${(await head(e)).toString(16)}`;
  let fired = false;
  // the first request for the stored tip (the tip check, after verifyChain read the old head) finds the chain already reverted
  proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] === tipHex && !fired ? { before: async () => { fired = true; await revert(e, snap); } } : undefined));
  const res = await e.run(w, { rpc: e.client(proxy.url), state: newWorkerState(), regressPolls: 1 });
  assert.deepEqual([res.status, res.caughtUp, res.reorgs], ['SYNCING', true, 1], res.message);
  assert.equal((await assertMatchesNode(e, db)).height, base);
});
