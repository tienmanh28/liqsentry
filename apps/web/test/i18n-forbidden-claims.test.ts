import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { STRINGS, translate, type StringKey } from '../src/i18n/strings.ts';
import { GLOSSARY } from '../src/i18n/glossary.ts';

/**
 * P7-6c-2c G3: a fence against safety claims in the UI copy (Master Spec §3.H, Owner decision). No user-facing string, Vietnamese or English, may contain
 * one of these words. Two scans, so nothing slips through:
 *   1. by key: every value of STRINGS (all strings-*.ts are spread into it) and GLOSSARY, in vi and en; a failure names the key and the language;
 *   2. by source: every string literal (parsed with the TypeScript compiler, comments ignored) of every file of src/i18n and of every other src file
 *      that holds a bilingual `vi:` / `en:` table (today src/lib/errors.ts); a failure names file:line.
 * Do NOT widen the list or loosen the match to make a string pass; reword the string. A string that must quote a word to deny it goes in NEGATIONS.
 */
const FORBIDDEN_WORDS = ['safety-first', 'secure', 'MEV-proof', 'audited', 'bảo đảm an toàn', 'an toàn tuyệt đối'] as const;

/**
 * The only exemptions: an exact phrase that DENIES the claim, in one named key and language. The phrase is removed from that one value before the check;
 * every other word of the value is still checked, and the same phrase anywhere else still fails.
 *   disclaimer / disclaimer.sepolia (en): "not audited" is the warning that the code has NO audit (vi: "chưa được audit"); rewording it would weaken nothing
 *   but would drift from the vi text and from the README/RUNBOOK wording, so it stays.
 */
const NEGATIONS: ReadonlyArray<{ readonly key: StringKey; readonly lang: 'vi' | 'en'; readonly phrase: string }> = [
  { key: 'disclaimer', lang: 'en', phrase: 'not audited' },
  { key: 'disclaimer.sepolia', lang: 'en', phrase: 'not audited' },
];

const SRC = join(import.meta.dirname, '..', 'src');

const hits = (text: string): string[] => FORBIDDEN_WORDS.filter((w) => text.toLowerCase().includes(w.toLowerCase()));

/** the value with its exempt negation removed, if (key, lang) has one */
function exempted(key: string, lang: string, value: string): string {
  let v = value;
  for (const n of NEGATIONS) if (n.key === key && n.lang === lang) v = v.split(n.phrase).join(' ');
  return v;
}

/** literal text -> the (key, lang) values it may stand for, for the source scan's exemptions */
const EXEMPT_LITERALS = new Map(NEGATIONS.map((n) => [translate(n.lang, n.key), n] as const));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

/** the files to scan by source: all of src/i18n + every src file with a bilingual table */
function stringFiles(): string[] {
  const all = walk(SRC);
  const i18n = all.filter((f) => relative(SRC, f).startsWith(`i18n`));
  const tables = all.filter((f) => {
    const t = readFileSync(f, 'utf8');
    return /\bvi:\s*['"`]/.test(t) && /\ben:\s*['"`]/.test(t);
  });
  return [...new Set([...i18n, ...tables])].sort();
}

/** every string literal of a file (plain, template parts), with its line */
function literals(file: string): { line: number; text: string }[] {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) {
      out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, text: n.text });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** violations by key: "<key> [<lang>]: "<value>" contains "<word>"" */
function keyViolations(strings: Record<string, { vi: string; en: string }> = STRINGS, glossary: Record<string, { name: string; vi: string; en: string }> = GLOSSARY): string[] {
  const out: string[] = [];
  for (const [key, v] of Object.entries(strings)) {
    for (const lang of ['vi', 'en'] as const) for (const w of hits(exempted(key, lang, v[lang]))) out.push(`STRINGS ${key} [${lang}]: "${v[lang]}" contains "${w}"`);
  }
  for (const [key, g] of Object.entries(glossary)) {
    for (const field of ['name', 'vi', 'en'] as const) for (const w of hits(g[field])) out.push(`GLOSSARY ${key} [${field}]: "${g[field]}" contains "${w}"`);
  }
  return out;
}

/** violations by source literal: "<file>:<line>: "<literal>" contains "<word>"" */
function sourceViolations(files: readonly string[] = stringFiles()): string[] {
  const out: string[] = [];
  for (const f of files) {
    for (const l of literals(f)) {
      const n = EXEMPT_LITERALS.get(l.text);
      const text = n === undefined ? l.text : exempted(n.key, n.lang, l.text);
      for (const w of hits(text)) out.push(`${relative(join(SRC, '..'), f)}:${l.line}: "${l.text}" contains "${w}"`);
    }
  }
  return out;
}

test('i18n: no UI string, by key, in vi or en, contains a forbidden safety claim', () => {
  const v = keyViolations();
  assert.deepEqual(v, [], `forbidden claims:\n${v.join('\n')}`);
});

test('i18n: no string literal of any string file (src/i18n/*, bilingual tables such as src/lib/errors.ts) contains a forbidden safety claim', () => {
  const v = sourceViolations();
  assert.deepEqual(v, [], `forbidden claims:\n${v.join('\n')}`);
});

test('the scan covers every string file: all of src/i18n, glossary, strings-lab and src/lib/errors.ts; it reads many literals', () => {
  const files = stringFiles().map((f) => relative(SRC, f));
  for (const f of ['i18n/strings.ts', 'i18n/glossary.ts', 'i18n/strings-lab.ts', 'i18n/strings-activity.ts', 'lib/errors.ts']) assert.ok(files.includes(f), f);
  for (const f of readdirSync(join(SRC, 'i18n'))) assert.ok(files.includes(`i18n/${f}`), `i18n/${f}`);
  assert.ok(stringFiles().reduce((n, f) => n + literals(f).length, 0) > 1000, 'the parser sees the literals');
  assert.ok(Object.keys(STRINGS).length > 300 && Object.keys(GLOSSARY).length > 10, 'the key scan sees the tables');
});

test('the exemptions stay narrow: each one still exists, denies (not claims), and a forbidden word elsewhere in the same value still fails', () => {
  for (const n of NEGATIONS) {
    const value = translate(n.lang, n.key);
    assert.ok(value.includes(n.phrase), `${n.key} [${n.lang}] still says "${n.phrase}" (else drop the exemption)`);
    assert.match(n.phrase, /^not /, 'an exemption is a negation');
  }
  // the same phrase outside its key fails; a second forbidden word inside the exempt key fails
  assert.deepEqual(keyViolations({ other: { vi: 'x', en: 'Local only · not audited' } }, {}), ['STRINGS other [en]: "Local only · not audited" contains "audited"']);
  assert.equal(keyViolations({ disclaimer: { vi: 'x', en: 'not audited · secure' } }, {}).length, 1);
  assert.equal(keyViolations({ disclaimer: { vi: 'not audited', en: 'x' } }, {}).length, 1, 'the exemption is for en only');
});

test('the matcher: case-insensitive, Vietnamese phrases, and the message names the key, the language and the word', () => {
  const v = keyViolations(
    { 'a.b': { vi: 'Bảo đảm an toàn cho bạn', en: 'Safety-First swaps' }, 'c.d': { vi: 'an toàn tuyệt đối', en: 'a SECURE pool, mev-proof, Audited' } },
    { g: { name: 'Secure', vi: 'x', en: 'y' } },
  );
  assert.deepEqual(v, [
    'STRINGS a.b [vi]: "Bảo đảm an toàn cho bạn" contains "bảo đảm an toàn"',
    'STRINGS a.b [en]: "Safety-First swaps" contains "safety-first"',
    'STRINGS c.d [vi]: "an toàn tuyệt đối" contains "an toàn tuyệt đối"',
    'STRINGS c.d [en]: "a SECURE pool, mev-proof, Audited" contains "secure"',
    'STRINGS c.d [en]: "a SECURE pool, mev-proof, Audited" contains "MEV-proof"',
    'STRINGS c.d [en]: "a SECURE pool, mev-proof, Audited" contains "audited"',
    'GLOSSARY g [name]: "Secure" contains "secure"',
  ]);
});
