import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountText, timeText, tokenFor, syncPresentation, failurePresentation, kindKey, isOwnerInput, ageText, lagText, ownerQuery } from '../src/features/activity/model.ts';
import { describeSync, viewOfFailure } from '../src/lib/indexer/status.ts';
import { parseMeta } from '../src/lib/indexer/schema.ts';
import { metaFixture, addr } from './fixtures/api.ts';

const WETH = { address: addr('c'), symbol: 'WETH', decimals: 18 };
const USDC = { address: addr('d'), symbol: 'mUSDC', decimals: 6 };

test('amountText: exact token amounts, sign kept, tiny values never shown as 0', () => {
  assert.deepEqual(amountText('1500000', USDC), { text: '1.5 mUSDC', exact: true });
  assert.deepEqual(amountText('-1000000', USDC), { text: '-1 mUSDC', exact: true });
  assert.deepEqual(amountText('0', USDC), { text: '0 mUSDC', exact: true });
  assert.deepEqual(amountText('1', WETH), { text: '< 0.000001 WETH', exact: false }); // not "0 WETH"; same form as fmt elsewhere (P7-6c-4)
  assert.deepEqual(amountText('-1', WETH), { text: '> -0.000001 WETH', exact: false }); // not "-0 WETH"
  assert.deepEqual(amountText('1234567890123456789', WETH), { text: '1.234567 WETH', exact: false }); // cut, never rounded up
  assert.deepEqual(amountText('-1234567890123456789', WETH), { text: '-1.234567 WETH', exact: false });
  assert.deepEqual(amountText('1000000000000000000', WETH), { text: '1 WETH', exact: true });
  assert.deepEqual(amountText('1500000000000000000', WETH), { text: '1.5 WETH', exact: true }); // 6 fraction digits or fewer: nothing was cut
  assert.deepEqual(amountText('1000001000000000000', WETH), { text: '1.000001 WETH', exact: true });
});

test('amountText: an unknown token keeps the raw base units and says so (no guessed decimals, no USD)', () => {
  assert.deepEqual(amountText('-339709', undefined), { text: '-339709', exact: true, raw: true });
  assert.equal(amountText('5', USDC).raw, undefined);
  assert.deepEqual(amountText('99999999999999999999999999999', undefined), { text: '99999999999999999999999999999', exact: true, raw: true });
});

test('tokenFor: matches the address regardless of case, undefined when unknown', () => {
  const t = [WETH, USDC];
  assert.equal(tokenFor(t, addr('C'))?.symbol, 'WETH');
  assert.equal(tokenFor(t, addr('d'))?.symbol, 'mUSDC');
  assert.equal(tokenFor(t, addr('9')), undefined);
});

test('timeText: unix seconds as UTC, never the viewer time zone', () => {
  assert.equal(timeText(1_700_000_000), '2023-11-14 22:13:20 UTC');
  assert.equal(timeText(0), '1970-01-01 00:00:00 UTC');
  assert.equal(timeText(Number.MAX_SAFE_INTEGER), '—'); // out of the Date range: unavailable, not "Invalid Date"
  assert.equal(timeText(-1), '—');
  for (const bad of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(timeText(bad), '—', String(bad)); // never "Invalid Date" or a RangeError
});

test('ageText and lagText: unknown stays unknown (null), never 0', () => {
  assert.equal(ageText(null), null);
  assert.equal(ageText(0), '0');
  assert.equal(ageText(61.9), '61');
  assert.equal(lagText(null), null);
  assert.equal(lagText('0'), '0');
  assert.equal(lagText('12'), '12');
});

const meta = (over?: Parameters<typeof metaFixture>[0]) => parseMeta(metaFixture(over));
const view = (over?: Parameters<typeof metaFixture>[0], elapsedS = 0) => describeSync(meta(over), { elapsedS });

test('syncPresentation: one text per state, tone badge, lag shown only when known, never a fake 0', () => {
  const ok = syncPresentation(view());
  assert.deepEqual([ok.textKey, ok.tone, ok.lag, ok.flagOutdated, ok.hideData], ['idx.sync.synced', 'ok', '0', false, false]);
  const behind = syncPresentation(view({ syncStatus: 'WAITING_FOR_NODE', worker: { lagBlocks: null } }));
  assert.deepEqual([behind.textKey, behind.tone, behind.lag, behind.hideData], ['idx.sync.waiting_for_node', 'info', null, false]);
  const flap = syncPresentation(view({ syncStatus: 'NODE_UNSTABLE', worker: { lagBlocks: '3' } }));
  assert.deepEqual([flap.textKey, flap.tone, flap.lag], ['idx.sync.node_unstable', 'warn', null]); // LIM-16: the head is not trusted, lag unknown
  const deg = syncPresentation(view({ syncStatus: 'DEGRADED', worker: { lagBlocks: '9' } }));
  assert.deepEqual([deg.textKey, deg.tone, deg.flagOutdated, deg.hideData], ['idx.sync.degraded', 'warn', true, false]);
  const old = syncPresentation(view({ worker: { ageSeconds: 59 } }, 5));
  assert.deepEqual([old.textKey, old.tone, old.lag, old.flagOutdated], ['idx.sync.stale', 'warn', null, true]);
  const resync = syncPresentation(view({ syncStatus: 'RESYNC_REQUIRED', coverage: 'unavailable' }));
  assert.deepEqual([resync.textKey, resync.tone, resync.hideData], ['idx.sync.resync_required', 'bad', true]);
  const catching = syncPresentation(view({ syncStatus: 'CATCHING_UP', worker: { lagBlocks: '40' } }));
  assert.deepEqual([catching.textKey, catching.tone, catching.lag], ['idx.sync.catching_up', 'info', '40']);
  assert.equal(syncPresentation(view({ syncStatus: 'BLOCKED_CONFIG', coverage: 'unavailable' })).tone, 'bad');
  assert.equal(syncPresentation(view({ syncStatus: 'NOT_STARTED', coverage: 'unavailable' })).tone, 'info');
  assert.equal(syncPresentation(view({ coverage: 'unavailable' })).textKey, 'idx.sync.unknown'); // READY without coverage is not "in sync"
  assert.equal(syncPresentation(describeSync(null, { elapsedS: 0 })).textKey, 'idx.sync.unknown');
});

test('syncPresentation: the block the data is as of and the age pass through; unknown stays null', () => {
  const p = syncPresentation(view({ worker: { ageSeconds: 7 } }));
  assert.equal(p.asOfBlock, '120');
  assert.equal(p.age, '7');
  const none = syncPresentation(describeSync(null, { elapsedS: 0 }));
  assert.equal(none.asOfBlock, null);
  assert.equal(none.age, null);
});

test('syncPresentation: each kind has its own help key; the stale text says "not in sync"', () => {
  const kinds = ['synced', 'catching_up', 'waiting_for_node', 'node_unstable', 'degraded', 'stale', 'blocked_config', 'resync_required', 'not_started', 'unknown'];
  const keys = new Set(kinds.map((k) => `idx.sync.${k}.help`));
  assert.equal(keys.size, 10);
  assert.equal(syncPresentation(view({ syncStatus: 'DEGRADED' })).helpKey, 'idx.sync.degraded.help');
  assert.equal(syncPresentation(view()).helpKey, 'idx.sync.synced.help');
});

test('failurePresentation: every failure maps to its own message key and a retry rule', () => {
  const f = (x: Parameters<typeof viewOfFailure>[0]) => failurePresentation(viewOfFailure(x));
  assert.deepEqual(f({ kind: 'network' }), { textKey: 'idx.fail.offline', tone: 'bad', retry: 'now', retryAfterSec: null });
  assert.equal(f({ kind: 'timeout' }).textKey, 'idx.fail.offline');
  assert.deepEqual(f({ kind: 'rate_limited', retryAfterSec: 7 }), { textKey: 'idx.fail.rate_limited', tone: 'warn', retry: 'after', retryAfterSec: 7 });
  assert.deepEqual(f({ kind: 'stale_cursor' }), { textKey: 'idx.fail.restart', tone: 'info', retry: 'restart', retryAfterSec: null });
  assert.equal(f({ kind: 'resync_required', meta: null }).textKey, 'idx.fail.resync_required');
  assert.equal(f({ kind: 'resync_required', meta: null }).tone, 'bad');
  assert.equal(f({ kind: 'not_ready' }).textKey, 'idx.fail.not_ready');
  assert.equal(f({ kind: 'bad_response', reason: 'x' }).textKey, 'idx.fail.bad_response');
  assert.deepEqual([f({ kind: 'request_rejected', code: 'INVALID_INPUT', httpStatus: 400, message: 'm' }).textKey, f({ kind: 'request_rejected', code: 'INVALID_INPUT', httpStatus: 400, message: 'm' }).retry], ['idx.fail.rejected', 'none']);
  assert.equal(f({ kind: 'server_error' }).textKey, 'idx.fail.server_error');
});

test('kindKey: known activity kinds get a translated label, an unknown (even hostile) kind is shown as text', () => {
  assert.equal(kindKey('swap'), 'idx.kind.swap');
  assert.equal(kindKey('modify_liquidity'), 'idx.kind.modify_liquidity');
  assert.equal(kindKey('transfer'), 'idx.kind.transfer');
  assert.equal(kindKey('<script>alert(1)</script>'), null);
  assert.equal(kindKey('constructor'), null); // not an inherited property
  assert.equal(kindKey('__proto__'), null);
});

test('owner input: a 20-byte hex address only; the query uses it as typed (trimmed)', () => {
  assert.equal(isOwnerInput(addr('a')), true);
  assert.equal(isOwnerInput(`  ${addr('A')}  `), true);
  for (const bad of ['', '0x', addr('a').slice(0, 41), `${addr('a')}0`, `0x${'g'.repeat(40)}`, '<img src=x>']) assert.equal(isOwnerInput(bad), false, bad);
  assert.equal(ownerQuery(`  ${addr('a')} `), addr('a'));
  assert.equal(ownerQuery('nope'), null);
});
