/**
 * LIM-16 (Master Spec v2.48; incident 2026-12-06): /v1/sync said "lag 0 blocks" while the status was DEGRADED, because observed_head
 * froze when the worker failed. Lag is now KNOWN only when the worker is healthy and fresh and its head is trustworthy; in every other
 * state it is null and `lagUnknownReason` says why, so a client can tell "not behind" (lag '0', reason null) from "unknown" (null + reason).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMeta, classifySync, type SyncRow } from '../../src/api/meta.ts';

const H = (n: number) => `0x${n.toString(16).padStart(64, '0')}`;
const row = (o: Partial<SyncRow> = {}): SyncRow => ({
  ns: 1, chainId: '11155111', status: 'SYNCING', indexedHeight: '10', indexedHash: H(10), indexedIsCanonical: true, datasetRevision: '3',
  observedHead: '10', observedHeadHash: H(10), lastErrorClass: null, updatedAt: '2026-12-06T10:00:00.000Z', ageSeconds: 2, ...o,
});
const opt = { confirmations: 0n, staleAfterS: 60 };
const lagOf = (o: Partial<SyncRow>) => { const c = classifySync(row(o), opt); return [c.lagBlocks, c.lagUnknownReason]; };

test('LIM-16 READY / CATCHING_UP: the real lag, and no reason (not behind is a known 0)', () => {
  assert.deepEqual(lagOf({}), ['0', null]);
  assert.deepEqual(lagOf({ observedHead: '25' }), ['15', null]);
});

test('LIM-16 the incident: DEGRADED with observed_head frozen at the checkpoint is NOT lag 0: lag null, reason worker_degraded', () => {
  for (const err of ['rpc_unavailable', 'reorg_storm', 'cas_lost', 'parent_hash_mismatch', 'node_flapping', null]) {
    const c = classifySync(row({ status: 'DEGRADED', lastErrorClass: err }), opt);
    assert.deepEqual([c.lagBlocks, c.target, c.lagUnknownReason], [null, null, 'worker_degraded'], `class ${String(err)}`);
    assert.notEqual(c.syncStatus, 'READY');
  }
  assert.deepEqual(lagOf({ status: 'DEGRADED', lastErrorClass: 'rpc_unavailable', observedHead: '40' }), [null, 'worker_degraded'], 'a frozen gap is not trusted either');
});

test('LIM-16 every other state where observed_head cannot be trusted says why', () => {
  assert.deepEqual(lagOf({ status: 'DEGRADED', lastErrorClass: 'node_behind', observedHead: '4' }), [null, 'node_behind']);
  assert.deepEqual(lagOf({ ageSeconds: 61 }), [null, 'worker_stale']);
  assert.deepEqual(lagOf({ indexedIsCanonical: false }), [null, 'index_not_canonical']);
  assert.deepEqual(lagOf({ status: 'BLOCKED_CONFIG', lastErrorClass: 'config_chain_mismatch' }), [null, 'blocked_config']);
  assert.deepEqual(lagOf({ status: 'RESYNC_REQUIRED', lastErrorClass: 'reorg_too_deep' }), [null, 'resync_required']);
  assert.deepEqual(lagOf({ indexedHeight: null, indexedHash: null, indexedIsCanonical: null }), [null, 'not_started']);
  assert.deepEqual(lagOf({ observedHead: null, observedHeadHash: null }), [null, 'no_observed_head']);
  assert.deepEqual(lagOf({ observedHead: '7' }), [null, 'head_below_index']);
});

test('LIM-16 the meta envelope carries the reason next to lagBlocks (meta.worker)', () => {
  const r = row({ status: 'DEGRADED', lastErrorClass: 'rpc_unavailable' });
  const m = buildMeta({ row: r, cls: classifySync(r, opt), deploymentId: 'd-00000002', confirmations: 0n, generatedAt: new Date(0), methodology: {} });
  const w = m['worker'] as Record<string, unknown>;
  assert.deepEqual([m['syncStatus'], w['lagBlocks'], w['lagUnknownReason']], ['DEGRADED', null, 'worker_degraded']);
  const ok = row();
  const w2 = buildMeta({ row: ok, cls: classifySync(ok, opt), deploymentId: 'd-00000002', confirmations: 0n, generatedAt: new Date(0), methodology: {} })['worker'] as Record<string, unknown>;
  assert.deepEqual([w2['lagBlocks'], w2['lagUnknownReason']], ['0', null]);
});
