import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { explainPlanWarning, PLAN_WARNING_KEYS } from '../src/lib/planRisk.ts';
import { STRINGS } from '../src/i18n/strings.ts';
import { planNftApprove, planNftOperator, type Deployment } from '../../../packages/sdk/src/index.ts';

/**
 * FB-4 / R2-03: every warning the SDK can attach to a plan (TransactionPlan.warnings) has a VI and an EN explanation.
 * The SDK has no warning codes: a warning is a text template. This test reads the SDK source, collects every template
 * that reaches `warnings` (a `warnings.push(...)` argument, a `warnings: ...` property, or the return of a helper spread
 * into `warnings.push`), and requires each one to be listed below with a sample that the web explains in both
 * languages. A new SDK warning without a translation fails here instead of showing English text in VI mode.
 */
const SDK_SRC = join(import.meta.dirname, '..', '..', '..', 'packages', 'sdk', 'src');
const HOLE = '{}';
const A1 = '0x0000000000000000000000000000000000000b0b';
const A2 = '0x00000000000000000000000000000000000a11ce';

/** template (each `${...}` of the SDK written as {}) -> a sample text the SDK emits, with its hole values */
const SDK_WARNINGS: Readonly<Record<string, string>> = {
  'minAmountOut is 0: no price protection': 'minAmountOut is 0: no price protection',
  'minimums are 0: no slippage protection': 'minimums are 0: no slippage protection',
  'accrued fees of this position are paid to you (the caller), not to the owner': 'accrued fees of this position are paid to you (the caller), not to the owner',
  'LP NFT #{} is destroyed; this cannot be undone': 'LP NFT #7 is destroyed; this cannot be undone',
  'recipient is a contract: manageability/recoverability cannot be proven by preflight': 'recipient is a contract: manageability/recoverability cannot be proven by preflight',
  'value goes to {}, not to {}': `value goes to ${A1}, not to ${A2}`,
  'unlimited ERC-20 approval: {}': 'unlimited ERC-20 approval: reason text',
  'unlimited Permit2 allowance: {}': 'unlimited Permit2 allowance: reason text',
  'acting as {} of #{} owned by {}': `acting as operator of #7 owned by ${A1}`,
  'position has subscriber {}: a reverting subscriber blocks this action until the owner unsubscribes': `position has subscriber ${A1}: a reverting subscriber blocks this action until the owner unsubscribes`,
  'slippage 0: any price movement before mining makes the swap revert': 'slippage 0: any price movement before mining makes the swap revert',
  'quoted amount is 0': 'quoted amount is 0',
  // planNftApprove (approvals.ts) and planNftOperator / setApprovalForAll (approvals.ts): R2-03
  '{} can decrease/collect/burn NFT #{} and send the tokens to any address': `${A1} can decrease/collect/burn NFT #7 and send the tokens to any address`,
  'the grant is cleared automatically when the NFT is transferred; revoke with approve(0) after use': 'the grant is cleared automatically when the NFT is transferred; revoke with approve(0) after use',
  '{} will control every current AND future LP NFT you own, including NFTs that come back to you later': `${A1} will control every current AND future LP NFT you own, including NFTs that come back to you later`,
  'the grant survives transfers; revoke explicitly when done': 'the grant survives transfers; revoke explicitly when done',
  'reason given: {}': 'reason given: reason text',
};

// ---- a small scanner for the SDK source: strings, template literals, comments and bracket depth ----

/** index just past the string / template literal starting at `i` */
function skipLiteral(s: string, i: number): number {
  const q = s[i];
  let j = i + 1;
  while (j < s.length) {
    const c = s[j];
    if (c === '\\') j += 2;
    else if (c === q) return j + 1;
    else if (q === '`' && c === '$' && s[j + 1] === '{') j = skipBalanced(s, j + 1);
    else j++;
  }
  throw new Error(`unterminated literal at ${i}`);
}

/** index just past a comment starting at `i`, or `i` when there is none */
function skipComment(s: string, i: number): number {
  if (s[i] === '/' && s[i + 1] === '/') return s.indexOf('\n', i) === -1 ? s.length : s.indexOf('\n', i);
  if (s[i] === '/' && s[i + 1] === '*') return s.indexOf('*/', i + 2) + 2;
  return i;
}

/** index just past the bracket group that opens at `i` */
function skipBalanced(s: string, i: number): number {
  let depth = 0;
  let j = i;
  while (j < s.length) {
    const k = skipComment(s, j);
    if (k !== j) { j = k; continue; }
    const c = s[j] as string;
    if (c === "'" || c === '"' || c === '`') { j = skipLiteral(s, j); continue; }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c) && --depth === 0) return j + 1;
    j++;
  }
  throw new Error(`unbalanced group at ${i}`);
}

/** end of the expression starting at `i`: the first `,` `;` at depth 0, or a closing bracket of an outer group */
function exprEnd(s: string, i: number): number {
  let j = i;
  while (j < s.length) {
    const k = skipComment(s, j);
    if (k !== j) { j = k; continue; }
    const c = s[j] as string;
    if (c === "'" || c === '"' || c === '`') { j = skipLiteral(s, j); continue; }
    if ('([{'.includes(c)) { j = skipBalanced(s, j); continue; }
    if (',;)]}'.includes(c)) return j;
    j++;
  }
  return j;
}

/** every string / template literal in s[a, b), as a template ({} for each `${...}`) */
function templatesIn(s: string, a: number, b: number): string[] {
  const out: string[] = [];
  let j = a;
  while (j < b) {
    const k = skipComment(s, j);
    if (k !== j) { j = k; continue; }
    const c = s[j] as string;
    if (c === "'" || c === '"' || c === '`') {
      const end = skipLiteral(s, j);
      let body = '';
      for (let x = j + 1; x < end - 1; ) {
        if (c === '`' && s[x] === '$' && s[x + 1] === '{') { body += HOLE; x = skipBalanced(s, x + 1); }
        else if (s[x] === '\\') { body += s[x + 1]; x += 2; }
        else body += s[x++];
      }
      out.push(body);
      j = end;
      continue;
    }
    j++;
  }
  return out;
}

/** the warning templates of one SDK source file */
function sdkWarningTemplates(src: string): string[] {
  const found: string[] = [];
  for (const m of src.matchAll(/\bwarnings\.push\(/g)) {
    const open = (m.index as number) + m[0].length - 1;
    const close = skipBalanced(src, open);
    found.push(...templatesIn(src, open, close));
    // a helper spread into warnings.push(...helper(...)) contributes what it returns
    for (const h of src.slice(open, close).matchAll(/\.\.\.(\w+)\(/g)) {
      const def = new RegExp(`function ${h[1]}\\(`).exec(src);
      if (def === null) continue;
      const bodyOpen = src.indexOf('{', skipBalanced(src, def.index + def[0].length - 1));
      const bodyClose = skipBalanced(src, bodyOpen);
      for (const r of src.slice(bodyOpen, bodyClose).matchAll(/\breturn\b/g)) {
        const a = bodyOpen + (r.index as number) + r[0].length;
        found.push(...templatesIn(src, a, exprEnd(src, a)));
      }
    }
  }
  for (const m of src.matchAll(/\bwarnings\s*:/g)) {
    const a = (m.index as number) + m[0].length;
    found.push(...templatesIn(src, a, exprEnd(src, a)));
  }
  return found;
}

const sdkTemplates = (): Map<string, string[]> => {
  const all = new Map<string, string[]>();
  for (const f of readdirSync(SDK_SRC).filter((n) => n.endsWith('.ts')).sort()) {
    for (const t of sdkWarningTemplates(readFileSync(join(SDK_SRC, f), 'utf8'))) all.set(t, [...(all.get(t) ?? []), f]);
  }
  return all;
};

const sampleMatches = (template: string, sample: string): string[] | undefined => {
  const parts = template.split(HOLE).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const m = new RegExp(`^${parts.join('([\\s\\S]+?)')}$`).exec(sample);
  return m === null ? undefined : m.slice(1);
};

/** the explanation in one language, checked: translated, no placeholder left, hole values kept */
function assertExplained(sample: string, holes: readonly string[], what: string): void {
  const vi = explainPlanWarning('vi', sample);
  const en = explainPlanWarning('en', sample);
  assert.notEqual(vi, sample, `${what}: VI explanation missing (shown as raw SDK text)`);
  assert.notEqual(en, sample, `${what}: EN explanation missing (shown as raw SDK text)`);
  assert.notEqual(vi, en, `${what}: VI differs from EN`);
  assert.ok(vi.trim().length > 0 && en.trim().length > 0, `${what}: not empty`);
  assert.doesNotMatch(vi + en, /\{\w+\}/, `${what}: no unfilled placeholder`);
  for (const h of holes) {
    assert.ok(vi.includes(h) && en.includes(h), `${what}: the value "${h}" is shown in VI and EN`);
  }
}

test('R2-03 the scanner finds the SDK warning templates (sanity: known ones from several files)', () => {
  const found = sdkTemplates();
  for (const t of ['minAmountOut is 0: no price protection', 'minimums are 0: no slippage protection', 'value goes to {}, not to {}', 'quoted amount is 0', 'unlimited Permit2 allowance: {}', 'reason given: {}']) {
    assert.ok(found.has(t), `found "${t}"`);
  }
  assert.ok(found.size >= 17, `at least 17 templates, found ${found.size}`);
});

test('R2-03 every warning template in the SDK source is listed here, and every listed one still exists in the SDK', () => {
  const found = sdkTemplates();
  const missing = [...found.keys()].filter((t) => !Object.hasOwn(SDK_WARNINGS, t));
  assert.deepEqual(missing, [], `SDK warnings without a VI/EN entry in this test: ${JSON.stringify(missing.map((t) => [t, found.get(t)]))}`);
  const stale = Object.keys(SDK_WARNINGS).filter((t) => !found.has(t));
  assert.deepEqual(stale, [], 'listed templates the SDK no longer emits');
});

test('R2-03 every SDK warning has a VI and an EN explanation that keeps its values', () => {
  for (const [template, sample] of Object.entries(SDK_WARNINGS)) {
    const holes = sampleMatches(template, sample);
    assert.ok(holes !== undefined, `the sample of "${template}" has its form`);
    assertExplained(sample, holes, template);
  }
});

test('R2-03 the warnings of the real planNftApprove and planNftOperator (setApprovalForAll) plans are explained in VI and EN', () => {
  const d: Deployment = {
    chainId: 31337,
    poolManager: '0x00000000000000000000000000000000000000a1',
    positionManager: '0x00000000000000000000000000000000000000a2',
    permit2: '0x00000000000000000000000000000000000000a3',
    universalRouter: '0x00000000000000000000000000000000000000a4',
    stateView: '0x00000000000000000000000000000000000000a5',
  };
  const approve = planNftApprove(d, A2, 7n, A1);
  const operator = planNftOperator(d, A2, A1, true, { reason: 'vault migration' });
  assert.equal(approve.warnings.length, 2);
  assert.equal(operator.warnings.length, 3);
  for (const w of [...approve.warnings, ...operator.warnings]) {
    const holes = [...w.matchAll(/0x[0-9a-fA-F]{40}|#\d+|vault migration/g)].map((m) => m[0]);
    assertExplained(w, holes, w);
  }
});

test('R2-03 every plan.warn.* string has VI and EN, and the table of known warnings uses only defined keys', () => {
  const keys = Object.keys(STRINGS).filter((k) => k.startsWith('plan.warn.'));
  for (const k of keys) {
    const e = STRINGS[k as keyof typeof STRINGS] as { vi?: unknown; en?: unknown };
    assert.ok(typeof e.vi === 'string' && e.vi.trim().length > 0, `${k}: VI`);
    assert.ok(typeof e.en === 'string' && e.en.trim().length > 0, `${k}: EN`);
  }
  for (const k of PLAN_WARNING_KEYS) assert.ok(keys.includes(k), `${k} is defined`);
  assert.equal(new Set(PLAN_WARNING_KEYS).size, PLAN_WARNING_KEYS.length, 'one key per known warning');
});
