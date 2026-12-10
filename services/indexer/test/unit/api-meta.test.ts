/**
 * P6 G5: how the API turns the worker's row (sync_state) into what a client may rely on. The rules that matter:
 * the headline never says READY unless lag is KNOWN and zero; a node that is behind is "waiting for the node", not a data
 * error; a worker that stopped writing is STALE whatever its last word was; lag is null (never 0, never negative) when unknown.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMeta, classifySync, deploymentIdOf, type SyncRow } from '../../src/api/meta.ts';

const H = (n: number) => `0x${n.toString(16).padStart(64, '0')}`;
const row = (o: Partial<SyncRow> = {}): SyncRow => ({
  ns: 1, chainId: '31337', status: 'SYNCING', indexedHeight: '10', indexedHash: H(10), indexedIsCanonical: true, datasetRevision: '3',
  observedHead: '10', observedHeadHash: H(10), lastErrorClass: null, updatedAt: '2026-11-25T10:00:00.000Z', ageSeconds: 2, ...o,
});
const opt = { confirmations: 0n, staleAfterS: 60 };

test('caught up and fresh is READY; behind is CATCHING_UP with the exact lag', () => {
  assert.deepEqual(classifySync(row(), opt), { syncStatus: 'READY', stale: false, lagBlocks: '0', lagUnknownReason: null, target: '10', serving: true });
  const c = classifySync(row({ observedHead: '25' }), opt);
  assert.deepEqual([c.syncStatus, c.lagBlocks, c.target, c.serving], ['CATCHING_UP', '15', '25', true]);
});

test('the confirmation depth C lowers the target, never below zero', () => {
  const c = classifySync(row({ observedHead: '12' }), { ...opt, confirmations: 2n });
  assert.deepEqual([c.target, c.lagBlocks, c.syncStatus], ['10', '0', 'READY']);
  assert.equal(classifySync(row({ indexedHeight: '0', indexedHash: H(0), observedHead: '1' }), { ...opt, confirmations: 5n }).target, '0');
});

test('lag is unknown (null), not 0 and not negative, when the observed head is missing or below the checkpoint', () => {
  const none = classifySync(row({ observedHead: null, observedHeadHash: null }), opt);
  assert.deepEqual([none.lagBlocks, none.target, none.syncStatus], [null, null, 'CATCHING_UP']);
  const low = classifySync(row({ observedHead: '7' }), opt);
  assert.deepEqual([low.lagBlocks, low.syncStatus], [null, 'CATCHING_UP']);
});

test('node_behind is WAITING_FOR_NODE and its observed head is the node LOW head: lag stays null even above the checkpoint', () => {
  const r = row({ status: 'DEGRADED', lastErrorClass: 'node_behind', observedHead: '4' });
  assert.deepEqual(classifySync(r, opt), { syncStatus: 'WAITING_FOR_NODE', stale: false, lagBlocks: null, lagUnknownReason: 'node_behind', target: null, serving: true });
  assert.equal(classifySync({ ...r, observedHead: '99' }, opt).lagBlocks, null, 'never inferred from a head the node said while behind');
});

test('node_flapping, any other DEGRADED class, BLOCKED_CONFIG and RESYNC_REQUIRED each have their own headline', () => {
  assert.equal(classifySync(row({ status: 'DEGRADED', lastErrorClass: 'node_flapping' }), opt).syncStatus, 'NODE_UNSTABLE');
  assert.equal(classifySync(row({ status: 'DEGRADED', lastErrorClass: 'rpc_unavailable' }), opt).syncStatus, 'DEGRADED');
  assert.equal(classifySync(row({ status: 'DEGRADED', lastErrorClass: null }), opt).syncStatus, 'DEGRADED');
  const blocked = classifySync(row({ status: 'BLOCKED_CONFIG', lastErrorClass: 'config_chain_mismatch' }), opt);
  assert.deepEqual([blocked.syncStatus, blocked.serving], ['BLOCKED_CONFIG', true]);
  const resync = classifySync(row({ status: 'RESYNC_REQUIRED', lastErrorClass: 'reorg_too_deep' }), opt);
  assert.deepEqual([resync.syncStatus, resync.serving], ['RESYNC_REQUIRED', false]);
});

test('a worker that stopped writing is STALE (UI: not in sync) whatever it said last; the boundary is exact', () => {
  assert.equal(classifySync(row({ ageSeconds: 60 }), opt).syncStatus, 'READY', 'exactly the limit is still fresh');
  const old = classifySync(row({ ageSeconds: 61 }), opt);
  assert.deepEqual([old.syncStatus, old.stale, old.serving], ['STALE', true, true]);
  assert.equal(classifySync(row({ ageSeconds: 600, status: 'DEGRADED', lastErrorClass: 'node_behind' }), opt).syncStatus, 'STALE');
  assert.equal(classifySync(row({ ageSeconds: 600, status: 'BLOCKED_CONFIG' }), opt).syncStatus, 'BLOCKED_CONFIG');
  assert.equal(classifySync(row({ ageSeconds: 600, status: 'BLOCKED_CONFIG' }), opt).stale, true, 'age still shown');
  assert.equal(classifySync(row({ ageSeconds: 600, status: 'RESYNC_REQUIRED' }), opt).syncStatus, 'RESYNC_REQUIRED');
});

test('nothing indexed yet is NOT_STARTED and not served; a checkpoint block that is no longer canonical is not served either', () => {
  const n = classifySync(row({ indexedHeight: null, indexedHash: null, indexedIsCanonical: null }), opt);
  assert.deepEqual([n.syncStatus, n.serving, n.lagBlocks], ['NOT_STARTED', false, null]);
  const orphan = classifySync(row({ indexedIsCanonical: false }), opt);
  assert.deepEqual([orphan.serving, orphan.syncStatus], [false, 'DEGRADED']);
  assert.equal(classifySync(row({ indexedHeight: null, indexedHash: null, indexedIsCanonical: null, status: 'RESYNC_REQUIRED' }), opt).syncStatus, 'RESYNC_REQUIRED');
});

test('deploymentId is d- plus the first 8 hex of the manifest digest', () => {
  assert.equal(deploymentIdOf(`0x${'ab12cd34'}${'0'.repeat(56)}`), 'd-ab12cd34');
  assert.match(deploymentIdOf(H(0xdead)), /^d-[0-9a-f]{8}$/);
});

test('buildMeta carries every field of the envelope from one row; numbers are decimal strings; no data -> null, not zero', () => {
  const r = row({ observedHead: '12' });
  const m = buildMeta({ row: r, cls: classifySync(r, opt), deploymentId: 'd-00000002', confirmations: 0n, generatedAt: new Date('2026-11-25T10:00:05.000Z'), methodology: { k: 'v' } });
  assert.deepEqual(m, {
    apiVersion: '1', chainId: '31337', deploymentId: 'd-00000002', datasetRevision: '3', namespace: '1',
    asOf: { number: '10', hash: H(10) }, indexedThrough: { number: '10', hash: H(10) }, observedHead: { number: '12', hash: H(10) },
    syncStatus: 'CATCHING_UP', worker: { status: 'SYNCING', errorClass: null, updatedAt: '2026-11-25T10:00:00.000Z', ageSeconds: 2, stale: false, lagBlocks: '2', lagUnknownReason: null },
    coverage: 'completeThroughAsOf', confirmationPolicy: { depth: '0', meaning: 'indexing-delay' }, consensusFinality: 'unknown', source: 'canonical-indexer',
    generatedAt: '2026-11-25T10:00:05.000Z', methodology: { k: 'v' },
  });
  const nil = row({ indexedHeight: null, indexedHash: null, indexedIsCanonical: null, observedHead: null, observedHeadHash: null });
  const m2 = buildMeta({ row: nil, cls: classifySync(nil, opt), deploymentId: 'd-00000002', confirmations: 0n, generatedAt: new Date(0), methodology: {} });
  assert.deepEqual([m2['asOf'], m2['indexedThrough'], m2['observedHead'], m2['coverage']], [null, null, null, 'unavailable']);
});

test('coverage is unavailable when the data is not served (RESYNC_REQUIRED) and the confirmation depth is the configured one', () => {
  const r = row({ status: 'RESYNC_REQUIRED', lastErrorClass: 'reorg_too_deep' });
  const m = buildMeta({ row: r, cls: classifySync(r, opt), deploymentId: 'd-00000002', confirmations: 12n, generatedAt: new Date(0), methodology: {} });
  assert.equal(m['coverage'], 'unavailable');
  assert.deepEqual(m['confirmationPolicy'], { depth: '12', meaning: 'indexing-delay' });
});

test('a stale worker\'s lag is UNKNOWN (null), never the "0" it last saw: nobody is watching the node any more', () => {
  const old = classifySync(row({ ageSeconds: 61, observedHead: '10' }), opt);
  assert.deepEqual([old.syncStatus, old.lagBlocks, old.target], ['STALE', null, null]);
  const old2 = classifySync(row({ ageSeconds: 600, observedHead: '25' }), opt);
  assert.deepEqual([old2.lagBlocks, old2.target], [null, null], 'also when the last look showed a gap');
  assert.equal(classifySync(row({ ageSeconds: 60, observedHead: '10' }), opt).lagBlocks, '0', 'a fresh worker keeps its exact lag');
});
