import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_RESTARTS, initialPaging, pagingReducer, canLoadMore, type PagingState } from '../src/lib/indexer/paging.ts';
import { parseMeta } from '../src/lib/indexer/schema.ts';
import { metaFixture } from './fixtures/api.ts';

const meta = (rev = '7') => parseMeta(metaFixture({ datasetRevision: rev }));
type Item = { id: number };
const s0: PagingState<Item> = initialPaging();
const loaded = (s: PagingState<Item>, items: Item[], next: string | null, first: boolean, rev = '7') =>
  pagingReducer(s, { type: 'LOADED', first, items, page: { limit: 2, nextCursor: next }, meta: meta(rev) });

test('first page: loading -> ready with items, cursor and meta', () => {
  let s = pagingReducer(s0, { type: 'LOAD_FIRST' });
  assert.deepEqual([s.status, s.items.length], ['loading', 0]);
  s = loaded(s, [{ id: 1 }, { id: 2 }], 'c1', true);
  assert.deepEqual([s.status, s.items.length, s.nextCursor, s.revision, s.meta?.datasetRevision], ['ready', 2, 'c1', '7', '7']);
  assert.equal(canLoadMore(s), true);
});

test('last page (nextCursor null): nothing more to load', () => {
  const s = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }], null, true);
  assert.equal(canLoadMore(s), false);
  assert.equal(pagingReducer(s, { type: 'LOAD_MORE' }).status, 'ready', 'LOAD_MORE without a cursor is ignored');
});

test('load more appends in order and keeps the same revision; a second LOAD_MORE while loading is ignored', () => {
  let s = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }, { id: 2 }], 'c1', true);
  s = pagingReducer(s, { type: 'LOAD_MORE' });
  assert.equal(s.status, 'loading_more');
  assert.equal(canLoadMore(s), false);
  assert.equal(pagingReducer(s, { type: 'LOAD_MORE' }), s);
  s = pagingReducer(s, { type: 'LOADED', first: false, items: [{ id: 3 }], page: { limit: 2, nextCursor: null }, meta: parseMeta(metaFixture({ datasetRevision: '7', generatedAt: '2026-11-26T09:00:00.000Z' })) });
  assert.deepEqual([s.status, s.items.map((i) => i.id), s.nextCursor], ['ready', [1, 2, 3], null]);
  assert.equal(s.meta?.generatedAt, '2026-11-26T09:00:00.000Z', 'meta follows the newest page');
});

test('a later page with ANOTHER dataset revision is not appended: restart from the first page, with a notice', () => {
  let s = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }, { id: 2 }], 'c1', true);
  s = pagingReducer(s, { type: 'LOAD_MORE' });
  s = loaded(s, [{ id: 99 }], null, false, '8');
  assert.deepEqual([s.status, s.items.length, s.nextCursor, s.restarted, s.restarts], ['restart', 0, null, true, 1]);
});

test('409 STALE_CURSOR on a later page: same restart (items dropped, first page re-requested)', () => {
  let s = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }], 'c1', true);
  s = pagingReducer(pagingReducer(s, { type: 'LOAD_MORE' }), { type: 'FAILED', failure: { kind: 'stale_cursor' } });
  assert.deepEqual([s.status, s.items.length, s.restarted, s.failure], ['restart', 0, true, null]);
  s = pagingReducer(s, { type: 'LOAD_FIRST' });
  assert.equal(s.status, 'loading');
  assert.equal(s.restarted, true, 'the notice stays until the new first page arrives');
  s = loaded(s, [{ id: 5 }], null, true, '8');
  assert.deepEqual([s.status, s.revision, s.restarts], ['ready', '8', 0], 'a good first page resets the restart counter');
  assert.equal(s.restarted, true, 'and keeps the notice for the user');
});

test('the restart cap is two in a row', () => assert.equal(MAX_RESTARTS, 2));

test('restart loop guard: after MAX_RESTARTS in a row the failure is shown, not retried forever', () => {
  let s: PagingState<Item> = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }], 'c1', true);
  for (let i = 0; i < MAX_RESTARTS; i++) {
    s = pagingReducer(pagingReducer(s, { type: 'LOAD_FIRST' }), { type: 'FAILED', failure: { kind: 'stale_cursor' } });
    assert.equal(s.status, 'restart', `restart ${i + 1}`);
  }
  s = pagingReducer(pagingReducer(s, { type: 'LOAD_FIRST' }), { type: 'FAILED', failure: { kind: 'stale_cursor' } });
  assert.deepEqual([s.status, s.failure?.kind], ['error', 'stale_cursor']);
});

test('other failures: first page -> error with no items; later page -> error but the items stay and can be retried', () => {
  let s = pagingReducer(pagingReducer(s0, { type: 'LOAD_FIRST' }), { type: 'FAILED', failure: { kind: 'network' } });
  assert.deepEqual([s.status, s.items.length, s.failure?.kind], ['error', 0, 'network']);
  s = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }], 'c1', true);
  s = pagingReducer(pagingReducer(s, { type: 'LOAD_MORE' }), { type: 'FAILED', failure: { kind: 'rate_limited', retryAfterSec: 3 } });
  assert.deepEqual([s.status, s.items.length, s.nextCursor, s.failure?.kind], ['error', 1, 'c1', 'rate_limited']);
  assert.equal(pagingReducer(s, { type: 'LOAD_MORE' }).status, 'loading_more', 'retry of the same page');
});

test('LOAD_FIRST (refresh) drops old items; RESET returns to idle', () => {
  let s = loaded(pagingReducer(s0, { type: 'LOAD_FIRST' }), [{ id: 1 }], 'c1', true);
  s = pagingReducer(s, { type: 'LOAD_FIRST' });
  assert.deepEqual([s.status, s.items.length, s.nextCursor], ['loading', 0, null]);
  assert.deepEqual(pagingReducer(s, { type: 'RESET' }), initialPaging());
});

test('a LOADED that arrives after RESET/idle is ignored (stale async result)', () => {
  const s = loaded(s0, [{ id: 1 }], null, true);
  assert.equal(s.status, 'idle');
  assert.equal(s.items.length, 0);
});
