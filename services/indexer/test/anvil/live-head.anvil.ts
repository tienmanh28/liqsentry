/**
 * P7-E2: the lag a client sees must be measured against the chain as it is when the batch is written, not as it was when the run began.
 * On 24/12/2026 a 44-minute catch-up on the hosted worker ended with "in sync, lag 0" while the chain was 49 blocks further. Here the
 * chain moves WHILE a run is reading (the proxy mines before it answers), against a real node and a real PostgreSQL.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { classifySync } from '../../src/api/meta.ts';
import { setupEnv, type Env } from '../helpers/ingest-env.ts';
import type { TestDb } from '../helpers/db-fixture.ts';
import { assertMatchesNode, mine } from '../helpers/reorg-chain.ts';

let e: Env;
before(async () => { e = await setupEnv(19950); });
after(async () => { await e?.teardown(); });

const nodeHead = async (): Promise<bigint> => BigInt(await e.client().call<string>('eth_blockNumber', []));

/** what the API would answer from the stored row, right now */
async function answer(db: TestDb): Promise<{ syncStatus: string; lagBlocks: string | null; indexed: bigint; observed: bigint }> {
  const r = (await e.q(db, `SELECT s.ns::int AS ns, s.status, s.indexed_height::text AS indexed, s.observed_head::text AS observed, s.last_error_class AS err FROM indexer.sync_state s`))[0] as Record<string, string | null>;
  const c = classifySync({
    ns: 1, chainId: '31337', status: String(r['status']), indexedHeight: r['indexed'] ?? null, indexedHash: null, indexedIsCanonical: true, datasetRevision: '0',
    observedHead: r['observed'] ?? null, observedHeadHash: null, lastErrorClass: r['err'] ?? null, updatedAt: '', ageSeconds: 0,
  }, { confirmations: 0n, staleAfterS: 60 });
  return { syncStatus: c.syncStatus, lagBlocks: c.lagBlocks, indexed: BigInt(r['indexed'] as string), observed: BigInt(r['observed'] as string) };
}

test('the chain grows by 7 while the last batch is being read: the row says 7 behind, not "in sync"', async () => {
  const { db, w } = await e.fresh();
  const p = await e.proxy();
  let grown = false;
  p.setRule((r) => { if (r.method !== 'eth_getLogs' || grown) return undefined; grown = true; return { before: async () => { await mine(e, 7); } }; });
  const r = await e.run(w, { rpc: e.client(p.url), maxBatches: 1, maxRange: 500 });
  assert.equal(r.batches, 1);
  const a = await answer(db);
  assert.equal(a.observed, await nodeHead(), 'the head in the row is the chain now');
  assert.deepEqual([a.syncStatus, a.lagBlocks], ['CATCHING_UP', '7']);
});

test('a run ends only when it has reached the chain as it is now: then "in sync, lag 0" is true, and the data equals the node', async () => {
  const { db, w } = await e.fresh();
  const p = await e.proxy();
  let left = 3;
  p.setRule((r) => { if (r.method !== 'eth_getLogs' || left === 0) return undefined; left--; return { before: async () => { await mine(e, 5); } }; });
  const r = await e.run(w, { rpc: e.client(p.url), maxRange: 500 });
  assert.equal(r.caughtUp, true);
  const a = await answer(db);
  assert.deepEqual([a.syncStatus, a.lagBlocks, a.indexed], ['READY', '0', await nodeHead()]);
  await assertMatchesNode(e, db);
});

test('a balanced endpoint that now answers with a LOWER head does not end the run early', async () => {
  const { db, w } = await e.fresh();
  await mine(e, 4);
  const p = await e.proxy();
  let asked = 0;
  p.setRule((r) => (r.method === 'eth_blockNumber' && ++asked > 1 ? { result: () => '0x1' } : undefined));
  const r = await e.run(w, { rpc: e.client(p.url), maxRange: 3 });
  assert.ok(asked > 1);
  assert.deepEqual([r.caughtUp, r.indexedHeight], [true, await nodeHead()]);
  await assertMatchesNode(e, db);
});
