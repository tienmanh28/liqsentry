/**
 * FB-5 / FB4-N1: one database may hold several chains (one ACTIVE namespace per chain id). The API serves one chain = one namespace
 * (db.ts SYNC_SQL), so EVERY data route must answer from that namespace only. R2-04 fixed the position history (pp7-07); this file
 * covers the other routes: pools, pool detail, swaps, liquidity, guard, activity and tx (and keeps the position routes as controls).
 *
 * Method: every route is called on the single-chain world FIRST (baseline), then a second active namespace (chain 1) is added that
 * collides on purpose with the served one: the same pool ids, PositionManager, oracle and router addresses, the same token id 8, the
 * same tx hash for one transaction (tx 3), block heights inside the served checkpoint, and an oracle round NEWER than the served one.
 * Each route must give exactly the baseline answer afterwards (status, data, page): no extra row, no duplicated row, no changed number.
 * A few absolute anchors make sure the baseline itself is the served chain's data.
 */
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { a20, addBlock, h32 } from '../helpers/fixtures.ts';
import {
  ORACLE, P1, P2, PM, POOL_MANAGER, ROUTER, U1, U2, ZERO, blockTime, seedDonate, seedInit, seedMirror, seedModify, seedRound, seedSwap, seedTransfer, seedTx, setSync, tx,
} from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Called, type Json } from '../helpers/api-world.ts';

const U3 = a20(0xb3);
const ONLY_B = 51; // a transaction that exists on the other chain only

/** route -> query (limit=100 so every list fits one page) */
const ROUTES: Record<string, string> = {
  pools: `/v1/pools?${SCOPE}&limit=100`,
  poolDetailP1: `/v1/pools/${P1}?${SCOPE}`,
  poolDetailP2: `/v1/pools/${P2}?${SCOPE}`,
  swapsP1: `/v1/pools/${P1}/swaps?${SCOPE}&limit=100`,
  swapsP2: `/v1/pools/${P2}/swaps?${SCOPE}&limit=100`,
  liquidityP1: `/v1/pools/${P1}/liquidity?${SCOPE}&limit=100`,
  guardP2: `/v1/pools/${P2}/guard?${SCOPE}`,
  activity: `/v1/activity?${SCOPE}&limit=100`,
  activityU1: `/v1/activity?${SCOPE}&limit=100&address=${U1}`,
  activityU3: `/v1/activity?${SCOPE}&limit=100&address=${U3}`,
  tx3: `/v1/tx/${tx(3)}?${SCOPE}`,
  txOnlyB: `/v1/tx/${tx(ONLY_B)}?${SCOPE}`,
  positionsU2: `/v1/positions?${SCOPE}&limit=100&owner=${U2}`,
  positionsU3: `/v1/positions?${SCOPE}&limit=100&owner=${U3}`,
  position8: `/v1/positions/8?${SCOPE}`,
  history8: `/v1/positions/8/history?${SCOPE}&limit=100`,
};

let t: ApiWorld;
let other: number;
const baseline: Record<string, Json> = {};
const shape = (r: Called): Json => ({ status: r.status, data: r.body.data ?? null, page: r.body.page ?? null, error: r.body.error?.code ?? null });

before(async () => {
  t = await bootWorld();
  for (const [k, path] of Object.entries(ROUTES)) baseline[k] = shape(await t.call(path));

  // the other chain (chain 1, ACTIVE): everything that could leak into a served answer
  const r = await t.owner.query<{ id: string }>(
    "INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES (1, 1, $1, $2, 'active') RETURNING id",
    [h32(0x9001), h32(0x9002)],
  );
  other = Number((r.rows[0] as { id: string }).id);
  const B = other;
  for (let h = 1; h <= 6; h++) await addBlock(t.owner, B, { hash: 0x700 + h, height: h, parent: h === 1 ? 0 : 0x700 + h - 1, time: blockTime(h) });
  await t.owner.query('INSERT INTO indexer.indexed_contracts (ns, role, address, start_block, code_digest) VALUES ($1,$2,$3,0,$4), ($1,$5,$6,0,$4), ($1,$7,$8,0,$4)',
    [B, 'pool_manager', POOL_MANAGER, h32(0xd1), 'position_manager', PM, 'mock_oracle', ORACLE]);
  const pool = 'INSERT INTO indexer.pools (ns, pool_id, currency0, currency1, fee, tick_spacing, hooks, oracle, max_dev_bps, max_age_s, hooked) VALUES ($1,$2,$3,$4,3000,60,$5,$6,$7,$8,$9)';
  await t.owner.query(pool, [B, P1, a20(1), a20(2), ZERO, null, null, null, false]);
  await t.owner.query(pool, [B, P2, a20(1), a20(2), a20(0xe1), ORACLE, 500, 3600, true]);
  await seedInit(t.owner, B, { height: 1, logIndex: 0, tx: 50, block: 0x701 }, { pool: P1 });
  await seedInit(t.owner, B, { height: 1, logIndex: 1, tx: 50, block: 0x701 }, { pool: P2 });
  await seedTransfer(t.owner, B, { height: 2, logIndex: 0, tx: 52, block: 0x702 }, { from: ZERO, to: U3, token: 8 });
  // same tx hash as the served chain's tx 3 (another chain may reuse a hash: different chain id, same nonce/data is not needed for a test)
  await seedSwap(t.owner, B, { height: 3, logIndex: 7, tx: 3, block: 0x703 }, { a0: '31337', a1: '-31337', fee: 31337 });
  await seedSwap(t.owner, B, { height: 3, logIndex: 8, tx: ONLY_B, block: 0x703 }, { pool: P2, a0: '31337', a1: '-31337', fee: 9999 });
  await seedModify(t.owner, B, { height: 3, logIndex: 9, tx: ONLY_B, block: 0x703 }, { delta: '31337', token: 8 });
  await seedMirror(t.owner, B, { height: 3, logIndex: 10, tx: ONLY_B, block: 0x703 }, { delta: '31337', token: 8 });
  await seedModify(t.owner, B, { height: 3, logIndex: 11, tx: ONLY_B, block: 0x703 }, { sender: ROUTER, delta: '31338', token: 7 });
  await seedDonate(t.owner, B, { height: 3, logIndex: 12, tx: ONLY_B, block: 0x703 }, { a0: '31337', a1: '31337' });
  await seedTx(t.owner, B, ONLY_B, U3, ROUTER);
  await seedTx(t.owner, B, 3, U3, ROUTER);
  // newer than the served round (served: height 5) so a missing ns filter in the guard picks THIS one
  await seedRound(t.owner, B, { height: 6, logIndex: 0, tx: 53, block: 0x706 }, { answer: '31337', updatedAt: blockTime(6) });
  await seedTx(t.owner, B, 53, U1, ORACLE);
  await setSync(t.owner, B, { height: 6, hash: 0x706, rev: 1, observed: 6 });
});
after(async () => { await t?.close(); });

const same = async (key: string): Promise<Json> => {
  const now = shape(await t.call(ROUTES[key] as string));
  assert.deepEqual(now, baseline[key], `${key}: a second active namespace must not change the answer`);
  return now;
};

test('FB4-N1 fixture: the other namespace is active and holds colliding rows', async () => {
  const q = async (sql: string, args: unknown[] = [other]): Promise<number> => ((await t.owner.query(sql, args)).rows[0] as { n: number }).n;
  assert.equal(await q("SELECT count(*)::int AS n FROM indexer.namespaces WHERE status = 'active'", []), 2);
  assert.equal(await q('SELECT count(*)::int AS n FROM indexer.v_swaps WHERE ns = $1'), 2);
  assert.equal(await q('SELECT count(*)::int AS n FROM indexer.v_pools WHERE ns = $1'), 2);
  assert.equal(await q('SELECT count(*)::int AS n FROM indexer.v_activity WHERE ns = $1'), 9);
  assert.equal(await q('SELECT count(*)::int AS n FROM indexer.v_oracle_rounds WHERE ns = $1'), 1);
});

test('FB4-N1 GET /v1/pools: served namespace only, each pool once', async () => {
  const r = await same('pools');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.map((p: Json) => p.poolId).sort(), [P1, P2].sort());
});

test('FB4-N1 GET /v1/pools/:poolId: state and volume of the served namespace', async () => {
  const r = await same('poolDetailP1');
  assert.equal(r.status, 200);
  assert.equal(r.data.volume.total.swapCount, '3');
  await same('poolDetailP2');
});

test('FB4-N1 GET /v1/pools/:poolId/swaps: served namespace only', async () => {
  const r = await same('swapsP1');
  assert.equal(r.data.length, 3);
  for (const s of r.data) assert.notEqual(s.amount0, '31337');
  await same('swapsP2');
});

test('FB4-N1 GET /v1/pools/:poolId/liquidity: served namespace only, no PositionManager-join duplicates', async () => {
  const r = await same('liquidityP1');
  for (const e of r.data) assert.ok(e.liquidityDelta !== '31337' && e.liquidityDelta !== '31338');
});

test('FB4-N1 GET /v1/pools/:poolId/guard: oracle round and fee split of the served namespace', async () => {
  const r = await same('guardP2');
  assert.equal(r.data.latestRound.answer, '200000000000');
  assert.ok(r.data.feeDistribution.every((f: Json) => f.fee !== 9999));
});

test('FB4-N1 GET /v1/activity (with and without ?address): served namespace only', async () => {
  const r = await same('activity');
  for (const e of r.data) assert.notEqual(e.txHash, tx(ONLY_B));
  await same('activityU1');
  const u3 = await same('activityU3');
  assert.deepEqual(u3.data, []);
});

test('FB4-N1 GET /v1/tx/:txHash: events and tx meta of the served namespace; a tx of the other chain only is not found', async () => {
  const r = await same('tx3');
  assert.equal(r.data.txFrom, U1);
  const b = await same('txOnlyB');
  assert.equal(b.error, 'NOT_FOUND');
});

test('FB4-N1 controls: position routes (already namespace-filtered) stay unchanged', async () => {
  for (const k of ['positionsU2', 'positionsU3', 'position8', 'history8']) await same(k);
});
