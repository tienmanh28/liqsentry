import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SNAPSHOT_SCHEMA, parseSnapshot, KNOWN_LIMITS } from '../src/lib/lab/snapshot.ts';
import { buildSnapshot } from '../scripts/lab-snapshot.ts';
import { SchemaError } from '../src/lib/indexer/schema.ts';
import { evidenceFixture, IDS } from './fixtures/lab.ts';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const snap = () => buildSnapshot(evidenceFixture());
const rejects = (x: unknown, path?: string) => assert.throws(() => parseSnapshot(x), (e: unknown) => e instanceof SchemaError && (path === undefined || e.path.includes(path)), path ?? 'must reject');

test('buildSnapshot keeps the 11 scenarios and drops command, rpc, receipt hashes and accounts', () => {
  const s = snap();
  assert.equal(s.schema, SNAPSHOT_SCHEMA);
  assert.deepEqual(s.scenarios.map((x) => x.id), [...IDS]);
  const text = JSON.stringify(s);
  for (const leak of ['/home/', 'someone', 'http://', '127.0.0.1', '8945', 'rpc', 'command', '…', 'node-unlocked']) assert.equal(text.includes(leak), false, `leaks ${leak}`);
  assert.equal(/[0-9a-fA-F]{64}/.test(text), false);
  assert.deepEqual(s.scenarios[0]?.receipts, [{ label: 'oracle setRound', status: 'success', block: 69 }]);
  assert.deepEqual(s.meta.validFor, { pools: 1, maxDeviationBps: 200, oracle: 'mock' });
  assert.equal(s.meta.commit, '5af7c3e');
  assert.equal(s.meta.runAt, '2026-11-25T19:48:18.057Z');
});

test('buildSnapshot refuses a dirty tree, a foreign schema, a lying summary and a wrong scenario set', () => {
  assert.throws(() => buildSnapshot(evidenceFixture({ commit: '745233b+uncommitted' })), /commit/);
  assert.throws(() => buildSnapshot({ ...evidenceFixture(), schema: 'other/1' }), /schema/);
  const e = clone(evidenceFixture()) as { summary: { pass: number }; scenarios: unknown[] };
  e.summary.pass = 10;
  assert.throws(() => buildSnapshot(e), /summary/);
  const f = clone(evidenceFixture()) as { scenarios: unknown[]; summary: { total: number; pass: number } };
  f.scenarios.pop();
  f.summary.total = 10;
  f.summary.pass = 10;
  assert.throws(() => buildSnapshot(f), /L01..L11/);
  assert.throws(() => buildSnapshot(null), /evidence/);
  const g = clone(evidenceFixture()) as { meta: { config: { maxDeviationBps: unknown } } };
  g.meta.config.maxDeviationBps = '200';
  assert.throws(() => buildSnapshot(g), /maxDeviationBps/);
});

test('a FAIL in the evidence stays a FAIL in the snapshot (nothing is turned green)', () => {
  const s = buildSnapshot(evidenceFixture({ failIn: 'L05' }));
  assert.deepEqual([s.summary.verdict, s.summary.pass, s.summary.fail, s.scenarios[4]?.verdict], ['FAIL', 10, 1, 'FAIL']);
  assert.equal(parseSnapshot(clone(s)).summary.fail, 1);
});

test('parseSnapshot accepts what buildSnapshot makes and keeps hostile text as text', () => {
  const s = clone(snap());
  s.scenarios[0]!.title = '<img src=x onerror=alert(1)>';
  assert.equal(parseSnapshot(s).scenarios[0]?.title, '<img src=x onerror=alert(1)>');
});

test('parseSnapshot fails closed: shape, ids, summary arithmetic, verdict vs checks, ok flag vs expected/actual, 64-hex, extras', () => {
  const s = clone(snap());
  rejects(null);
  rejects({ ...s, schema: 'x' }, 'schema');
  rejects({ ...s, extra: 1 }, 'extra');
  rejects({ ...s, scenarios: s.scenarios.slice(1) }, 'scenarios');
  rejects({ ...s, scenarios: [...s.scenarios.slice(0, 10), { ...s.scenarios[10]!, id: 'L10' }] }, 'scenarios');
  rejects({ ...s, summary: { ...s.summary, pass: 10, fail: 1 } }, 'summary');
  rejects({ ...s, summary: { ...s.summary, verdict: 'FAIL' } }, 'summary');
  const badVerdict = clone(s);
  badVerdict.scenarios[1]!.checks[1]!.ok = false; // ok flag disagrees with expected == actual
  rejects(badVerdict, 'checks');
  const lie = clone(s);
  lie.scenarios[1]!.checks[1] = { name: 'x', expected: 1, actual: 2, ok: false }; // honest check but the scenario still says PASS
  rejects(lie, 'verdict');
  const hex = clone(s);
  hex.scenarios[2]!.description = `see 0x${'a'.repeat(64)}`;
  rejects(hex, 'description');
  const hexKey = clone(s);
  (hexKey.scenarios[2]!.measurements as Record<string, unknown>)['a'.repeat(64)] = 1;
  rejects(hexKey);
  rejects({ ...s, meta: { ...s.meta, commit: 'main' } }, 'commit');
  rejects({ ...s, meta: { ...s.meta, commit: '5af7c3e+dirty' } }, 'commit');
  rejects({ ...s, meta: { ...s.meta, chainId: 1 } }, 'chainId');
  rejects({ ...s, meta: { ...s.meta, validFor: { pools: 2, maxDeviationBps: 200, oracle: 'mock' } } }, 'validFor');
  rejects({ ...s, meta: { ...s.meta, runAt: 'yesterday' } }, 'runAt');
});

const msg = (x: unknown, re: RegExp) => assert.throws(() => parseSnapshot(x), (e: unknown) => e instanceof SchemaError && re.test(e.message), String(re));
type Mut = { meta: Record<string, unknown>; summary: Record<string, unknown>; scenarios: Array<Record<string, unknown>>; disclaimer: string } & Record<string, unknown>;
const fresh = () => clone(snap()) as unknown as Mut;

test('parseSnapshot: each structural rule fires for its own reason (missing field, caps, empty lists, number kinds)', () => {
  const noKey = fresh();
  delete noKey.meta['tools'];
  msg(noKey, /meta\.tools: missing field/);
  const noScen = fresh();
  delete noScen.scenarios[3]!['limits'];
  msg(noScen, /scenarios\[3\]\.limits: missing field/);
  const long = fresh();
  long.scenarios[0]!['description'] = 'x'.repeat(2001);
  msg(long, /description: expected text/);
  const noChecks = fresh();
  noChecks.scenarios[0]!['checks'] = [];
  msg(noChecks, /checks: a scenario with no check proves nothing/);
  const noLimits = fresh();
  noLimits.scenarios[4]!['limits'] = [];
  msg(noLimits, /limits: every scenario must state/);
  const emptyLimit = fresh();
  emptyLimit.scenarios[4]!['limits'] = [''];
  msg(emptyLimit, /limits\[0\]: expected non-empty text/);
  const emptyTitle = fresh();
  emptyTitle.scenarios[0]!['title'] = '';
  msg(emptyTitle, /title: expected non-empty text/);
  const ten = fresh();
  ten.scenarios.pop();
  ten.summary = { total: 10, pass: 10, fail: 0, verdict: 'PASS' };
  msg(ten, /scenarios: expected exactly L01\.\.L11/);
  const total = fresh();
  total.summary['total'] = 12;
  msg(total, /summary: the summary does not match/);
  const blk = fresh();
  ((blk.scenarios[0]!['receipts'] as Array<Record<string, unknown>>)[0] as Record<string, unknown>)['block'] = -1;
  msg(blk, /block: expected a non-negative integer/);
  const status = fresh();
  ((status.scenarios[0]!['receipts'] as Array<Record<string, unknown>>)[0] as Record<string, unknown>)['status'] = 5;
  msg(status, /status: expected text/);
  for (const bad of [NaN, Infinity]) {
    const m = fresh();
    (m.scenarios[0]!['measurements'] as Record<string, unknown>)['x'] = bad;
    msg(m, /measurements\.x: expected a finite number/);
  }
  const many = fresh();
  many.scenarios[0]!['measurements'] = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, i]));
  msg(many, /measurements: too many measurements/);
  const refs = fresh();
  refs.scenarios[0]!['refs'] = Array.from({ length: 101 }, () => 'TH-1');
  msg(refs, /refs: expected a list of at most 100/);
  const tiers = fresh();
  tiers.meta['config'] = { ...(tiers.meta['config'] as object), hookFeeTiersPips: Array.from({ length: 11 }, () => 1000) };
  msg(tiers, /hookFeeTiersPips: expected a list of at most 10/);
  for (const nested of [[[1]], { a: 1 }, [{ a: 1 }]]) {
    const n = fresh();
    ((n.scenarios[0]!['checks'] as Array<Record<string, unknown>>)[0] as Record<string, unknown>)['expected'] = nested;
    rejects(n, 'expected');
  }
  const flat = fresh();
  const c0 = (flat.scenarios[0]!['checks'] as Array<Record<string, unknown>>)[0] as Record<string, unknown>;
  c0['expected'] = ['a', 1];
  c0['actual'] = ['a', 1];
  assert.deepEqual(parseSnapshot(flat).scenarios[0]?.checks[0]?.expected, ['a', 1]);
});

test('parseSnapshot: the honesty statements and the one-fixture limits are required, not optional', () => {
  const a = fresh();
  a.disclaimer = 'This is not a safety proof.';
  msg(a, /disclaimer: the one-fixture/);
  const b = fresh();
  b.disclaimer = 'Results on ONE local Anvil fixture.';
  msg(b, /disclaimer: the one-fixture/);
  const day = fresh();
  day.meta['runAt'] = '2026-11-25';
  msg(day, /meta\.runAt: expected an ISO UTC time/);
  const real = fresh();
  (real.meta['validFor'] as Record<string, unknown>)['oracle'] = 'chainlink';
  msg(real, /validFor: the snapshot is only valid for one pool and a mock oracle/);
  const dirty = fresh();
  dirty.meta['commit'] = '5af7c3e+x';
  msg(dirty, /commit: expected a clean commit id/);
  const dev = fresh();
  (dev.meta['validFor'] as Record<string, unknown>)['maxDeviationBps'] = -1;
  msg(dev, /maxDeviationBps: expected a non-negative integer/);
});

test('buildSnapshot reports its own precondition (a readable "lab evidence:" message), before the schema check', () => {
  const ev = () => clone(evidenceFixture()) as { meta: { commit: string; config: Record<string, unknown> }; scenarios: unknown[]; summary: Record<string, unknown> };
  const dirty = ev();
  dirty.meta.commit = '5af7c3e+uncommitted';
  assert.throws(() => buildSnapshot(dirty), /lab evidence: commit is not a clean commit id/);
  const oracle = ev();
  oracle.meta.config['oracle'] = 'chainlink';
  assert.throws(() => buildSnapshot(oracle), /lab evidence: config\.oracle is not a mock oracle/);
  const dev = ev();
  dev.meta.config['maxDeviationBps'] = '200';
  assert.throws(() => buildSnapshot(dev), /lab evidence: config\.maxDeviationBps is not a number/);
  const ten = ev();
  ten.scenarios.pop();
  ten.summary = { total: 10, pass: 10, fail: 0, verdict: 'PASS' };
  assert.throws(() => buildSnapshot(ten), /lab evidence: the scenarios are not exactly L01\.\.L11/);
  const swapped = ev();
  swapped.scenarios.reverse();
  assert.throws(() => buildSnapshot(swapped), /lab evidence: the scenarios are not exactly L01\.\.L11/);
});

test('the three known guard limits point at scenarios that exist in the snapshot', () => {
  assert.deepEqual(KNOWN_LIMITS.map((k) => [k.ref, k.scenario]), [['TH-024', 'L09'], ['TH-049', 'L10'], ['ADV-P4-02b', 'L11']]);
  const s = snap();
  for (const k of KNOWN_LIMITS) assert.ok(s.scenarios.find((x) => x.id === k.scenario)?.refs.includes(k.ref), `${k.ref} in ${k.scenario}`);
});

const REAL = new URL('../public/lab-snapshot.json', import.meta.url);
test('the shipped snapshot (public/lab-snapshot.json): valid, 11 scenarios, clean commit, one-fixture statement, no private data', () => {
  const raw = readFileSync(REAL, 'utf8');
  const s = parseSnapshot(JSON.parse(raw));
  assert.equal(s.scenarios.length, 11);
  assert.match(s.meta.commit, /^[0-9a-f]{7,40}$/);
  assert.deepEqual(s.meta.validFor, { pools: 1, maxDeviationBps: 200, oracle: 'mock' });
  for (const k of KNOWN_LIMITS) assert.ok(s.scenarios.find((x) => x.id === k.scenario)?.refs.includes(k.ref));
  assert.equal(/[0-9a-fA-F]{64}/.test(raw), false, 'no 64-hex');
  for (const leak of ['/home/', 'http://', 'https://', '127.0.0.1', 'uncommitted', 'rpc"']) assert.equal(raw.includes(leak), false, `leaks ${leak}`);
  assert.equal(s.summary.total, s.scenarios.length);
});

test('every Lab scenario carries its own limits and the snapshot keeps the disclaimer (honest-text rule)', () => {
  const s = parseSnapshot(JSON.parse(readFileSync(REAL, 'utf8')));
  for (const sc of s.scenarios) assert.ok(sc.limits.length > 0, `${sc.id} has limits`);
  assert.match(s.disclaimer, /not a safety proof/);
  assert.match(s.disclaimer, /ONE local Anvil fixture/);
});
