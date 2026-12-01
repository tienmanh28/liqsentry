import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SchemaError, parseEnvelope, parseErrorBody, parseMeta, SCHEMAS } from '../src/lib/indexer/schema.ts';
import {
  activityItem, addr, envelope, errorBodyFixture, guardFixture, h32, healthFixture, historyModify, historyTransfer, liquidityItem, metaFixture,
  poolDetail, poolItem, positionItem, single, swapItem, syncFixture, txFixture,
} from './fixtures/api.ts';

const ok = <K extends keyof typeof SCHEMAS>(kind: K, body: unknown) => parseEnvelope(kind, body);
const bad = (kind: keyof typeof SCHEMAS, body: unknown, path?: string) =>
  assert.throws(() => parseEnvelope(kind, body), (e: unknown) => e instanceof SchemaError && (path === undefined || e.path.includes(path)), `must reject (${path ?? 'any'})`);

test('every route shape is accepted as the real API sends it', () => {
  assert.equal(ok('pools', envelope([poolItem(), poolItem({ oracle: null, maxDevBps: null, maxAgeS: null, hooked: false })])).data.length, 2);
  assert.equal(ok('poolDetail', single(poolDetail())).data.poolId, h32('1'));
  assert.equal(ok('poolDetail', single(poolDetail({ state: null }))).data.state, null);
  assert.equal(ok('poolSwaps', envelope([swapItem(0), swapItem(1)])).data[1]?.amount0, '-1000000');
  assert.equal(ok('poolLiquidity', envelope([liquidityItem(0), liquidityItem(1, { tokenId: null, locker: null })])).data.length, 2);
  assert.equal(ok('poolGuard', single(guardFixture())).data.blockedSwaps, 'unavailable');
  assert.equal(ok('poolGuard', single(guardFixture({ latestRound: null }))).data.latestRound, null);
  assert.equal(ok('positions', envelope([positionItem(3)])).data[0]?.requiresChainRevalidation, true);
  assert.equal(ok('positions', envelope([positionItem(3, { poolId: null, tickLower: null, tickUpper: null, liquidity: null, owner: null, lastBlock: null })])).data.length, 1);
  assert.equal(ok('position', single(positionItem(3))).data.tokenId, '3');
  assert.equal(ok('positionHistory', envelope([historyTransfer(0), historyModify(1)])).data.length, 2);
  assert.equal(ok('activity', envelope([activityItem(0), activityItem(1, { matchRoles: ['eventSender', 'txFrom'] })])).data.length, 2);
  assert.equal(ok('tx', single(txFixture())).data.events.length, 1);
  assert.equal(ok('sync', single(syncFixture())).data.status, 'READY');
  assert.equal(ok('sync', single(syncFixture({ status: 'WAITING_FOR_NODE', lagBlocks: null, target: null, observedHead: null }))).data.lagBlocks, null);
  assert.equal(ok('health', single(healthFixture())).data.status, 'ok');
});

test('paged routes keep page.limit and nextCursor; single routes have no page', () => {
  const r = ok('poolSwaps', envelope([swapItem(0)], { next: 'abc.def_-', limit: 1 }));
  assert.deepEqual(r.page, { limit: 1, nextCursor: 'abc.def_-' });
  bad('poolSwaps', single([swapItem(0)]), 'page');
  bad('poolDetail', envelope(poolDetail()), 'page');
});

test('fail-closed: an odd envelope or missing/extra/mistyped field is a SchemaError naming the path', () => {
  for (const x of [null, undefined, 'x', 7, [], {}, { data: [] }, { meta: metaFixture() }]) bad('pools', x);
  bad('poolSwaps', envelope([{ ...swapItem(0), amount0: -1000000 }]), 'amount0'); // number, not decimal text
  bad('poolSwaps', envelope([{ ...swapItem(0), amount0: '1e6' }]), 'amount0');
  bad('poolSwaps', envelope([{ ...swapItem(0), amount0: '' }]), 'amount0');
  bad('poolSwaps', envelope([{ ...swapItem(0), tick: 1.5 }]), 'tick');
  bad('poolSwaps', envelope([{ ...swapItem(0), tick: '1' }]), 'tick');
  bad('poolSwaps', envelope([{ ...swapItem(0), liquidity: '-5' }]), 'liquidity'); // unsigned only
  bad('poolSwaps', envelope([{ ...swapItem(0), logIndex: -1 }]), 'logIndex');
  bad('poolSwaps', envelope([{ ...swapItem(0), extra: 'x' }]), 'extra'); // unknown field
  const { fee: _fee, ...noFee } = swapItem(0) as Record<string, unknown>;
  bad('poolSwaps', envelope([noFee]), 'fee');
  bad('poolSwaps', envelope([{ ...swapItem(0), txFrom: undefined }]), 'txFrom'); // null is allowed, absent is not
  bad('poolSwaps', envelope({}), 'data');
  bad('positions', envelope([positionItem(1, { requiresChainRevalidation: false })]), 'requiresChainRevalidation');
  bad('positions', envelope([positionItem(1, { burned: 'false' })]), 'burned');
  bad('positionHistory', envelope([{ ...historyTransfer(0), kind: 'burn' }]), 'kind');
  bad('positionHistory', envelope([{ ...historyTransfer(0), tickLower: 1 }]));
  bad('poolGuard', single(guardFixture({ blockedSwaps: 0 })), 'blockedSwaps'); // a number there would be an invented figure
  bad('poolGuard', single(guardFixture({ blockedSwaps: '3' })), 'blockedSwaps'); // text other than "unavailable" is also an invented figure
  bad('poolGuard', single(guardFixture({ deviationBps: 12 })), 'deviationBps');
  bad('sync', single(syncFixture({ status: 'GREAT' })), 'status');
  bad('health', single({ ...healthFixture(), worker: 'GREAT' }), 'worker');
  bad('activity', envelope([activityItem(0, { matchRoles: ['admin'] })]), 'matchRoles');
});

test('addresses and 32-byte ids must be hex; HTML in a hex field is a schema error, never rendered', () => {
  bad('poolSwaps', envelope([swapItem(0, { eventSender: '<img src=x onerror=alert(1)>' })]), 'eventSender');
  bad('poolSwaps', envelope([swapItem(0, { eventSender: addr('a').slice(0, 40) })]), 'eventSender'); // too short
  bad('poolSwaps', envelope([swapItem(0, { eventSender: `0x${'g'.repeat(40)}` })]), 'eventSender');
  bad('pools', envelope([poolItem({ poolId: addr('1') })]), 'poolId'); // 20 bytes where 32 are needed
  bad('poolSwaps', envelope([swapItem(0, { txHash: `${h32('1')}00` })]), 'txHash');
});

test('meta: the full meta is checked; syncStatus must be a known value', () => {
  assert.equal(parseMeta(metaFixture()).syncStatus, 'READY');
  assert.equal(parseMeta(metaFixture({ syncStatus: 'STALE', worker: { stale: true, ageSeconds: 500 } })).worker.stale, true);
  assert.throws(() => parseMeta(metaFixture({ syncStatus: 'GREAT' })), SchemaError);
  assert.throws(() => parseMeta(metaFixture({ coverage: 'maybe' })), SchemaError);
  assert.throws(() => parseMeta(metaFixture({ worker: { ageSeconds: -1 } })), SchemaError);
  assert.throws(() => parseMeta(metaFixture({ worker: { lagBlocks: '-1' } })), SchemaError);
  assert.throws(() => parseMeta(metaFixture({ deploymentId: 'd-xyz' })), SchemaError);
  assert.throws(() => parseMeta({ ...metaFixture(), apiVersion: '2' }), SchemaError);
  assert.throws(() => parseMeta(null), SchemaError);
  // lag unknown stays null; it is never turned into 0
  assert.equal(parseMeta(metaFixture({ worker: { lagBlocks: null } })).worker.lagBlocks, null);
  // methodology is free text, kept as text
  assert.equal(parseMeta(metaFixture({ methodology: { volume: '<b>x</b>' } })).methodology['volume'], '<b>x</b>');
  assert.throws(() => parseMeta(metaFixture({ methodology: { volume: { nested: 1 } } })), SchemaError);
  assert.throws(() => parseMeta(metaFixture({ methodology: { volume: 'x'.repeat(2001) } })), SchemaError); // text is capped
  assert.equal(parseMeta(metaFixture({ methodology: { volume: 'x'.repeat(2000) } })).methodology['volume']?.length, 2000);
});

test('error bodies: known code, text message, retryable flag; meta may be the bare one or the full one', () => {
  const e = parseErrorBody(errorBodyFixture('STALE_CURSOR', 'the data changed', { meta: metaFixture() }));
  assert.deepEqual([e.code, e.message, e.retryable], ['STALE_CURSOR', 'the data changed', false]);
  assert.equal(parseErrorBody(errorBodyFixture('RESYNC_REQUIRED', 'resync', { retryable: true, meta: { apiVersion: '1', syncStatus: 'RESYNC_REQUIRED' } })).metaSyncStatus, 'RESYNC_REQUIRED');
  assert.equal(parseErrorBody(errorBodyFixture('NOT_FOUND', 'x')).metaSyncStatus, 'NOT_CHECKED');
  assert.equal(parseErrorBody(errorBodyFixture('INVALID_INPUT', 'bad', { details: { field: 'limit', reason: 'range' } })).details?.field, 'limit');
  assert.throws(() => parseErrorBody(errorBodyFixture('TEAPOT', 'x')), SchemaError); // unknown code
  assert.throws(() => parseErrorBody({ error: { code: 'INTERNAL' }, meta: {} }), SchemaError);
  assert.throws(() => parseErrorBody({ data: [] }), SchemaError);
  assert.throws(() => parseErrorBody(null), SchemaError);
  // an over-long or hostile message is kept as text but capped
  assert.ok(parseErrorBody(errorBodyFixture('INTERNAL', 'x'.repeat(5000))).message.length <= 300);
});

test('size caps: a response with absurdly many items is rejected, not half rendered', () => {
  bad('poolSwaps', envelope(Array.from({ length: 1001 }, (_, i) => swapItem(i % 50))), 'data');
});

// FB-2 item 7 (mutant W6): the API writes decimals as canonical BigInt text, so a sign other than a leading '-' and
// leading zeros are a different encoding, not the same number: rejected, for signed (intStr) and unsigned (uintStr) fields.
test('decimal text is canonical: no "+", no leading zeros, no spaces (signed and unsigned fields)', () => {
  for (const v of ['+1000000', '01000000', '-01', '00', ' 1', '1 ', '--1']) {
    bad('poolSwaps', envelope([{ ...swapItem(0), amount0: v }]), 'amount0');
    bad('poolSwaps', envelope([{ ...swapItem(0), liquidity: v }]), 'liquidity');
  }
  for (const v of ['0', '-1', '1000000', `-${'9'.repeat(78)}`]) assert.equal(ok('poolSwaps', envelope([{ ...swapItem(0), amount0: v }])).data[0]?.amount0, v);
  bad('poolSwaps', envelope([{ ...swapItem(0), amount0: `-${'9'.repeat(79)}` }]), 'amount0'); // > 78 digits: not a 256-bit value
});
