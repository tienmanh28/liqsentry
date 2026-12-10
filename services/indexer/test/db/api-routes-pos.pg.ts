/**
 * P6 G5: positions, history, activity, tx, health, sync and keyset pagination over the real views.
 * "Not found" needs complete coverage (the index caught up, the PositionManager is tracked); otherwise it is INDEX_INCOMPLETE.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { encodeCursor } from '../../src/api/cursor.ts';
import { h32 } from '../helpers/fixtures.ts';
import { LOCKER, P1, ROUTER, U1, U2, ZERO, blockTime, setSync, tx } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Json } from '../helpers/api-world.ts';

let t: ApiWorld;
before(async () => { t = await bootWorld(); });
after(async () => { await t?.close(); });
const get = (p: string) => t.call(p);
const ids = (r: Json): string[] => r.body.data.map((e: Json) => `${e.block.number}/${e.logIndex}`);

test('/positions?owner=: the candidate tokenIds of the owner (latest Transfer), newest token first, flagged for on-chain revalidation', async () => {
  const r = await get(`/v1/positions?owner=${U2}&${SCOPE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data, [
    { tokenId: '8', poolId: null, tickLower: null, tickUpper: null, liquidity: null, owner: U2, burned: false, lastBlock: '6', requiresChainRevalidation: true },
    { tokenId: '7', poolId: P1, tickLower: -60, tickUpper: 60, liquidity: '600', owner: U2, burned: false, lastBlock: '5', requiresChainRevalidation: true },
  ]);
  assert.equal(r.body.meta.coverage, 'completeThroughAsOf');
  assert.deepEqual((await get(`/v1/positions?owner=${U1}&${SCOPE}`)).body.data, [], 'an owner with nothing is an empty list, not 404');
  assert.equal((await get(`/v1/positions?owner=${ZERO}&${SCOPE}`)).body.data[0].burned, true);
  assert.equal((await get(`/v1/positions?owner=${U2.toUpperCase().replace('0X', '0x')}&${SCOPE}`)).body.data.length, 2, 'address case does not matter');
});

test('/positions needs a valid owner', async () => {
  for (const q of ['', 'owner=', 'owner=0x12', `owner=${U2}00`, `owner=${P1}`, 'owner=%27%20OR%201%3D1%20--']) {
    const r = await get(`/v1/positions?${q}${q === '' ? '' : '&'}${SCOPE}`);
    assert.deepEqual([r.status, r.body.error.code, r.body.error.details.field], [400, 'INVALID_INPUT', 'owner'], q);
  }
});

test('/positions/:tokenId: one position; burned flag; requiresChainRevalidation', async () => {
  const r = await get(`/v1/positions/7?${SCOPE}`);
  assert.deepEqual(r.body.data, { tokenId: '7', poolId: P1, tickLower: -60, tickUpper: 60, liquidity: '600', owner: U2, burned: false, lastBlock: '5', requiresChainRevalidation: true });
  assert.deepEqual([(await get(`/v1/positions/9?${SCOPE}`)).body.data.burned, (await get(`/v1/positions/9?${SCOPE}`)).body.data.owner], [true, ZERO]);
  for (const bad of ['-1', '1.5', '0x7', '07x', '', String(2n ** 256n), '1%27']) {
    const x = await get(`/v1/positions/${bad}?${SCOPE}`);
    assert.ok([400, 404].includes(x.status) && x.status !== 200, `tokenId ${bad}: ${x.status}`);
  }
  assert.equal((await get(`/v1/positions/${2n ** 256n - 1n}?${SCOPE}`)).status, 404, 'the largest uint256 is valid and simply absent');
});

test('absent tokenId: 404 NOT_FOUND only when the coverage is complete; while the index is behind it is 503 INDEX_INCOMPLETE (two different answers)', async () => {
  const absent = await get(`/v1/positions/12345?${SCOPE}`);
  assert.deepEqual([absent.status, absent.body.error.code, absent.body.error.retryable], [404, 'NOT_FOUND', false]);
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3, observed: 9 });
  const behind = await get(`/v1/positions/12345?${SCOPE}`);
  assert.deepEqual([behind.status, behind.body.error.code, behind.body.error.retryable, behind.body.meta.worker.lagBlocks], [503, 'INDEX_INCOMPLETE', true, '3']);
  assert.equal((await get(`/v1/positions/7?${SCOPE}`)).status, 200, 'a position the index HAS is still answered while behind');
  await setSync(t.owner, t.w.ns, { status: 'DEGRADED', height: 6, rev: 3, err: 'node_behind', observed: 2 });
  assert.equal((await get(`/v1/positions/12345?${SCOPE}`)).body.error.code, 'INDEX_INCOMPLETE', 'unknown lag is not "complete"');
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3 });
  assert.equal((await get(`/v1/positions/12345?${SCOPE}`)).status, 404);
});

test('/history: Transfer and ModifyLiquidity of the token, newest first, with the owner after each event; the router-sent ModifyLiquidity is not the token', async () => {
  const r = await get(`/v1/positions/7/history?${SCOPE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(ids(r), ['5/0', '4/1', '2/2', '2/0']);
  assert.deepEqual(r.body.data.map((e: Json) => [e.kind, e.ownerAtEvent]), [['modify_liquidity', U2], ['transfer', U2], ['transfer', U1], ['modify_liquidity', null]]);
  assert.deepEqual(r.body.data[1], { kind: 'transfer', block: { number: '4', hash: h32(4), time: blockTime(4) }, txHash: tx(5), txIndex: 0, logIndex: 1, from: U1, to: U2, ownerAtEvent: U2 });
  assert.deepEqual(r.body.data[0].liquidityDelta, '-400');
  assert.equal((await get(`/v1/positions/8/history?${SCOPE}`)).body.data.map((e: Json) => e.ownerAtEvent).join(), `${U2},${U1}`, 'same block: the log index orders mint and move');
  assert.equal((await get(`/v1/positions/12345/history?${SCOPE}`)).body.error.code, 'NOT_FOUND');
});

test('/activity: every kind, newest first; filtered by address and role with matchRoles saying why a row matched', async () => {
  const all = await get(`/v1/activity?${SCOPE}&limit=100`);
  assert.equal(all.body.data.length, 20);
  assert.deepEqual(ids(all).slice(0, 3), ['6/5', '6/4', '6/3']);
  const locker = await get(`/v1/activity?address=${LOCKER}&role=locker&${SCOPE}`);
  assert.deepEqual(locker.body.data.map((e: Json) => [e.kind, e.locker, e.tokenId, e.matchRoles]), [['modify_position', LOCKER, '7', ['locker']]]);
  const sender = await get(`/v1/activity?address=${ROUTER}&role=eventSender&${SCOPE}`);
  assert.deepEqual(new Set(sender.body.data.map((e: Json) => e.kind)), new Set(['swap', 'donate', 'modify_liquidity']));
  assert.ok(sender.body.data.every((e: Json) => e.matchRoles.join() === 'eventSender'));
  const from = await get(`/v1/activity?address=${U2}&role=txFrom&${SCOPE}`);
  assert.equal(from.body.data.length, 5);
  const owner = await get(`/v1/activity?address=${U2}&role=owner&${SCOPE}`);
  assert.deepEqual(owner.body.data.map((e: Json) => [e.kind, e.from, e.to, e.tokenId]), [['transfer', U1, U2, '8'], ['transfer', U1, U2, '7']]);
  const any = await get(`/v1/activity?address=${U2}&${SCOPE}`);
  assert.equal(any.body.data.length, 7);
  assert.deepEqual(any.body.data.map((e: Json) => e.matchRoles.join()), ['owner', 'txFrom', 'txFrom', 'txFrom', 'txFrom', 'owner', 'txFrom']);
  assert.equal((await get(`/v1/activity?role=txFrom&${SCOPE}`)).body.error.details.field, 'address', 'a role without an address is refused');
  assert.equal((await get(`/v1/activity?address=${U2}&role=admin&${SCOPE}`)).body.error.details.field, 'role');
});

test('/tx/:hash: the canonical events of the transaction in order; an unseen hash is NOT_FOUND (complete) or INDEX_INCOMPLETE (behind)', async () => {
  const r = await get(`/v1/tx/${tx(3)}?${SCOPE}`);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.data.txHash, r.body.data.txFrom, r.body.data.txTo], [tx(3), U1, ROUTER]);
  assert.deepEqual(r.body.data.events.map((e: Json) => [e.kind, e.logIndex]), [['swap', 0], ['swap', 1], ['donate', 2]]);
  assert.deepEqual(r.body.data.events[0].block, { number: '3', hash: h32(3), time: blockTime(3) });
  assert.equal((await get(`/v1/tx/${tx(4)}?${SCOPE}`)).body.data.events.length, 1, 'the orphan occurrence of tx 4 is not listed');
  assert.equal((await get(`/v1/tx/${h32(0xdead)}?${SCOPE}`)).body.error.code, 'NOT_FOUND');
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3, observed: 8 });
  assert.equal((await get(`/v1/tx/${h32(0xdead)}?${SCOPE}`)).body.error.code, 'INDEX_INCOMPLETE');
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3 });
  for (const bad of ['0x12', tx(3).slice(2), 'x', `${tx(3)}%27`]) assert.equal((await get(`/v1/tx/${bad}?${SCOPE}`)).body.error.details.field, 'txHash', bad);
});

test('/health and /sync need no scope; /sync shows the worker state and never fakes lag', async () => {
  const h = await get('/v1/health');
  assert.deepEqual([h.status, h.body.data.status, h.body.data.database, h.body.data.worker], [200, 'ok', 'up', 'READY']);
  const s = await get('/v1/sync');
  assert.deepEqual(s.body.data, {
    status: 'READY', workerStatus: 'SYNCING', observedHead: { number: '6', hash: h32(6) }, target: '6', indexedThrough: { number: '6', hash: h32(6) }, lagBlocks: '0', lagUnknownReason: null,
    confirmations: '0', window: 64, datasetRevision: '3', lastErrorClass: null,
  });
  await setSync(t.owner, t.w.ns, { status: 'DEGRADED', height: 6, rev: 3, err: 'node_behind', observed: 2 });
  const b = (await get('/v1/sync')).body.data;
  assert.deepEqual([b.status, b.lagBlocks, b.target, b.observedHead.number, b.lastErrorClass], ['WAITING_FOR_NODE', null, null, '2', 'node_behind']);
  // LIM-16: the incident row: DEGRADED with observed_head frozen at the checkpoint is lag UNKNOWN, not 0
  await setSync(t.owner, t.w.ns, { status: 'DEGRADED', height: 6, rev: 3, err: 'rpc_unavailable', observed: 6 });
  const dg = await get('/v1/sync');
  assert.deepEqual([dg.body.data.status, dg.body.data.lagBlocks, dg.body.data.lagUnknownReason, dg.body.meta.worker.lagBlocks, dg.body.meta.worker.lagUnknownReason], ['DEGRADED', null, 'worker_degraded', null, 'worker_degraded']);
  await setSync(t.owner, t.w.ns, { status: 'RESYNC_REQUIRED', height: 6, rev: 3, err: 'reorg_too_deep' });
  assert.deepEqual([(await get('/v1/sync')).status, (await get('/v1/sync')).body.data.status], [200, 'RESYNC_REQUIRED']);
  assert.equal((await get('/v1/health')).body.data.worker, 'RESYNC_REQUIRED');
  await setSync(t.owner, t.w.ns, { height: 6, rev: 3 });
  assert.equal((await get(`/v1/health?${SCOPE}`)).status, 400, 'health takes no parameters');
});

test('keyset pagination: pages of 2 chain without gaps or repeats; the last page has no cursor; limit is bounded', async () => {
  const seen: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const r: Json = await get(`/v1/activity?${SCOPE}&limit=5${cursor === null ? '' : `&cursor=${cursor}`}`);
    assert.equal(r.status, 200);
    seen.push(...ids(r));
    cursor = r.body.page.nextCursor;
    pages++;
  } while (cursor !== null);
  assert.equal(pages, 4);
  assert.equal(new Set(seen).size, 20);
  assert.deepEqual(seen, ids(await get(`/v1/activity?${SCOPE}&limit=100`)));
  for (const l of ['0', '101', '-1', '1.5', 'abc', '']) assert.equal((await get(`/v1/activity?${SCOPE}&limit=${l}`)).body.error.details.field, 'limit', l);
  assert.equal((await get(`/v1/activity?${SCOPE}`)).body.page.limit, 25);
});

test('cursors: a changed revision is 409 STALE_CURSOR; another route or filter is 400 CURSOR_SCOPE_MISMATCH; forged, oversize and orphaned ones are refused', async () => {
  const first = await get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1`);
  const cur = first.body.page.nextCursor as string;
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${cur}`)).status, 200);
  assert.equal((await get(`/v1/pools/${P1}/liquidity?${SCOPE}&limit=1&cursor=${cur}`)).body.error.code, 'CURSOR_SCOPE_MISMATCH');
  assert.equal((await get(`/v1/pools/${h32(0x52)}/swaps?${SCOPE}&limit=1&cursor=${cur}`)).body.error.code, 'CURSOR_SCOPE_MISMATCH', 'same route, another pool');
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=2&cursor=${cur}`)).status, 200, 'limit is not part of the scope');
  for (const forged of ['x', 'e30', 'A'.repeat(513), '%27', cur.slice(0, -2), `${cur}=`]) assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&cursor=${forged}`)).body.error.code, 'INVALID_INPUT', forged.slice(0, 20));
  const body = JSON.parse(Buffer.from(cur, 'base64url').toString());
  const mk = (o: object) => encodeCursor({ ...body, ...o });
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&cursor=${mk({ asOfHash: h32(0x44), asOfHeight: '4' })}`)).body.error.code, 'STALE_CURSOR', 'orphaned as-of block');
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&cursor=${mk({ asOfHash: h32(0x99) })}`)).body.error.code, 'STALE_CURSOR', 'unknown as-of block');
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&cursor=${mk({ last: [0, 0, 0] })}`)).body.data.length, 0, 'a forged position only walks data the caller may read');
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&cursor=${mk({ ns: '999' })}`)).body.error.code, 'CURSOR_SCOPE_MISMATCH');
  await setSync(t.owner, t.w.ns, { height: 6, rev: 4 });
  const stale = await get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${cur}`);
  assert.deepEqual([stale.status, stale.body.error.code, stale.body.error.retryable], [409, 'STALE_CURSOR', false]);
  assert.equal((await get(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1`)).status, 200, 'starting again works');
});
