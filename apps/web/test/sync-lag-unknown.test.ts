import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeSync } from '../src/lib/indexer/status.ts';
import { SchemaError, parseEnvelope, parseMeta } from '../src/lib/indexer/schema.ts';
import { syncPresentation } from '../src/features/activity/model.ts';
import { translate } from '../src/i18n/strings.ts';
import { metaFixture, single, syncFixture } from './fixtures/api.ts';

/**
 * LIM-16 (Master Spec v2.48): the API now says lagBlocks null + lagUnknownReason when the lag is unknown (DEGRADED and every state where
 * observed_head is not trustworthy). The client accepts the new field (and an older API without it), never turns an unknown lag into a
 * number, and shows "chưa xác định" / "unknown", not "0".
 */
const view = (over: Parameters<typeof metaFixture>[0]) => describeSync(parseMeta(metaFixture(over)), { elapsedS: 0 });

test('LIM-16 web schema: meta.worker and /v1/sync accept lagUnknownReason (a text or null) and still accept an API without it', () => {
  assert.equal(parseMeta(metaFixture({ syncStatus: 'DEGRADED', worker: { lagBlocks: null, lagUnknownReason: 'worker_degraded' } })).worker.lagUnknownReason, 'worker_degraded');
  assert.equal(parseMeta(metaFixture({ worker: { lagBlocks: '0', lagUnknownReason: null } })).worker.lagUnknownReason, null);
  assert.equal(parseMeta(metaFixture({})).worker.lagUnknownReason, null, 'the fixture has the field, as the real API always sends it (null when lag is known)');
  const older = metaFixture({});
  delete (older['worker'] as Record<string, unknown>)['lagUnknownReason'];
  assert.equal(parseMeta(older).worker.lagUnknownReason, undefined, 'older API: field absent');
  const olderSync = syncFixture();
  delete olderSync['lagUnknownReason'];
  assert.equal(parseEnvelope('sync', single(olderSync)).data.lagUnknownReason, undefined, 'older API: /v1/sync without the field');
  const s = parseEnvelope('sync', single(syncFixture({ status: 'DEGRADED', lagBlocks: null, lagUnknownReason: 'worker_degraded', target: null })));
  assert.deepEqual([s.data.lagBlocks, s.data.lagUnknownReason], [null, 'worker_degraded']);
  assert.throws(() => parseMeta(metaFixture({ worker: { lagUnknownReason: 7 } })), SchemaError, 'a number there is not a reason');
});

test('LIM-16 web: READY shows the real lag; DEGRADED / NODE_UNSTABLE show "unknown" even if an older API still sends a number', () => {
  assert.equal(view({}).lag, '0');
  assert.equal(view({ syncStatus: 'CATCHING_UP', worker: { lagBlocks: '12' } }).lag, '12');
  assert.equal(view({ syncStatus: 'DEGRADED', worker: { lagBlocks: null, lagUnknownReason: 'worker_degraded' } }).lag, null);
  assert.equal(view({ syncStatus: 'DEGRADED', worker: { lagBlocks: '0' } }).lag, null, 'the incident value: a frozen 0 is not shown');
  assert.equal(view({ syncStatus: 'NODE_UNSTABLE', worker: { lagBlocks: '3' } }).lag, null);
  assert.equal(syncPresentation(view({ syncStatus: 'DEGRADED', worker: { lagBlocks: '0' } })).lag, null);
});

test('LIM-16 web: the unknown lag reads "chưa xác định" / "unknown" and the badge uses that text whenever lag is null', () => {
  assert.equal(translate('vi', 'idx.sync.lagUnknown'), 'Độ trễ: chưa xác định');
  assert.equal(translate('en', 'idx.sync.lagUnknown'), 'Lag: unknown');
  assert.equal(translate('vi', 'idx.sync.lag', { n: '0' }), 'Chậm 0 khối', 'a known 0 is still shown as 0');
  const badge = readFileSync(join(import.meta.dirname, '..', 'src', 'features', 'activity', 'SyncBadge.tsx'), 'utf8');
  assert.match(badge, /p\.lag === null \? t\('idx\.sync\.lagUnknown'\) : t\('idx\.sync\.lag', \{ n: p\.lag \}\)/);
});
