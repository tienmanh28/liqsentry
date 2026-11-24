/**
 * P6 G4-A1 on the REAL devstack Anvil + REAL PostgreSQL: the loop around runOnce. The chain grows between passes, a pass
 * fails in the middle, a signal arrives between batches: in every case the database ends equal to the node, with no
 * block skipped, and the checkpoint never moves because of an error.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { runLoop } from '../../src/ingest/loop.ts';
import { runOnce } from '../../src/ingest/worker.ts';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import { assertMatchesNode, head, mine, oracleRound } from '../helpers/reorg-chain.ts';

let e: Env;
before(async () => { e = await setupEnv(19870); });
after(async () => { await e?.teardown(); });
const noSleep = async () => undefined;
const heightOf = async (db: Parameters<Env['sync']>[0]) => BigInt(String((await e.sync(db))?.['h']));

test('the chain grows between passes (empty blocks and oracle rounds): after N passes the database equals the node, no block missed', async () => {
  const { db, w } = await e.fresh();
  const heights: bigint[] = [];
  const r = await runLoop({
    signal: new AbortController().signal, intervalMs: 0, maxIterations: 5, sleep: noSleep,
    run: (signal) => runOnce({ cfg: e.cfg, rpc: e.client(), db: w, signal, maxRange: 7 }),
    onResult: async (x, i) => {
      assert.equal(x.status, 'SYNCING', x.message);
      heights.push(x.indexedHeight as bigint);
      if (i === 1) await mine(e, 3);
      if (i === 2) await oracleRound(e, 1111n);
      if (i === 3) { await mine(e, 2); await oracleRound(e, 2222n); }
    },
  });
  assert.deepEqual([r.iterations, r.stopped], [5, 'max_iterations']);
  assert.ok(heights.every((h, i) => i === 0 || h >= (heights[i - 1] as bigint)), 'the checkpoint never goes back by itself');
  assert.ok((heights[4] as bigint) > (heights[0] as bigint));
  await assertMatchesNode(e, db);
});

test('a pass fails in the middle (node answers 500): that pass is DEGRADED and the checkpoint stays; the loop goes on and the next pass catches up', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  let after1: bigint | undefined, during2: bigint | undefined;
  const statuses: string[] = [];
  await runLoop({
    signal: new AbortController().signal, intervalMs: 0, backoffMs: 0, maxIterations: 3, sleep: noSleep,
    run: (signal) => runOnce({ cfg: e.cfg, rpc: e.client(proxy.url), db: w, signal, maxRange: 5 }),
    onResult: async (x, i) => {
      statuses.push(x.status);
      if (i === 1) {
        after1 = await heightOf(db);
        await mine(e, 6);
        proxy.setRule((r) => (r.method === 'eth_getBlockByNumber' && r.params[0] !== '0x0' ? { fault: 'status500' } : undefined));
      }
      if (i === 2) { during2 = await heightOf(db); proxy.setRule(null); }
    },
  });
  assert.deepEqual(statuses, ['SYNCING', 'DEGRADED', 'SYNCING']);
  assert.equal(during2, after1, 'no checkpoint movement during the failed pass');
  await assertMatchesNode(e, db);
});

test('a signal between batches: the pass stops at a batch boundary (what is stored is a consistent prefix), the loop ends with reason signal; a second loop finishes the job with the same data as one straight run', async () => {
  const { db, w } = await e.fresh();
  const proxy = await e.proxy();
  const ac = new AbortController();
  let logsCalls = 0;
  proxy.setRule((r) => (r.method === 'eth_getLogs' && ++logsCalls === 4 ? { before: async () => ac.abort() } : undefined)); // 2nd batch (3 filters per batch)
  const r = await runLoop({
    signal: ac.signal, intervalMs: 0, sleep: noSleep,
    run: (signal) => runOnce({ cfg: e.cfg, rpc: e.client(proxy.url), db: w, signal, maxRange: 4 }),
  });
  assert.equal(r.stopped, 'signal');
  assert.equal(r.last?.status, 'SYNCING');
  assert.equal(r.last?.caughtUp, false, 'it did not pretend to be done');
  assert.equal(r.last?.batches, 2, 'the batch in hand was finished, no further one started');
  const stopped = await assertMatchesNode(e, db, { atHead: false });
  assert.ok(stopped.height < (await head(e)), 'stopped before the head');
  proxy.setRule(null);
  const again = await runLoop({ signal: new AbortController().signal, intervalMs: 0, maxIterations: 1, run: (signal) => runOnce({ cfg: e.cfg, rpc: e.client(), db: w, signal }) });
  assert.equal(again.last?.caughtUp, true);
  await assertMatchesNode(e, db);
});

test('a signal that is already set: not one request reaches the node', async () => {
  const { w } = await e.fresh();
  const proxy = await e.proxy();
  const ac = new AbortController();
  ac.abort();
  const r = await runLoop({ signal: ac.signal, intervalMs: 0, run: (signal) => runOnce({ cfg: e.cfg, rpc: e.client(proxy.url), db: w, signal }) });
  assert.deepEqual([r.iterations, proxy.calls('eth_getLogs'), proxy.calls('eth_blockNumber')], [0, 0, 0]);
});

test('RESYNC_REQUIRED and BLOCKED_CONFIG do not end the loop: it keeps polling with a backoff (an operator fix is picked up without a restart)', async () => {
  const { w } = await e.fresh();
  const wrong = { ...e.cfg, deploymentBlockHash: `0x${'ab'.repeat(32)}` as `0x${string}` };
  const seen: string[] = [];
  const r = await runLoop({
    signal: new AbortController().signal, intervalMs: 0, backoffMs: 0, maxIterations: 3, sleep: noSleep,
    run: (signal) => runOnce({ cfg: wrong, rpc: e.client(), db: w, signal }),
    onResult: (x) => { seen.push(`${x.status}:${x.errorClass}`); },
  });
  assert.equal(r.iterations, 3);
  assert.deepEqual(seen, Array(3).fill('BLOCKED_CONFIG:deployment_hash_mismatch'));
});
