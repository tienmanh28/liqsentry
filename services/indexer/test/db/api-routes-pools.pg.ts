/**
 * P6 G5: the pool routes over the real views (seedWorld + the TradeGuard pool P2): /pools, /pools/:id, /swaps, /liquidity, /guard,
 * the response envelope and meta, the scope rules and the worker-state mapping.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addBlock, h32 } from '../helpers/fixtures.ts';
import { LOCKER, ORACLE, P1, P2, PM, ROUTER, U1, U2, blockTime, seedRound, setSync, tx } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld } from '../helpers/api-world.ts';

let t: ApiWorld;
before(async () => { t = await bootWorld(); });
after(async () => { await t?.close(); });
const get = (p: string) => t.call(p);

test('envelope: data + meta with every field the UI needs; the answer is stamped with the as-of block of ONE snapshot', async () => {
  const r = await get(`/v1/pools?${SCOPE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['data', 'meta', 'page']);
  const m = r.body.meta;
  assert.deepEqual([m.apiVersion, m.chainId, m.deploymentId, m.datasetRevision, m.syncStatus, m.coverage, m.source, m.consensusFinality], ['1', '31337', 'd-a1b2c3d4', '3', 'READY', 'completeThroughAsOf', 'canonical-indexer', 'unknown']);
  assert.deepEqual(m.asOf, { number: '6', hash: h32(6) });
  assert.deepEqual(m.indexedThrough, m.asOf);
  assert.deepEqual(m.observedHead, { number: '6', hash: h32(6) });
  assert.deepEqual([m.worker.status, m.worker.stale, m.worker.lagBlocks, m.confirmationPolicy.depth], ['SYNCING', false, '0', '0']);
  assert.match(m.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('/pools lists the pools that were initialized, newest first, with their key and the TradeGuard parameters', async () => {
  const r = await get(`/v1/pools?${SCOPE}`);
  assert.deepEqual(r.body.data, [
    { poolId: P2, currency0: '0x' + '1'.padStart(40, '0'), currency1: '0x' + '2'.padStart(40, '0'), fee: 3000, tickSpacing: 60, hooks: '0x' + 'e1'.padStart(40, '0'), hooked: true, oracle: ORACLE, maxDevBps: 500, maxAgeS: 3600, initializedAt: { number: '6', hash: h32(6) } },
    { poolId: P1, currency0: '0x' + '1'.padStart(40, '0'), currency1: '0x' + '2'.padStart(40, '0'), fee: 3000, tickSpacing: 60, hooks: '0x' + '0'.padStart(40, '0'), hooked: false, oracle: null, maxDevBps: null, maxAgeS: null, initializedAt: { number: '1', hash: h32(1) } },
  ]);
  assert.deepEqual(r.body.page, { limit: 25, nextCursor: null });
});

test('/pools/:id: key, latest price state from the last swap, per-currency volume with its methodology (no USD, no TVL, no APY)', async () => {
  const r = await get(`/v1/pools/${P1}?${SCOPE}`);
  assert.equal(r.status, 200);
  const d = r.body.data;
  assert.deepEqual([d.poolId, d.fee, d.tickSpacing, d.hooked], [P1, 3000, 60, false]);
  assert.deepEqual(d.state, { source: 'swap', sqrtPriceX96: '79228162514264337593543950336', tick: 4, liquidity: '1000000', block: { number: '4', hash: h32(4) }, logIndex: 0 });
  assert.deepEqual(d.volume.total, { swapCount: '3', currency0: '160', currency1: '260' });
  assert.deepEqual(d.volume.days, [
    { dayStart: String(20_001 * 86_400), swapCount: '1', currency0: '50', currency1: '40' },
    { dayStart: String(20_000 * 86_400), swapCount: '2', currency0: '110', currency1: '220' },
  ]);
  assert.match(JSON.stringify(r.body.meta.methodology), /gross sum of absolute swap amounts/);
  for (const banned of ['usd', 'tvl', 'apy', 'apr']) assert.ok(!JSON.stringify(d).toLowerCase().includes(banned), banned);
});

test('/pools/:id: an unknown pool is 404 NOT_FOUND (with the meta), a malformed id is 400, capital hex digits name the same pool', async () => {
  const none = await get(`/v1/pools/${h32(0x99)}?${SCOPE}`);
  assert.deepEqual([none.status, none.body.error.code, none.body.error.retryable], [404, 'NOT_FOUND', false]);
  assert.ok(none.body.meta.asOf, 'errors keep the meta');
  for (const bad of ['0x12', P1.slice(2), `${P1}00`, 'nope', '%27%20OR%201=1']) {
    const r = await get(`/v1/pools/${bad}?${SCOPE}`);
    assert.deepEqual([r.status, r.body.error.code, r.body.error.details.field], [400, 'INVALID_INPUT', 'poolId'], bad);
  }
  const upper = await get(`/v1/pools/0x${P1.slice(2).toUpperCase()}?${SCOPE}`);
  assert.deepEqual([upper.status, upper.body.data.poolId], [200, P1]);
});

test('/swaps: newest first, amounts as strings, who sent it (event sender) and who paid for it (tx sender); the orphan swap never shows', async () => {
  const r = await get(`/v1/pools/${P1}/swaps?${SCOPE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.map((s: { block: { number: string }; logIndex: number }) => [s.block.number, s.logIndex]), [['4', 0], ['3', 1], ['3', 0]]);
  assert.deepEqual(r.body.data[2], {
    block: { number: '3', hash: h32(3), time: blockTime(3) }, txHash: tx(3), txIndex: 0, logIndex: 0, eventSender: ROUTER, txFrom: U1,
    amount0: '-100', amount1: '200', sqrtPriceX96: '79228162514264337593543950400', tick: 5, liquidity: '1000000', fee: 3000,
  });
  assert.equal(r.body.data[0].txFrom, U2);
  assert.ok(!JSON.stringify(r.body).includes('7777'), 'orphan swap');
  assert.equal((await get(`/v1/pools/${P2}/swaps?${SCOPE}`)).body.data[1].txFrom, U1);
  assert.equal((await get(`/v1/pools/${P2}/swaps?${SCOPE}`)).body.data[0].txFrom, null, 'no tx meta for that tx: null, not a guess');
});

test('/liquidity: the delta with the PositionManager tokenId and the mirror locker; a ModifyLiquidity of another sender has no tokenId', async () => {
  const r = await get(`/v1/pools/${P1}/liquidity?${SCOPE}`);
  assert.equal(r.status, 200);
  const row = (n: string, li: number) => r.body.data.find((x: { block: { number: string }; logIndex: number }) => x.block.number === n && x.logIndex === li);
  assert.deepEqual(r.body.data.map((x: { block: { number: string }; logIndex: number }) => `${x.block.number}/${x.logIndex}`), ['6/0', '5/2', '5/1', '5/0', '2/0']);
  assert.deepEqual(row('2', 0), { block: { number: '2', hash: h32(2), time: blockTime(2) }, txHash: tx(2), txIndex: 0, logIndex: 0, eventSender: PM, tickLower: -60, tickUpper: 60, liquidityDelta: '1000', salt: h32(7), tokenId: '7', locker: LOCKER });
  assert.deepEqual([row('5', 0).tokenId, row('5', 0).liquidityDelta, row('5', 0).locker], ['7', '-400', null]);
  assert.deepEqual([row('5', 1).tokenId, row('5', 1).tickLower, row('5', 1).tickUpper], ['9', -120, 120]);
  assert.deepEqual([row('6', 0).eventSender, row('6', 0).tokenId, row('6', 0).liquidityDelta], [ROUTER, null, '999']);
});

test('/guard: latest oracle round with its age at the as-of block, stale against maxAge, the fee distribution; blocked swaps and deviation are "unavailable"', async () => {
  const r = await get(`/v1/pools/${P2}/guard?${SCOPE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data, {
    poolId: P2, oracle: ORACLE, maxAgeS: 3600, maxDevBps: 500,
    latestRound: { answer: '200000000000', decimals: 8, updatedAt: blockTime(5) - 100, ageSeconds: 101, stale: false, block: { number: '5', hash: h32(5) } },
    feeDistribution: [{ fee: 500, swapCount: '1' }, { fee: 3000, swapCount: '1' }],
    blockedSwaps: 'unavailable', deviationBps: 'unavailable',
  });
  assert.match(JSON.stringify(r.body.meta.methodology), /blocked swaps revert in the hook/);
  const plain = await get(`/v1/pools/${P1}/guard?${SCOPE}`);
  assert.deepEqual([plain.status, plain.body.error.code], [404, 'UNSUPPORTED_POOL']);
});

test('/guard: a round older than maxAge at the as-of block is stale (the as-of block moved two hours on)', async () => {
  await addBlock(t.owner, t.w.ns, { hash: 0x77, height: 7, parent: 6, time: blockTime(6) + 7_200 });
  await seedRound(t.owner, t.w.ns, { height: 7, logIndex: 0, tx: 14, block: 0x77 }, { answer: '1', decimals: 8, updatedAt: blockTime(5) - 100 });
  await setSync(t.owner, t.w.ns, { height: 7, hash: 0x77, rev: 3 });
  const g = (await get(`/v1/pools/${P2}/guard?${SCOPE}`)).body.data.latestRound;
  assert.deepEqual([g.answer, g.ageSeconds, g.stale, g.block.number], ['1', blockTime(6) + 7_200 - (blockTime(5) - 100), true, '7']);
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3 }); // the block above the checkpoint is not served (the answer is bounded by the as-of height)
  assert.equal((await get(`/v1/pools/${P2}/guard?${SCOPE}`)).body.data.latestRound.answer, '200000000000');
});

test('scope: chainId and deploymentId are required on every data route; a wrong one is 400 SCOPE_MISMATCH without echoing it; unknown / repeated parameters are refused', async () => {
  for (const p of [`/v1/pools`, `/v1/pools?chainId=31337`, `/v1/pools?deploymentId=d-a1b2c3d4`, `/v1/pools/${P1}`, `/v1/pools/${P1}/swaps`]) {
    const r = await get(p);
    assert.deepEqual([r.status, r.body.error.code], [400, 'INVALID_INPUT'], p);
  }
  const wrongChain = await get(`/v1/pools?chainId=1&deploymentId=d-a1b2c3d4`);
  assert.deepEqual([wrongChain.status, wrongChain.body.error.code, wrongChain.body.error.details], [400, 'SCOPE_MISMATCH', { field: 'chainId', reason: 'mismatch' }]);
  const wrongDep = await get(`/v1/pools?chainId=31337&deploymentId=d-deadbeef`);
  assert.deepEqual([wrongDep.status, wrongDep.body.error.details.field], [400, 'deploymentId']);
  assert.ok(!JSON.stringify(wrongDep.body).includes('deadbeef'));
  assert.equal((await get(`/v1/pools?${SCOPE}&foo=1`)).body.error.details.reason, 'unknown_parameter');
  assert.equal((await get(`/v1/pools?${SCOPE}&limit=5&limit=6`)).body.error.details.reason, 'repeated');
  assert.equal((await get(`/v1/nothing?${SCOPE}`)).status, 404);
  assert.equal((await get(`/v1/pools/${P1}/swaps/extra?${SCOPE}`)).body.error.code, 'NOT_FOUND');
});

test('worker states: a stopped worker is STALE but the data is still served; node_behind is WAITING_FOR_NODE and lag is null (never negative); RESYNC_REQUIRED is 503', async () => {
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3, ageSeconds: 3_600 });
  const stale = await get(`/v1/pools?${SCOPE}`);
  assert.deepEqual([stale.status, stale.body.meta.syncStatus, stale.body.meta.worker.stale, stale.body.meta.worker.ageSeconds >= 3_600], [200, 'STALE', true, true]);
  await setSync(t.owner, t.w.ns, { status: 'DEGRADED', height: 6, rev: 3, err: 'node_behind', observed: 2 });
  const behind = await get(`/v1/pools?${SCOPE}`);
  assert.deepEqual([behind.status, behind.body.meta.syncStatus, behind.body.meta.worker.lagBlocks, behind.body.meta.observedHead.number], [200, 'WAITING_FOR_NODE', null, '2']);
  await setSync(t.owner, t.w.ns, { status: 'RESYNC_REQUIRED', height: 6, rev: 3, err: 'reorg_too_deep' });
  const resync = await get(`/v1/pools?${SCOPE}`);
  assert.deepEqual([resync.status, resync.body.error.code, resync.body.error.retryable, resync.body.meta.syncStatus], [503, 'RESYNC_REQUIRED', true, 'RESYNC_REQUIRED']);
  await setSync(t.owner, t.w.ns, { height: null, observed: null });
  assert.deepEqual([(await get(`/v1/pools?${SCOPE}`)).status, (await get(`/v1/pools?${SCOPE}`)).body.error.code], [503, 'NOT_READY']);
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3 });
});
