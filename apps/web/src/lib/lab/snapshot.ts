/**
 * The Security Lab evidence SNAPSHOT shipped with the web (public/lab-snapshot.json). It is made from one `p6_lab_run.sh` evidence file by
 * scripts/lab-snapshot.ts and checked here, fail-closed, before /lab shows anything. It holds no tx hash, no RPC URL, no command line and
 * no private path. A snapshot that lost its one-fixture disclaimer, a scenario's limits, or whose verdicts do not follow from its checks is
 * rejected: the page never shows a PASS the numbers do not support.
 */
import { SchemaError } from '../indexer/schema.ts';

export const SNAPSHOT_SCHEMA = 'liqsentry.lab.snapshot/1';
export const SCENARIO_IDS = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11'] as const;
/** the three guard limits the Owner asked to state plainly, and the Lab scenario that shows each one */
export const KNOWN_LIMITS = [
  { ref: 'TH-024', scenario: 'L09' },
  { ref: 'TH-049', scenario: 'L10' },
  { ref: 'ADV-P4-02b', scenario: 'L11' },
] as const;

export type Scalar = string | number | boolean | null;
/** a check value: one scalar, or a flat list of scalars (an error's arguments, a pair of balances) */
export type Value = Scalar | Scalar[];
export type Check = { name: string; expected: Value; actual: Value; ok: boolean };
export type Receipt = { label: string; status: string; block: number };
export type Scenario = {
  id: string; title: string; refs: string[]; description: string; checks: Check[]; receipts: Receipt[];
  measurements: Record<string, Scalar>; limits: string[]; verdict: 'PASS' | 'FAIL';
};
export type Snapshot = {
  schema: typeof SNAPSHOT_SCHEMA;
  meta: {
    commit: string; runAt: string; chainId: 31337;
    validFor: { pools: 1; maxDeviationBps: number; oracle: 'mock' };
    config: { maxAgeSeconds: number; tickSpacing: number; hookFeeTiersPips: number[] };
    tools: { anvil: string; forge: string; node: string };
  };
  summary: { total: number; pass: number; fail: number; verdict: 'PASS' | 'FAIL' };
  scenarios: Scenario[];
  disclaimer: string;
};

const MAX_TEXT = 2000;
const HEX64 = /[0-9a-fA-F]{64}/;
const fail = (p: string, why: string): never => {
  throw new SchemaError(p, why);
};
const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function rec(x: unknown, keys: readonly string[], p: string): Record<string, unknown> {
  if (!isRec(x)) return fail(p, 'expected an object');
  for (const k of Object.keys(x)) if (!keys.includes(k)) fail(`${p}.${k}`, 'unknown field');
  for (const k of keys) if (!(k in x)) fail(`${p}.${k}`, 'missing field');
  return x;
}
function str(x: unknown, p: string, max = MAX_TEXT): string {
  if (typeof x !== 'string' || x.length > max) return fail(p, 'expected text');
  if (HEX64.test(x)) return fail(p, 'a 64-hex string (tx hash or id) must not be in the snapshot');
  return x;
}
const nonEmpty = (x: unknown, p: string, max?: number): string => (str(x, p, max).length > 0 ? (x as string) : fail(p, 'expected non-empty text'));
function uint(x: unknown, p: string): number {
  return typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : fail(p, 'expected a non-negative integer');
}
function scalar(x: unknown, p: string): Scalar {
  if (x === null || typeof x === 'boolean') return x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : fail(p, 'expected a finite number');
  return str(x, p);
}
function list<T>(x: unknown, p: string, each: (e: unknown, q: string) => T, max = 100): T[] {
  if (!Array.isArray(x) || x.length > max) return fail(p, `expected a list of at most ${max}`);
  return x.map((e, i) => each(e, `${p}[${i}]`));
}
function value(x: unknown, p: string): Value {
  return Array.isArray(x) ? list(x, p, scalar, 20) : scalar(x, p);
}
/** deep equality of two checked values (scalars and flat lists only), the same rule as services/indexer/lab/run.ts */
const same = (a: Value, b: Value): boolean => JSON.stringify(a) === JSON.stringify(b);

function check(x: unknown, p: string): Check {
  const o = rec(x, ['name', 'expected', 'actual', 'ok'], p);
  const expected = value(o['expected'], `${p}.expected`);
  const actual = value(o['actual'], `${p}.actual`);
  if (typeof o['ok'] !== 'boolean') fail(`${p}.ok`, 'expected true/false');
  if (o['ok'] !== same(expected, actual)) fail(`${p}.ok`, 'the ok flag must equal (expected equals actual)');
  return { name: nonEmpty(o['name'], `${p}.name`, 300), expected, actual, ok: o['ok'] as boolean };
}

function receipt(x: unknown, p: string): Receipt {
  const o = rec(x, ['label', 'status', 'block'], p);
  return { label: str(o['label'], `${p}.label`, 200), status: str(o['status'], `${p}.status`, 40), block: uint(o['block'], `${p}.block`) };
}

function measurements(x: unknown, p: string): Record<string, Scalar> {
  if (!isRec(x)) return fail(p, 'expected an object');
  const keys = Object.keys(x);
  if (keys.length > 50) fail(p, 'too many measurements');
  const out: Record<string, Scalar> = {};
  for (const k of keys) {
    str(k, `${p}.${k}`, 200);
    out[k] = scalar(x[k], `${p}.${k}`);
  }
  return out;
}

function scenario(x: unknown, i: number): Scenario {
  const p = `scenarios[${i}]`;
  const o = rec(x, ['id', 'title', 'refs', 'description', 'checks', 'receipts', 'measurements', 'limits', 'verdict'], p);
  const id = SCENARIO_IDS[i];
  if (o['id'] !== id) fail(`${p}.id`, `expected ${String(id)}`);
  const checks = list(o['checks'], `${p}.checks`, check);
  if (checks.length === 0) fail(`${p}.checks`, 'a scenario with no check proves nothing');
  const verdict = o['verdict'];
  if (verdict !== 'PASS' && verdict !== 'FAIL') fail(`${p}.verdict`, 'expected PASS or FAIL');
  if ((verdict === 'PASS') !== checks.every((c) => c.ok)) fail(`${p}.verdict`, 'the verdict must follow from the checks');
  const limits = list(o['limits'], `${p}.limits`, (e, q) => nonEmpty(e, q));
  if (limits.length === 0) fail(`${p}.limits`, 'every scenario must state the limits of its measurement');
  return {
    id: String(id), title: nonEmpty(o['title'], `${p}.title`, 300), refs: list(o['refs'], `${p}.refs`, (e, q) => nonEmpty(e, q, 80)),
    description: str(o['description'], `${p}.description`), checks, receipts: list(o['receipts'], `${p}.receipts`, receipt),
    measurements: measurements(o['measurements'], `${p}.measurements`), limits, verdict: verdict as 'PASS' | 'FAIL',
  };
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
function meta(x: unknown): Snapshot['meta'] {
  const o = rec(x, ['commit', 'runAt', 'chainId', 'validFor', 'config', 'tools'], 'meta');
  if (typeof o['commit'] !== 'string' || !/^[0-9a-f]{7,40}$/.test(o['commit'])) fail('meta.commit', 'expected a clean commit id (7-40 lowercase hex)');
  if (typeof o['runAt'] !== 'string' || !ISO.test(o['runAt']) || Number.isNaN(Date.parse(o['runAt']))) fail('meta.runAt', 'expected an ISO UTC time');
  if (o['chainId'] !== 31337) fail('meta.chainId', 'the Lab runs on Anvil chain 31337 only');
  const v = rec(o['validFor'], ['pools', 'maxDeviationBps', 'oracle'], 'meta.validFor');
  if (v['pools'] !== 1 || v['oracle'] !== 'mock') fail('meta.validFor', 'the snapshot is only valid for one pool and a mock oracle');
  const c = rec(o['config'], ['maxAgeSeconds', 'tickSpacing', 'hookFeeTiersPips'], 'meta.config');
  const t = rec(o['tools'], ['anvil', 'forge', 'node'], 'meta.tools');
  return {
    commit: o['commit'] as string, runAt: o['runAt'] as string, chainId: 31337,
    validFor: { pools: 1, maxDeviationBps: uint(v['maxDeviationBps'], 'meta.validFor.maxDeviationBps'), oracle: 'mock' },
    config: { maxAgeSeconds: uint(c['maxAgeSeconds'], 'meta.config.maxAgeSeconds'), tickSpacing: uint(c['tickSpacing'], 'meta.config.tickSpacing'), hookFeeTiersPips: list(c['hookFeeTiersPips'], 'meta.config.hookFeeTiersPips', uint, 10) },
    tools: { anvil: str(t['anvil'], 'meta.tools.anvil', 100), forge: str(t['forge'], 'meta.tools.forge', 100), node: str(t['node'], 'meta.tools.node', 100) },
  };
}

export function parseSnapshot(x: unknown): Snapshot {
  const o = rec(x, ['schema', 'meta', 'summary', 'scenarios', 'disclaimer'], '$');
  if (o['schema'] !== SNAPSHOT_SCHEMA) fail('schema', `expected ${SNAPSHOT_SCHEMA}`);
  const scenarios = list(o['scenarios'], 'scenarios', (e, q) => scenario(e, Number(/\[(\d+)\]/.exec(q)?.[1])), SCENARIO_IDS.length);
  if (scenarios.length !== SCENARIO_IDS.length) fail('scenarios', 'expected exactly L01..L11');
  const s = rec(o['summary'], ['total', 'pass', 'fail', 'verdict'], 'summary');
  const pass = scenarios.filter((q) => q.verdict === 'PASS').length;
  const bad = scenarios.length - pass;
  if (s['total'] !== scenarios.length || s['pass'] !== pass || s['fail'] !== bad || s['verdict'] !== (bad === 0 ? 'PASS' : 'FAIL')) fail('summary', 'the summary does not match the scenarios');
  const disclaimer = str(o['disclaimer'], 'disclaimer');
  if (!disclaimer.includes('ONE local Anvil fixture') || !disclaimer.includes('not a safety proof')) fail('disclaimer', 'the one-fixture / not-a-safety-proof statement is required');
  return { schema: SNAPSHOT_SCHEMA, meta: meta(o['meta']), summary: { total: scenarios.length, pass, fail: bad, verdict: bad === 0 ? 'PASS' : 'FAIL' }, scenarios, disclaimer };
}
