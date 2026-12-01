/**
 * P6 G7 CONTRACT TEST: the web app ships fixtures (apps/web/test/fixtures/api.ts) and strict runtime schemas (apps/web/src/lib/indexer/schema.ts).
 * Here the REAL API (router over a real PostgreSQL) answers every one of its 12 routes and the web schema must accept each answer, and each
 * answer must have the same shape as the web fixture of that route: same keys at every level, same type of every value (null stands for
 * "may be absent", so it matches anything). When the API changes a field, this test fails before the web e2e (which runs on fixtures) can lie.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { P1, P2, U2, setSync, tx } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Json } from '../helpers/api-world.ts';
import { SchemaError, parseEnvelope, parseErrorBody, type RouteKind } from '../../../../apps/web/src/lib/indexer/schema.ts';
import {
  activityItem, envelope, errorBodyFixture, guardFixture, healthFixture, historyModify, historyTransfer, liquidityItem, metaFixture, poolDetail, poolItem,
  positionItem, single, swapItem, syncFixture, txFixture,
} from '../../../../apps/web/test/fixtures/api.ts';

let t: ApiWorld;
before(async () => { t = await bootWorld(); });
after(async () => { await t?.close(); });

/** same keys, same value types; null on either side matches anything (an optional value); free-text maps are only checked for being maps of text */
function sameShape(real: unknown, fixture: unknown, path: string): void {
  if (real === null || fixture === null) return;
  if (Array.isArray(real) || Array.isArray(fixture)) {
    assert.ok(Array.isArray(real) && Array.isArray(fixture), `${path}: array vs non-array`);
    if (real.length > 0 && fixture.length > 0) sameShape(real[0], fixture[0], `${path}[0]`);
    return;
  }
  assert.equal(typeof real, typeof fixture, `${path}: ${typeof real} vs ${typeof fixture}`);
  if (typeof real !== 'object') return;
  if (path.endsWith('.methodology')) return;
  const r = real as Record<string, unknown>;
  const f = fixture as Record<string, unknown>;
  assert.deepEqual(Object.keys(r).sort(), Object.keys(f).sort(), `${path}: keys differ`);
  for (const k of Object.keys(r)) sameShape(r[k], f[k], `${path}.${k}`);
}

type Case = { kind: RouteKind; target: string; fixture: Json; paged: boolean };
const CASES: Case[] = [
  { kind: 'pools', target: `/v1/pools?${SCOPE}`, fixture: envelope([poolItem()]), paged: true },
  { kind: 'poolDetail', target: `/v1/pools/${P1}?${SCOPE}`, fixture: single(poolDetail()), paged: false },
  { kind: 'poolSwaps', target: `/v1/pools/${P1}/swaps?${SCOPE}`, fixture: envelope([swapItem(0)]), paged: true },
  { kind: 'poolLiquidity', target: `/v1/pools/${P1}/liquidity?${SCOPE}`, fixture: envelope([liquidityItem(0)]), paged: true },
  { kind: 'poolGuard', target: `/v1/pools/${P2}/guard?${SCOPE}`, fixture: single(guardFixture()), paged: false },
  { kind: 'positions', target: `/v1/positions?owner=${U2}&${SCOPE}`, fixture: envelope([positionItem(1)]), paged: true },
  { kind: 'position', target: `/v1/positions/7?${SCOPE}`, fixture: single(positionItem(7)), paged: false },
  { kind: 'positionHistory', target: `/v1/positions/7/history?${SCOPE}`, fixture: envelope([historyTransfer(0), historyModify(1)]), paged: true },
  { kind: 'activity', target: `/v1/activity?${SCOPE}`, fixture: envelope([activityItem(0)]), paged: true },
  { kind: 'tx', target: `/v1/tx/${tx(3)}?${SCOPE}`, fixture: single(txFixture()), paged: false },
  { kind: 'sync', target: '/v1/sync', fixture: single(syncFixture()), paged: false },
  { kind: 'health', target: '/v1/health', fixture: single(healthFixture()), paged: false },
];

for (const c of CASES) {
  test(`contract ${c.kind}: the real answer passes the web schema and has the shape of the web fixture`, async () => {
    const r = await t.call(c.target);
    assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
    const parsed = parseEnvelope(c.kind, r.body); // throws SchemaError on any drift (missing, extra or mistyped field)
    assert.equal(parsed.page !== undefined, c.paged, 'page presence');
    parseEnvelope(c.kind, c.fixture); // the fixture itself passes the same schema
    // history rows come in two kinds with different fields; each kind is compared with its own fixture in the test below
    if (c.kind === 'positionHistory') sameShape({ ...r.body, data: [] }, { ...c.fixture, data: [] }, c.kind);
    else sameShape(r.body, c.fixture, c.kind);
  });
}

test('contract: history rows of both kinds (transfer, modify_liquidity) match their fixtures one by one', async () => {
  const r = await t.call(`/v1/positions/7/history?${SCOPE}`);
  const fixtures = [historyTransfer(0), historyModify(1)];
  for (const kind of ['transfer', 'modify_liquidity']) {
    const real = (r.body.data as Json[]).find((x) => x.kind === kind);
    assert.ok(real, `the seeded history has a ${kind} row`);
    sameShape(real, fixtures.find((x) => x['kind'] === kind), kind);
  }
});

test('contract: every kind of the activity view that the API emits is one the web schema knows', async () => {
  const r = await t.call(`/v1/activity?${SCOPE}&limit=100`);
  const kinds = new Set((r.body.data as Json[]).map((x) => x.kind));
  assert.ok(kinds.size >= 2, `seeded world shows several kinds: ${[...kinds].join(',')}`);
  parseEnvelope('activity', r.body); // every row of every kind
});

test('contract: the real keyset cursor is accepted by the web schema, and following it with the web query names works', async () => {
  const first = await t.call(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1`);
  const page = parseEnvelope('poolSwaps', first.body).page;
  assert.ok(page?.nextCursor, 'a cursor to the next page');
  const second = await t.call(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${encodeURIComponent(page.nextCursor)}`);
  assert.equal(second.status, 200);
  assert.notDeepEqual(parseEnvelope('poolSwaps', second.body).data, parseEnvelope('poolSwaps', first.body).data);
});

test('contract: the real error bodies parse with the web schema (404 NOT_FOUND, 400 INVALID_INPUT) and have the fixture shape', async () => {
  const none = await t.call(`/v1/pools/${'0x' + '99'.repeat(32)}?${SCOPE}`);
  assert.equal(none.status, 404);
  assert.equal(parseErrorBody(none.body).code, 'NOT_FOUND');
  sameShape(none.body, errorBodyFixture('NOT_FOUND', 'x', { meta: metaFixture() }), 'notFound');
  const bad = await t.call(`/v1/pools/nope?${SCOPE}`);
  assert.equal(bad.status, 400);
  assert.equal(parseErrorBody(bad.body).code, 'INVALID_INPUT');
  assert.ok((bad.body.error as Json).details, 'INVALID_INPUT carries details');
});

test('contract: the 409 STALE_CURSOR the web restarts on really exists (a cursor from another dataset revision)', async () => {
  const first = await t.call(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1`);
  const cursor = parseEnvelope('poolSwaps', first.body).page?.nextCursor as string;
  await setSync(t.owner, t.w.ns, { height: 6, rev: 4, observed: 6 }); // the revision moved from 3 to 4
  const stale = await t.call(`/v1/pools/${P1}/swaps?${SCOPE}&limit=1&cursor=${encodeURIComponent(cursor)}`);
  assert.deepEqual([stale.status, parseErrorBody(stale.body).code], [409, 'STALE_CURSOR']);
});

test('contract: the web schema rejects a drifted real answer (the contract test can fail)', async () => {
  const r = await t.call(`/v1/pools?${SCOPE}`);
  const drifted = structuredClone(r.body);
  (drifted.data[0] as Json).extraField = 1;
  assert.throws(() => parseEnvelope('pools', drifted), SchemaError);
  const dropped = structuredClone(r.body);
  delete (dropped.data[0] as Json).tickSpacing;
  assert.throws(() => parseEnvelope('pools', dropped), SchemaError);
});
