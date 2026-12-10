import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * P7-6c-2d G2 (Owner decision): the project's front-page Markdown says "risk transparency", never a level of safety. Scanned: README*, CONTRIBUTING*,
 * SECURITY.md and NOTICE at the repo root (P7-6c-8), THREAT-MODEL.md (P7-6c-9), and docs/README*. Not scanned: docs/evidence/* and closed logs (CHANGELOG), which record what was, word for word.
 * A phrase that DENIES the claim ("not audited") is removed before the check; every other use still fails. Do NOT widen NEGATIONS to make a sentence pass:
 * reword the sentence.
 */
const ROOT = join(import.meta.dirname, '..', '..', '..');
const FORBIDDEN = ['safety-first', 'secure by design', 'MEV-proof', 'audited', 'bảo đảm an toàn', 'an toàn tuyệt đối'] as const;
const NEGATIONS = [/\bnot audited\b/gi];

export function rootDocs(root: string = ROOT): string[] {
  const at = (dir: string, re: RegExp) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => re.test(f)).map((f) => join(dir, f)) : []);
  return [...at('.', /^(README|CONTRIBUTING)[^/]*\.md$/i), ...at('.', /^(SECURITY\.md|NOTICE|THREAT-MODEL\.md)$/), ...at('docs', /^README[^/]*\.md$/i)].map((f) => f.replace(/^\.\//, '')).sort();
}

export function claimHits(text: string): string[] {
  const out: string[] = [];
  text.split('\n').forEach((line, i) => {
    let l = line;
    for (const n of NEGATIONS) l = l.replace(n, ' ');
    for (const w of FORBIDDEN) if (l.toLowerCase().includes(w.toLowerCase())) out.push(`${i + 1}: ${w}`);
  });
  return out;
}

test('root docs: README.md, SECURITY.md, NOTICE and THREAT-MODEL.md are scanned (the scan finds the files it is meant to)', () => {
  for (const f of ['README.md', 'SECURITY.md', 'NOTICE', 'THREAT-MODEL.md']) assert.ok(rootDocs().includes(f), `${f} missing from: ${rootDocs().join(', ')}`);
});

test('root Markdown: no safety claim (safety-first, secure by design, MEV-proof, audited, ...) in README*, CONTRIBUTING*, SECURITY.md, NOTICE, THREAT-MODEL.md, docs/README*', () => {
  const bad = rootDocs().flatMap((f) => claimHits(readFileSync(join(ROOT, f), 'utf8')).map((h) => `${f}:${h}`));
  assert.deepEqual(bad, []);
});

test('root Markdown: README.md line 3 says "risk-transparent", and the "Not audited" warning stays', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  assert.match(readme.split('\n')[2] ?? '', /\*\*risk-transparent trading and$/);
  assert.match(readme, /Not audited\./);
});

test('claimHits: catches each word, case-insensitive, and exempts only the exact negation "not audited"', () => {
  assert.deepEqual(claimHits('a Safety-First layer'), ['1: safety-first']);
  assert.deepEqual(claimHits('x\nsecure by design'), ['2: secure by design']);
  assert.deepEqual(claimHits('MEV-proof swaps'), ['1: MEV-proof']);
  assert.deepEqual(claimHits('fully audited code'), ['1: audited']);
  assert.deepEqual(claimHits('Not audited. Not production software.'), []);
  assert.deepEqual(claimHits('not audited, but audited by friends'), ['1: audited']);
});
