/**
 * P6 G6 Security Lab: evidence schema. One JSON file per run. It is a record of TEST verdicts on one local fixture,
 * never a safety claim. Rules enforced here (and by test/unit/lab-evidence.test.ts):
 *  - no 64-hex string anywhere (tx hashes are shortened first/last 8, so repo scans for secrets/hashes stay clean);
 *  - every check carries expected, actual and an `ok` flag that agrees with them;
 *  - a scenario is PASS only if it has at least one check, all checks ok and no error.
 */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Verdict = 'PASS' | 'FAIL';
export type Check = { name: string; expected: Json; actual: Json; ok: boolean };
export type LabReceipt = { label: string; status: 'success' | 'reverted'; block: number; hash: string };
export type ScenarioResult = {
  id: string;
  title: string;
  refs: string[];
  description: string;
  checks: Check[];
  receipts: LabReceipt[];
  measurements: Record<string, Json>;
  limits: string[];
  verdict: Verdict;
  error?: string;
};
export type Evidence = {
  schema: string;
  meta: { commit: string; command: string; chainId: number; rpc: string; startedAt: string; finishedAt: string; config: Record<string, Json>; tools: Record<string, string> };
  summary: { total: number; pass: number; fail: number; verdict: Verdict };
  scenarios: ScenarioResult[];
  disclaimer: string;
};

export const SCHEMA = 'liqsentry.lab.evidence/1';
export const LAB_CHAIN_ID = 31337;
const ID_RE = /^L\d{2}[a-z]?$/;
const LONG_HEX = /(?:0x)?[0-9a-fA-F]{64,}/g;
const HAS_64HEX = /[0-9a-fA-F]{64}/;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function walkStrings(x: unknown, path: string, visit: (s: string, path: string) => void): void {
  if (typeof x === 'string') visit(x, path);
  else if (Array.isArray(x)) x.forEach((v, i) => walkStrings(v, `${path}[${i}]`, visit));
  else if (isObj(x)) for (const [k, v] of Object.entries(x)) { visit(k, `${path}.<key>`); walkStrings(v, `${path}.${k}`, visit); }
}

export function summarize(s: ScenarioResult[]): Evidence['summary'] {
  const pass = s.filter((x) => x.verdict === 'PASS').length;
  const fail = s.length - pass;
  return { total: s.length, pass, fail, verdict: s.length > 0 && fail === 0 ? 'PASS' : 'FAIL' };
}

function validateScenario(s: unknown, i: number, seen: Set<string>, out: string[]): void {
  const at = `scenarios[${i}]`;
  if (!isObj(s)) return void out.push(`${at}: not an object`);
  const id = s['id'];
  if (typeof id !== 'string' || !ID_RE.test(id)) out.push(`${at}: id invalid (${String(id)})`);
  else if (seen.has(id)) out.push(`${at}: duplicate id ${id}`);
  else seen.add(id);
  for (const k of ['title', 'description'] as const) if (typeof s[k] !== 'string' || s[k] === '') out.push(`${at}: ${k} missing`);
  for (const k of ['refs', 'limits'] as const) if (!Array.isArray(s[k])) out.push(`${at}: ${k} must be a list`);
  if (!isObj(s['measurements'])) out.push(`${at}: measurements must be an object`);
  if (!Array.isArray(s['receipts'])) out.push(`${at}: receipts must be a list`);
  const checks = s['checks'];
  let allOk = false;
  if (!Array.isArray(checks) || checks.length === 0) out.push(`${at}: checks must be a non-empty list`);
  else {
    allOk = true;
    checks.forEach((c, j) => {
      if (!isObj(c) || typeof c['name'] !== 'string' || typeof c['ok'] !== 'boolean' || !('expected' in c) || !('actual' in c)) {
        allOk = false;
        return void out.push(`${at}.checks[${j}]: needs name, expected, actual, ok`);
      }
      if (c['ok'] !== same(c['expected'], c['actual'])) out.push(`${at}.checks[${j}] (${c['name']}): ok flag disagrees with expected/actual`);
      if (!c['ok']) allOk = false;
    });
  }
  const shouldPass = allOk && s['error'] === undefined;
  if (s['verdict'] !== (shouldPass ? 'PASS' : 'FAIL')) out.push(`${at}: verdict ${String(s['verdict'])} does not follow from checks/error (expected ${shouldPass ? 'PASS' : 'FAIL'})`);
}

/** Returns the list of problems; empty means the file obeys the schema. */
export function validateEvidence(x: unknown): string[] {
  const out: string[] = [];
  if (!isObj(x)) return ['evidence: not an object'];
  if (x['schema'] !== SCHEMA) out.push(`schema must be ${SCHEMA}`);
  const meta = x['meta'];
  if (!isObj(meta)) out.push('meta missing');
  else {
    if (meta['chainId'] !== LAB_CHAIN_ID) out.push(`meta.chainId must be ${LAB_CHAIN_ID} (Anvil only)`);
    for (const k of ['commit', 'command', 'startedAt', 'finishedAt'] as const) if (typeof meta[k] !== 'string') out.push(`meta.${k} missing`);
    if (!isObj(meta['config'])) out.push('meta.config missing');
  }
  if (typeof x['disclaimer'] !== 'string' || x['disclaimer'].trim() === '') out.push('disclaimer missing: a TEST verdict must say it is not a safety proof');
  const sc = x['scenarios'];
  if (!Array.isArray(sc) || sc.length === 0) out.push('scenarios must be a non-empty list');
  else {
    const seen = new Set<string>();
    sc.forEach((s, i) => validateScenario(s, i, seen, out));
    const want = summarize(sc.filter(isObj) as unknown as ScenarioResult[]);
    if (!same(x['summary'], want)) out.push(`summary ${JSON.stringify(x['summary'])} does not match scenarios ${JSON.stringify(want)}`);
  }
  walkStrings(x, 'evidence', (s, path) => {
    if (HAS_64HEX.test(s)) out.push(`${path}: contains a 64-hex string (shorten hashes with redactHashes)`);
  });
  return out;
}

/** Shortens every run of >= 64 hex digits to first8…last8 (keeps a 0x prefix). Addresses (40 hex) are untouched. */
export function redactHashes<T>(v: T): T {
  const cut = (s: string): string => s.replace(LONG_HEX, (m) => {
    const p = m.startsWith('0x') ? '0x' : '';
    const h = m.slice(p.length);
    return `${p}${h.slice(0, 8)}…${h.slice(-8)}`;
  });
  const go = (x: unknown): unknown => {
    if (typeof x === 'string') return cut(x);
    if (Array.isArray(x)) return x.map(go);
    if (isObj(x)) return Object.fromEntries(Object.entries(x).map(([k, val]) => [cut(k), go(val)]));
    return x;
  };
  return go(v) as T;
}

/** Blanks exactly the run-specific fields so two runs of the same code compare equal. Idempotent. */
export function stripVolatile<T>(v: T): T {
  const e = JSON.parse(JSON.stringify(v)) as Evidence;
  e.meta.startedAt = '';
  e.meta.finishedAt = '';
  e.meta.rpc = '';
  e.meta.tools = {};
  for (const s of e.scenarios) for (const r of s.receipts) r.hash = '';
  return e as unknown as T;
}
