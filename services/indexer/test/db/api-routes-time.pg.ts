/**
 * P6 G5: /pools/:id/swaps?fromTime=&toTime= (PLAN 3e). The window is on the BLOCK time of the swap, both ends inclusive, an ISO 8601
 * date-time with a zone, at most 31 days wide. It is part of the cursor scope: a cursor made for one window cannot page another.
 * World: P1 has swaps in block 3 (two of them, time D0+103) and block 4 (time D1+104, one day later).
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { P1, P2, blockTime } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Json } from '../helpers/api-world.ts';

let t: ApiWorld;
before(async () => { t = await bootWorld(); });
after(async () => { await t?.close(); });
const iso = (sec: number): string => new Date(sec * 1000).toISOString();
const swaps = (q: string, pool = P1) => t.call(`/v1/pools/${pool}/swaps?${SCOPE}${q}`);
const where = (r: Json): string[] => r.body.data.map((s: { block: { number: string }; logIndex: number }) => `${s.block.number}/${s.logIndex}`);

test('fromTime keeps the swaps at or after it; toTime keeps the swaps at or before it; the ends are inclusive', async () => {
  assert.deepEqual(where(await swaps(`&fromTime=${iso(blockTime(4))}`)), ['4/0']);
  assert.deepEqual(where(await swaps(`&fromTime=${iso(blockTime(4) + 1)}`)), []);
  assert.deepEqual(where(await swaps(`&toTime=${iso(blockTime(3))}`)), ['3/1', '3/0']);
  assert.deepEqual(where(await swaps(`&toTime=${iso(blockTime(3) - 1)}`)), []);
  assert.deepEqual(where(await swaps(`&fromTime=${iso(blockTime(3))}&toTime=${iso(blockTime(4))}`)), ['4/0', '3/1', '3/0']);
  assert.deepEqual(where(await swaps(`&fromTime=${iso(blockTime(3) + 1)}&toTime=${iso(blockTime(4) - 1)}`)), [], 'a window between the two blocks is empty, not an error');
  assert.equal((await swaps(`&fromTime=${iso(blockTime(4))}`)).body.data[0].block.time, blockTime(4));
});

test('a zone offset is honoured (the same instant in +07:00 selects the same swaps); a fraction is cut to whole seconds', async () => {
  const wall = new Date((blockTime(4) + 7 * 3600) * 1000).toISOString(); // the wall clock of block 4 in UTC+7
  assert.deepEqual(where(await swaps(`&fromTime=${encodeURIComponent(wall.replace('.000Z', '+07:00'))}`)), ['4/0'], '+07:00 is the instant of block 4');
  assert.deepEqual(where(await swaps(`&fromTime=${wall}`)), [], 'the same wall clock read as UTC is seven hours later');
  const same = new Date(blockTime(4) * 1000).toISOString().slice(0, 19) + '.999Z';
  assert.deepEqual(where(await swaps(`&fromTime=${same}`)), ['4/0']);
});

test('bad windows are 400 INVALID_INPUT naming the field: reversed, wider than 31 days, wrong format, no zone, impossible date', async () => {
  const a = iso(blockTime(3));
  const reversed = await swaps(`&fromTime=${iso(blockTime(4))}&toTime=${a}`);
  assert.deepEqual([reversed.status, reversed.body.error.code, reversed.body.error.details], [400, 'INVALID_INPUT', { field: 'to', reason: 'window_reversed' }]);
  const wide = await swaps(`&fromTime=${a}&toTime=${iso(blockTime(3) + 32 * 86_400)}`);
  assert.deepEqual([wide.status, wide.body.error.details.reason], [400, 'window_too_long']);
  assert.equal((await swaps(`&fromTime=${a}&toTime=${iso(blockTime(3) + 31 * 86_400)}`)).status, 200, 'exactly 31 days is allowed');
  for (const [name, bad] of [['fromTime', 'yesterday'], ['fromTime', '1700000000'], ['toTime', '2026-11-25T10:00:00'], ['toTime', '2026-02-30T00:00:00Z'], ['fromTime', '%27%20OR%201%3D1'], ['toTime', '']]) {
    const r = await swaps(`&${name}=${bad}`);
    assert.deepEqual([r.status, r.body.error.code, r.body.error.details.field], [400, 'INVALID_INPUT', name], `${name}=${bad}`);
    assert.ok(!JSON.stringify(r.body).includes('yesterday'));
  }
  assert.equal((await swaps(`&fromTime=${a}&fromTime=${a}`)).body.error.details.reason, 'repeated');
});

test('the window belongs to the cursor: the next page of the same window continues, any other window (or none) is 400 CURSOR_SCOPE_MISMATCH', async () => {
  const win = `&fromTime=${iso(blockTime(3))}&toTime=${iso(blockTime(3))}&limit=1`;
  const first = await swaps(win);
  assert.deepEqual(where(first), ['3/1']);
  const cursor = first.body.page.nextCursor as string;
  assert.ok(cursor);
  assert.deepEqual(where(await swaps(`${win}&cursor=${cursor}`)), ['3/0']);
  for (const other of [`&fromTime=${iso(blockTime(3))}&toTime=${iso(blockTime(4))}&limit=1`, `&limit=1`, `&fromTime=${iso(blockTime(3))}&limit=1`, `&fromTime=${iso(blockTime(3) - 1)}&toTime=${iso(blockTime(3))}&limit=1`]) {
    const r = await swaps(`${other}&cursor=${cursor}`);
    assert.deepEqual([r.status, r.body.error.code], [400, 'CURSOR_SCOPE_MISMATCH'], other);
  }
});

test('only the swaps route takes a window: other routes refuse the parameter; another pool has its own swaps', async () => {
  for (const p of [`/v1/pools/${P1}/liquidity`, `/v1/pools/${P1}`, '/v1/pools', '/v1/activity']) {
    const r = await t.call(`${p}?${SCOPE}&fromTime=${iso(blockTime(3))}`);
    assert.deepEqual([r.status, r.body.error.details.reason], [400, 'unknown_parameter'], p);
  }
  assert.deepEqual(where(await swaps(`&fromTime=${iso(blockTime(3))}`, P2)).length, 2);
});
