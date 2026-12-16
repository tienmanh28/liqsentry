import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import ts from 'typescript';

/**
 * P7-F5B G2 (Owner order, 16/12/2026): a source scan for FB4-D1 "no web flow builds a HIGH plan". P7-F5c closed FB4-D1
 * by reading the code once. This test does NOT prove FB4-D1: it reads the source files under apps/web/src and looks for
 * the options and functions below. It goes red if one of them appears there; then FB4-D1 (LIM-14, THREAT-MODEL
 * section 6) must be reopened, because a HIGH plan on a real chain needs its own confirmation design. Until P7-FIX G3
 * (17/12/2026, audit AUD-04) it read only .ts/.tsx files: an option in a .mts file passed tsc, this test and the Vite
 * build (mutant G9).
 *
 * Where the SDK rates a plan HIGH (packages/sdk/src, 17/12/2026), and what has to be passed for it:
 *   - swap.ts:172 (exact input), swap.ts:222 (exact output), liquidity.ts:232 (mint), liquidity.ts:333 (decrease),
 *     liquidity.ts:364 (collect), liquidity.ts:396 (burn): a recipient other than the caller / NFT owner. The SDK accepts
 *     one only with `recipient` + `acknowledgeForeignRecipient: true` + `recipientCheck` (from `preflightRecipient`), and
 *     `acknowledgeContractRecipient` when it is a contract (recipient.ts:37-63).
 *   - swap.ts:172: minAmountOut = 0, accepted only with `allowZeroMinAmountOut: true` (swap.ts:134-135).
 *   - approvals.ts:117, :144, :150: `unlimited` approval in planPermit2Approvals.
 *   - liquidity.ts:280: increase by a caller that is not the owner, accepted only with `acknowledgeFeesToCaller: true`.
 *   - approvals.ts:230: `planNftApprove` (always HIGH); approvals.ts:281: `planNftOperator` with approved = true.
 *   - risk.ts:79, :139, :211 are RiskFlag severities read from the chain, not plan levels; the one derived from a plan
 *     (planRiskFlags) fires only on a redirected recipient, which the names above already cover.
 * The SDK side is pinned too: if the number of 'HIGH' literals per SDK file changes, re-derive FORBIDDEN before
 * touching SDK_HIGH_SITES.
 *
 * Scanned: every file under apps/web/src whose extension is in SCRIPT_EXTENSIONS (.ts, .tsx, .mts, .cts, .js, .jsx,
 * .mjs, .cjs: what Vite can bundle as script; tsc rejects some of them in this tsconfig, the scan does not rely on that),
 * parsed with the TypeScript compiler (comments, regex literals and i18n keys such as 'swap.recipient' are not
 * identifiers, so they never match). A file with any other extension that is not in OTHER_EXTENSIONS (.css today) makes
 * the test red, so a new kind of source (.json, .vue, ...) is reviewed before it is trusted. The number of files scanned
 * is the number of script files found, not a fixed count. RED on:
 *   1. any identifier, JSX attribute or string literal named exactly like a FORBIDDEN option or function;
 *   2. a 'HIGH' string literal that is not compared (===, !==, ==, !=, case) and not a type: the web creating a level.
 * NOT caught:
 *   - a key built at run time: 'recip' + 'ient', a template with a substitution, a computed key from a variable,
 *     Object.fromEntries, JSON.parse of a string;
 *   - an option or a plan that reaches the web from outside apps/web/src: packages/sdk itself or another package,
 *     node_modules, apps/web/scripts, vite.config.ts (plugins, `define`), a runtime config or a server response;
 *   - an SDK change that rates a plan HIGH in a new way without a new 'HIGH' literal (SDK_HIGH_SITES counts literals).
 * Do NOT add an EXEMPT entry to make a new flow pass: reopen FB4-D1 instead. An entry needs the exact count and a reason.
 */
const WEB = join(import.meta.dirname, '..');
const SDK_SRC = join(WEB, '..', '..', 'packages', 'sdk', 'src');

/** Extensions Vite can bundle as script code: every file with one of these under apps/web/src is scanned (AUD-04). */
export const SCRIPT_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
/** Other extensions allowed under apps/web/src, not scanned. Anything else is reported, not skipped. */
export const OTHER_EXTENSIONS: readonly string[] = ['.css'];

/** 'script' (scanned), 'other' (allowed, not scanned) or 'unknown' (makes the guard red). */
export function classify(file: string): 'script' | 'other' | 'unknown' {
  const ext = extname(file).toLowerCase();
  return SCRIPT_EXTENSIONS.includes(ext) ? 'script' : OTHER_EXTENSIONS.includes(ext) ? 'other' : 'unknown';
}

export const FORBIDDEN: readonly string[] = [
  'recipient',
  'acknowledgeForeignRecipient',
  'recipientCheck',
  'acknowledgeContractRecipient',
  'preflightRecipient',
  'allowZeroMinAmountOut',
  'unlimited',
  'acknowledgeFeesToCaller',
  'planNftApprove',
  'planNftOperator',
];

/** 'HIGH' literals per SDK file on 16/12/2026 (type positions excluded); see the list above. */
export const SDK_HIGH_SITES: Readonly<Record<string, number>> = { 'approvals.ts': 5, 'liquidity.ts': 5, 'risk.ts': 3, 'swap.ts': 2 };

/** SDK builders that can return a HIGH plan: each must still be found in apps/web/src (the scan reads the flows). */
export const SDK_BUILDERS: readonly string[] = [
  'planPermit2Approvals',
  'buildExactInputSingle',
  'buildExactOutputSingle',
  'buildMintPosition',
  'buildIncreaseLiquidity',
  'buildDecreaseLiquidity',
  'buildCollectFees',
  'buildBurnPosition',
];

export type Exempt = { readonly file: string; readonly name: string; readonly count: number; readonly reason: string };
export const EXEMPT: readonly Exempt[] = [
  {
    file: 'src/lib/planRisk.ts',
    name: 'HIGH',
    count: 1,
    reason:
      'planRiskOf fails closed: a plan whose risk level is unknown counts as HIGH, so it needs a confirmation. It raises the level of a plan the SDK built; it builds no plan and no flow reaches it with a known level.',
  },
];

export type Hit = { readonly file: string; readonly line: number; readonly name: string };
export type Scan = { hits: Hit[]; files: number; identifiers: number; calls: Map<string, number> };

const COMPARE = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

function parse(file: string, text: string): ts.SourceFile {
  const ext = extname(file).toLowerCase();
  const kind =
    ext === '.tsx' ? ts.ScriptKind.TSX : ext === '.jsx' ? ts.ScriptKind.JSX : ['.js', '.mjs', '.cjs'].includes(ext) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
}

const isStringy = (n: ts.Node): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);

/** True when a 'HIGH' literal only reads a level: compared, a switch case, or a type. */
function readsOnly(n: ts.Node): boolean {
  const p = n.parent;
  return (ts.isBinaryExpression(p) && COMPARE.has(p.operatorToken.kind)) || ts.isCaseClause(p) || ts.isLiteralTypeNode(p);
}

/** Every FORBIDDEN name and every level-creating 'HIGH' in `sources` (path relative to apps/web -> text). */
export function scanWeb(sources: ReadonlyMap<string, string>): Scan {
  const out: Scan = { hits: [], files: 0, identifiers: 0, calls: new Map() };
  const names = new Set(FORBIDDEN);
  for (const [file, text] of [...sources].sort(([a], [b]) => a.localeCompare(b))) {
    out.files += 1;
    const sf = parse(file, text);
    const at = (n: ts.Node, name: string) => out.hits.push({ file, line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, name });
    const visit = (n: ts.Node): void => {
      if (ts.isIdentifier(n)) {
        out.identifiers += 1;
        if (names.has(n.text)) at(n, n.text);
      } else if (isStringy(n)) {
        if (names.has(n.text)) at(n, n.text);
        else if (n.text === 'HIGH' && !readsOnly(n)) at(n, 'HIGH');
      }
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && SDK_BUILDERS.includes(n.expression.text)) {
        out.calls.set(n.expression.text, (out.calls.get(n.expression.text) ?? 0) + 1);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

/** Hits not covered by EXEMPT, and EXEMPT entries whose count no longer matches (stale or widened). */
export function judge(hits: readonly Hit[], exempt: readonly Exempt[] = EXEMPT): string[] {
  const errors: string[] = [];
  for (const e of exempt) {
    const n = hits.filter((h) => h.file === e.file && h.name === e.name).length;
    if (n !== e.count) errors.push(`EXEMPT ${e.file} ${e.name}: expected exactly ${e.count}, found ${n}`);
  }
  for (const h of hits) {
    if (exempt.some((e) => e.file === h.file && e.name === h.name)) continue;
    errors.push(
      h.name === 'HIGH'
        ? `${h.file}:${h.line}: the web sets a 'HIGH' level itself`
        : `${h.file}:${h.line}: ${h.name} can make the SDK build a HIGH plan (FB4-D1, LIM-14)`,
    );
  }
  return errors;
}

/** Every file under `dir`, whatever its extension (paths relative to apps/web, with forward slashes). */
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    return d.isDirectory() ? walk(p) : [relative(WEB, p).split('\\').join('/')];
  });
}

const webFiles = (): string[] => walk(join(WEB, 'src'));

function webSources(): Map<string, string> {
  return new Map(webFiles().filter((f) => classify(f) === 'script').map((f) => [f, readFileSync(join(WEB, f), 'utf8')] as const));
}

/** 'HIGH' string literals per SDK source file, outside type positions. */
export function sdkHighSites(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of readdirSync(SDK_SRC).filter((f) => classify(f) === 'script').sort()) {
    const sf = parse(f, readFileSync(join(SDK_SRC, f), 'utf8'));
    const visit = (n: ts.Node): void => {
      if (isStringy(n) && n.text === 'HIGH' && !ts.isLiteralTypeNode(n.parent)) out[f] = (out[f] ?? 0) + 1;
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

test('FB4-D1 guard: the SDK still rates plans HIGH in exactly the places FORBIDDEN was derived from', () => {
  assert.deepEqual(sdkHighSites(), SDK_HIGH_SITES, 'the SDK HIGH sites changed: re-derive FORBIDDEN from packages/sdk/src first');
});

test('FB4-D1 guard: no web flow passes an option or calls a function that makes the SDK build a HIGH plan', () => {
  const files = webFiles();
  assert.deepEqual(files.filter((f) => classify(f) === 'unknown'), [], 'a file under apps/web/src has an extension the guard does not know: add it to SCRIPT_EXTENSIONS (scanned) or, if it cannot carry code, to OTHER_EXTENSIONS');
  const scan = scanWeb(webSources());
  assert.deepEqual(judge(scan.hits), []);
  // not vacuous: every script file found is scanned (the count follows the folder, no fixed number to update), and
  // the floors below (16/12/2026: 94 files, 10 names, every one of the 8 builders called, 9 calls, 20 454 identifiers,
  // minus a margin) make a scan of the wrong folder fail
  assert.equal(scan.files, files.filter((f) => classify(f) === 'script').length, 'a script file under apps/web/src was not scanned');
  assert.ok(scan.files > 80, `only ${scan.files} files scanned under apps/web/src`);
  assert.ok(FORBIDDEN.length > 8, `only ${FORBIDDEN.length} names checked`);
  assert.deepEqual(SDK_BUILDERS.filter((b) => !scan.calls.has(b)), [], 'an SDK builder is no longer called from apps/web/src: is the scan reading the flows?');
  const calls = [...scan.calls.values()].reduce((a, b) => a + b, 0);
  assert.ok(calls > 7, `only ${calls} SDK builder calls found`);
  assert.ok(scan.identifiers > 15000, `only ${scan.identifiers} identifiers visited`);
});

test('FB4-D1 guard: every EXEMPT entry names a scanned file, has a reason and an exact count', () => {
  const files = new Set(webSources().keys());
  for (const e of EXEMPT) {
    assert.ok(files.has(e.file), `EXEMPT lists ${e.file}, which is not scanned`);
    assert.ok(e.reason.length > 40, `EXEMPT ${e.file} has no reason`);
    assert.ok(e.count > 0, `EXEMPT ${e.file} needs a count`);
  }
});

test('FB4-D1 guard: every planted option, call and HIGH level is caught; comparisons, comments, regexes and i18n keys are not', () => {
  const planted: [string, string][] = [
    ['buildExactInputSingle({ ...common, recipient: other });', 'recipient'],
    ['const recipient = x; buildMintPosition({ ...p, recipient });', 'recipient'],
    ['f({ acknowledgeForeignRecipient: true });', 'acknowledgeForeignRecipient'],
    ['f({ recipientCheck: await preflightRecipient(c, a) });', 'recipientCheck'],
    ['f({ acknowledgeContractRecipient: true });', 'acknowledgeContractRecipient'],
    ['f({ amountIn, minAmountOut: 0n, allowZeroMinAmountOut: true });', 'allowZeroMinAmountOut'],
    ["planPermit2Approvals({ deployment, state, required, now, unlimited: { reason: 'demo only' } });", 'unlimited'],
    ['buildIncreaseLiquidity({ ...p, acknowledgeFeesToCaller: true });', 'acknowledgeFeesToCaller'],
    ['steps.push(planNftApprove(d, o, 1n, s));', 'planNftApprove'],
    ['import { planNftOperator } from "sdk";', 'planNftOperator'],
    ["f({ ['unlimited']: x });", 'unlimited'],
    ["const level = 'HIGH';", 'HIGH'],
    ["return { ...plan, risk: 'HIGH' };", 'HIGH'],
  ];
  for (const [line, name] of planted) {
    const errors = judge(scanWeb(new Map([['src/app/bad.ts', `const a = 1;\n${line}\n`]])).hits);
    assert.ok(
      errors.some((e) => e.startsWith('src/app/bad.ts:2: ') && e.includes(name)),
      `not caught: ${line} -> ${JSON.stringify(errors)}`,
    );
  }
  assert.deepEqual(judge(scanWeb(new Map([['src/app/Bad.tsx', 'export const B = () => <X recipient={a} />;\n']])).hits, []), ['src/app/Bad.tsx:1: recipient can make the SDK build a HIGH plan (FB4-D1, LIM-14)']);
  const clean = [
    "// recipient, unlimited, planNftApprove: words in a comment",
    "const re = /^unlimited Permit2 allowance: (.*)$/s;",
    "const label = t('swap.recipient');",
    "if (risk.level === 'HIGH' || f.severity !== 'HIGH') x();",
    "switch (l) { case 'HIGH': break; }",
    "type L = 'LOW' | 'HIGH';",
  ].join('\n');
  assert.deepEqual(judge(scanWeb(new Map([['src/app/ok.ts', clean]])).hits, []), []);
  // an exemption covers exactly its count: a second HIGH in planRisk.ts is red, and so is a stale entry
  const two = "const a = x ? y : 'HIGH';\nconst b = 'HIGH';\n";
  assert.ok(judge(scanWeb(new Map([['src/lib/planRisk.ts', two]])).hits).some((e) => e.includes('expected exactly 1, found 2')));
  assert.ok(judge(scanWeb(new Map([['src/lib/planRisk.ts', 'const a = 1;\n']])).hits).some((e) => e.includes('expected exactly 1, found 0')));
});

test('FB4-D1 guard (AUD-04): every extension Vite bundles as script is scanned and parsed; other extensions are reported', () => {
  for (const ext of ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.d.ts', '.MTS']) assert.equal(classify(`src/app/x${ext}`), 'script', ext);
  assert.equal(classify('src/styles/app.css'), 'other');
  for (const f of ['src/app/x.json', 'src/app/X.vue', 'src/app/x.svelte', 'src/app/x', 'src/app/x.ts.txt']) assert.equal(classify(f), 'unknown', f);
  // mutant G9 of the audit, and its siblings: the same option in each script extension is caught on its line
  for (const ext of SCRIPT_EXTENSIONS) {
    const file = `src/app/zz-audit${ext}`;
    const errors = judge(scanWeb(new Map([[file, "const a = 1;\nexport const auditOpts = { unlimited: { reason: 'mutant G9' } };\n"]])).hits, []);
    assert.deepEqual(errors, [`${file}:2: unlimited can make the SDK build a HIGH plan (FB4-D1, LIM-14)`], ext);
  }
  assert.deepEqual(judge(scanWeb(new Map([['src/app/Bad.jsx', 'export const B = () => <X recipient={a} />;\n']])).hits, []), ['src/app/Bad.jsx:1: recipient can make the SDK build a HIGH plan (FB4-D1, LIM-14)']);
});
