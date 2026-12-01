/** P6 G6: the Security Lab evidence schema. Concrete expectations; the validator must catch each lie below. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCHEMA, redactHashes, stripVolatile, summarize, validateEvidence, type Evidence, type ScenarioResult } from '../../lab/evidence.ts';

const H64 = `0x${'ab12cd34'.repeat(8)}`;
const scenario = (over: Partial<ScenarioResult> = {}): ScenarioResult => ({
  id: 'L01',
  title: 'sample',
  refs: ['ADR-0003'],
  description: 'd',
  checks: [{ name: 'fee', expected: 1000, actual: 1000, ok: true }],
  receipts: [{ label: 'swap', status: 'success', block: 12, hash: '0xab12cd34…cd34ab' }],
  measurements: { feePips: 1000 },
  limits: ['one fixture'],
  verdict: 'PASS',
  ...over,
});
const evidence = (over: Partial<Evidence> = {}): Evidence => {
  const scenarios = [scenario(), scenario({ id: 'L02', checks: [{ name: 'revert', expected: 'WorseningSwapBlocked', actual: 'WorseningSwapBlocked', ok: true }] })];
  return {
    schema: SCHEMA,
    meta: { commit: 'abcdef0', command: 'script/local/p6_lab_run.sh', chainId: 31337, rpc: 'http://127.0.0.1:9000', startedAt: '2026-11-25T00:00:00Z', finishedAt: '2026-11-25T00:01:00Z', config: { maxDeviationBps: 200 }, tools: { anvil: 'x' } },
    summary: { total: 2, pass: 2, fail: 0, verdict: 'PASS' },
    scenarios,
    disclaimer: 'TEST verdicts on one local fixture; not a safety proof.',
    ...over,
  };
};

test('a well formed evidence file has no problems', () => {
  assert.deepEqual(validateEvidence(evidence()), []);
});

test('every kind of lie is reported, by name', () => {
  const bad = (e: unknown, needle: string) => assert.ok(validateEvidence(e).some((p) => p.includes(needle)), `${needle} not reported: ${JSON.stringify(validateEvidence(e))}`);
  bad({ ...evidence(), schema: 'x/9' }, 'schema');
  bad({ ...evidence(), scenarios: [] }, 'scenarios');
  bad(evidence({ scenarios: [scenario(), scenario()], summary: { total: 2, pass: 2, fail: 0, verdict: 'PASS' } }), 'duplicate id');
  bad(evidence({ scenarios: [scenario({ checks: [{ name: 'fee', expected: 1000, actual: 3000, ok: true }] }), scenario({ id: 'L02' })] }), 'ok flag');
  bad(evidence({ scenarios: [scenario({ checks: [{ name: 'fee', expected: 1000, actual: 3000, ok: false }] }), scenario({ id: 'L02' })] }), 'verdict');
  bad(evidence({ scenarios: [scenario({ checks: [] }), scenario({ id: 'L02' })] }), 'checks');
  bad(evidence({ summary: { total: 2, pass: 1, fail: 1, verdict: 'PASS' } }), 'summary');
  bad(evidence({ scenarios: [scenario({ receipts: [{ label: 's', status: 'success', block: 1, hash: H64 }] }), scenario({ id: 'L02' })] }), '64-hex');
  bad(evidence({ scenarios: [scenario({ id: 'bad id' }), scenario({ id: 'L02' })] }), 'id');
  bad(evidence({ scenarios: [scenario({ error: 'boom' }), scenario({ id: 'L02' })] }), 'verdict');
  bad(evidence({ meta: { ...evidence().meta, chainId: 1 } }), 'chainId');
  bad(evidence({ disclaimer: '' }), 'disclaimer');
});

test('a bare 64-hex string (no 0x) is refused too, wherever it is nested', () => {
  const e = evidence();
  (e.scenarios[0] as ScenarioResult).measurements = { deep: { list: [`${'0f'.repeat(32)}`] } };
  assert.ok(validateEvidence(e).some((p) => p.includes('64-hex')));
});

test('redactHashes shortens every 64-hex string, keeps addresses and short numbers, and leaves nothing for the scanner', () => {
  const out = redactHashes({ a: H64, n: [H64, `x ${H64} y`], addr: '0x4e59b44847b379578588920cA78FbF26c0B4956C', k: 7, bare: '0f'.repeat(32) });
  assert.equal(out.a, '0xab12cd34…ab12cd34');
  assert.deepEqual(out.n, ['0xab12cd34…ab12cd34', 'x 0xab12cd34…ab12cd34 y']);
  assert.equal(out.addr, '0x4e59b44847b379578588920cA78FbF26c0B4956C');
  assert.equal(out.k, 7);
  assert.equal(out.bare, '0f0f0f0f…0f0f0f0f');
  assert.ok(!/[0-9a-fA-F]{64}/.test(JSON.stringify(out)));
});

test('stripVolatile removes exactly the run-specific fields (times, rpc url, tool versions, receipt hashes) and nothing else', () => {
  const e = stripVolatile(evidence());
  assert.equal(e.meta.startedAt, '');
  assert.equal(e.meta.finishedAt, '');
  assert.equal(e.meta.rpc, '');
  assert.deepEqual(e.meta.tools, {});
  assert.equal(e.scenarios[0]?.receipts[0]?.hash, '');
  assert.equal(e.scenarios[0]?.receipts[0]?.block, 12);
  assert.equal(e.meta.commit, 'abcdef0');
  assert.equal(e.scenarios[0]?.measurements['feePips'], 1000);
  assert.deepEqual(stripVolatile(stripVolatile(evidence())), e, 'idempotent');
});

test('summarize counts verdicts; one FAIL makes the whole run FAIL; zero scenarios is FAIL', () => {
  assert.deepEqual(summarize([scenario(), scenario({ id: 'L02' })]), { total: 2, pass: 2, fail: 0, verdict: 'PASS' });
  assert.deepEqual(summarize([scenario(), scenario({ id: 'L02', verdict: 'FAIL' })]), { total: 2, pass: 1, fail: 1, verdict: 'FAIL' });
  assert.deepEqual(summarize([]), { total: 0, pass: 0, fail: 0, verdict: 'FAIL' });
});
