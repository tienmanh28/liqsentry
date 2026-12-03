import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncKindNeedsColdStartHint, failureKindNeedsColdStartHint } from '../src/features/activity/model.ts';
import { STRINGS, translate } from '../src/i18n/strings.ts';
import type { FailureKind, SyncKind } from '../src/lib/indexer/status.ts';

/** P7-5: the hosted API sleeps after 15 min idle and needs about a minute to wake; the page must say so where the user meets the effect. */
const SYNC: SyncKind[] = ['synced', 'catching_up', 'waiting_for_node', 'node_unstable', 'degraded', 'stale', 'blocked_config', 'resync_required', 'not_started', 'unknown'];
const FAIL: FailureKind[] = ['offline', 'rate_limited', 'restart', 'resync_required', 'not_ready', 'bad_response', 'rejected', 'server_error'];

test('the hint is shown only on the hosted build, and only for the states a sleeping server causes', () => {
  assert.deepEqual(SYNC.filter((k) => syncKindNeedsColdStartHint(true, k)), ['catching_up', 'stale', 'not_started', 'unknown']);
  assert.deepEqual(FAIL.filter((k) => failureKindNeedsColdStartHint(true, k)), ['offline', 'not_ready', 'server_error']);
  assert.deepEqual(SYNC.filter((k) => syncKindNeedsColdStartHint(false, k)), []);
  assert.deepEqual(FAIL.filter((k) => failureKindNeedsColdStartHint(false, k)), []);
});

test('the text names the 15 minute sleep and the about one minute wake-up, in both languages, and never calls a stale view current', () => {
  assert.ok('idx.coldstart' in STRINGS);
  for (const lang of ['vi', 'en'] as const) {
    const s = translate(lang, 'idx.coldstart');
    assert.match(s, /15/);
    assert.match(s, /1 (phút|minute)|một phút/);
    assert.doesNotMatch(s, /đã đồng bộ|is in sync|an toàn|safe/i);
  }
});
