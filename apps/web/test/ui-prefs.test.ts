import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { GLOSSARY, isGlossaryKey } from '../src/i18n/glossary.ts';
import { STRINGS, translate, translateParseError } from '../src/i18n/strings.ts';
import { DEFAULT_PREFS, PREF_KEYS, applyDocumentLang, browserStore, loadPrefs, savePrefs, type KeyValueStore } from '../src/i18n/prefs.ts';
import { parseTokenAmount } from '../src/app/swap.ts';

const WEB = join(import.meta.dirname, '..');
const SRC = join(WEB, 'src');
const SDK = join(WEB, '..', '..', 'packages', 'sdk', 'src');

function files(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p, ext));
    else if (ext.test(name)) out.push(p);
  }
  return out;
}
const uiSources = files(SRC, /\.tsx?$/).map((p) => ({ p: relative(WEB, p), text: readFileSync(p, 'utf8') }));

// Claims the UI must never make (Master Spec §3.H / §3.M): matched case-insensitively.
const FORBIDDEN_VI = [/an toàn/i, /chống mev/i, /đã audit/i, /đã được audit/i, /được bảo vệ 100/i];
const FORBIDDEN_EN = [/mev-proof/i, /protected 100/i, /\bis safe\b/i, /\baudited\b(?<!not audited)/i];

// ------------------------------------------------------------------ glossary

test('glossary: every entry has an English name, a Vietnamese explanation (≤ 2 sentences) and an English one', () => {
  const keys = Object.keys(GLOSSARY);
  assert.ok(keys.length >= 18, `expected ≥ 18 entries, got ${keys.length}`);
  for (const [k, e] of Object.entries(GLOSSARY)) {
    assert.ok(e.name.trim().length > 0, `${k}: name`);
    assert.ok(e.vi.trim().length > 0, `${k}: vi`);
    assert.ok(e.en.trim().length > 0, `${k}: en`);
    const sentences = e.vi.split(/[.!?](?:\s|$)/).filter((x) => x.trim().length > 0);
    assert.ok(sentences.length <= 2, `${k}: vi has ${sentences.length} sentences`);
    for (const re of FORBIDDEN_VI) assert.doesNotMatch(e.vi, re, `${k}: forbidden claim in vi`);
  }
});

test('glossary: the initial term list from the Owner prompt is present', () => {
  const required = [
    'slippage', 'exact-in', 'exact-out', 'min-max', 'deadline', 'permit2', 'allowance', 'pool', 'tick-range',
    'liquidity', 'lp-nft', 'fee-tier', 'oracle', 'tradeguard', 'deviation', 'gas', 'simulation', 'anvil',
  ];
  for (const k of required) assert.ok(isGlossaryKey(k), `missing glossary key ${k}`);
});

test('glossary: every <Term k="..."> used in the UI exists in the glossary', () => {
  const used = new Set<string>();
  for (const f of uiSources) for (const m of f.text.matchAll(/<Term\s+k=["']([^"']+)["']/g)) used.add(m[1] as string);
  assert.ok(used.size > 0, 'no <Term> usage found: the scan is broken');
  for (const k of used) assert.ok(isGlossaryKey(k), `UI uses unknown glossary key "${k}"`);
  // Any non-literal k={...} would escape this check.
  for (const f of uiSources) assert.doesNotMatch(f.text, /<Term\s+k=\{/, `${f.p}: <Term k={...}> must use a literal key`);
});

// ------------------------------------------------------------------ strings / i18n

test('strings: every entry has vi and en, the same placeholders, and no forbidden claims', () => {
  const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const [k, v] of Object.entries(STRINGS)) {
    assert.ok(v.vi.trim().length > 0 && v.en.trim().length > 0, `${k}: empty translation`);
    assert.equal(ph(v.vi), ph(v.en), `${k}: placeholders differ between vi and en`);
    for (const re of FORBIDDEN_VI) assert.doesNotMatch(v.vi, re, `${k}: forbidden claim in vi`);
    for (const re of FORBIDDEN_EN) assert.doesNotMatch(v.en, re, `${k}: forbidden claim in en`);
  }
});

test('strings: every literal t("...") key used in the UI exists', () => {
  const used = new Set<string>();
  for (const f of uiSources) for (const m of f.text.matchAll(/\bt\(\s*'([^']+)'/g)) used.add(m[1] as string);
  assert.ok(used.size > 10, 'scan found too few t() calls');
  for (const k of used) assert.ok(k in STRINGS, `UI uses unknown string key "${k}"`);
});

test('strings: the existing caveats keep their meaning in Vietnamese', () => {
  assert.equal(translate('en', 'disclaimer'), 'Local Anvil only · not audited · not production');
  assert.match(translate('vi', 'disclaimer'), /Anvil local/);
  assert.match(translate('vi', 'disclaimer'), /chưa được audit/);
  assert.match(translate('vi', 'disclaimer'), /không dùng cho production/);
  assert.match(translate('en', 'swap.footer'), /A passing simulation is not a guarantee of success\./);
  assert.match(translate('vi', 'swap.footer'), /Mô phỏng thành công không bảo đảm/);
});

test('strings: placeholders are filled; parse errors are translated, unknown ones shown unchanged', () => {
  assert.equal(translate('vi', 'wallet.chain', { chain: 31337 }), 'chain 31337');
  assert.equal(translate('en', 'deploy.verified', { chain: 31337, block: 12n }), 'Deployment verified · chain 31337 · block 12');
  const bad = parseTokenAmount('abc', 18);
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(translateParseError('vi', bad.error), 'không phải số hợp lệ');
  const prec = parseTokenAmount('1.1234567', 6);
  if (!prec.ok) {
    assert.equal(translateParseError('vi', prec.error), 'tối đa 6 chữ số thập phân');
    assert.equal(translateParseError('en', prec.error), prec.error);
  }
  assert.equal(translateParseError('vi', 'some new message'), 'some new message');
});

// ------------------------------------------------------------------ preferences / storage

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

test('prefs: first visit defaults to Easy + Vietnamese', () => {
  assert.deepEqual(DEFAULT_PREFS, { mode: 'easy', lang: 'vi' });
  assert.deepEqual(loadPrefs(memoryStore()), DEFAULT_PREFS);
  assert.deepEqual(loadPrefs(undefined), DEFAULT_PREFS);
});

test('prefs: the switch is remembered across reloads', () => {
  const store = memoryStore();
  assert.equal(savePrefs(store, { mode: 'expert', lang: 'en' }), true);
  assert.deepEqual(loadPrefs(store), { mode: 'expert', lang: 'en' });
  assert.equal(store.data.get(PREF_KEYS.mode), 'expert');
});

test('prefs: unknown stored values fall back to defaults', () => {
  const store = memoryStore();
  store.data.set(PREF_KEYS.mode, 'pro');
  store.data.set(PREF_KEYS.lang, 'fr');
  assert.deepEqual(loadPrefs(store), DEFAULT_PREFS);
});

test('prefs: a store that throws on every call never breaks the page', () => {
  const hostile: KeyValueStore = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.deepEqual(loadPrefs(hostile), DEFAULT_PREFS);
  assert.equal(savePrefs(hostile, { mode: 'expert', lang: 'en' }), false);
});

test('prefs: browserStore() returns undefined when merely touching localStorage throws', () => {
  const g = globalThis as Record<string, unknown>;
  const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
  Object.defineProperty(g, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('SecurityError: access denied');
    },
  });
  try {
    assert.equal(browserStore(), undefined);
    assert.deepEqual(loadPrefs(browserStore()), DEFAULT_PREFS);
  } finally {
    if (had === undefined) delete g['localStorage'];
    else Object.defineProperty(g, 'localStorage', had);
  }
});

// ------------------------------------------------------------------ display state never reaches transaction code

test('transaction-building code does not depend on display mode or language', () => {
  const txCode = [...files(join(SRC, 'app'), /\.ts$/), ...files(SDK, /\.ts$/)];
  assert.ok(txCode.length > 5);
  for (const p of txCode) {
    const text = readFileSync(p, 'utf8');
    assert.doesNotMatch(text, /from ['"][^'"]*(i18n|PrefsContext|prefs)[^'"]*['"]/, `${p} imports display preferences`);
    assert.doesNotMatch(text, /\bdisplayMode\b|\bDisplayMode\b|\blocalStorage\b/, `${p} references display mode or storage`);
  }
});

// ------------------------------------------------------------------ hosted wording (P7-6b)

test('app title: the hosted Sepolia title says demo + mock tokens in both languages and never "local"; the local title keeps "local lab"', () => {
  assert.equal(translate('vi', 'app.title.sepolia'), 'LiqSentry — bản demo Sepolia (token giả)');
  assert.equal(translate('en', 'app.title.sepolia'), 'LiqSentry — Sepolia testnet demo (mock tokens)');
  for (const lang of ['vi', 'en'] as const) {
    assert.doesNotMatch(translate(lang, 'app.title.sepolia'), /local|Anvil/i);
    assert.match(translate(lang, 'app.title'), /local lab/);
  }
});

test('hosted wording: no Sepolia-facing string calls itself a local lab, and the glossary no longer says the oracle is a mock without naming the build', () => {
  for (const lang of ['vi', 'en'] as const) {
    for (const k of ['brand.sub.sepolia', 'disclaimer.sepolia', 'config.error.sepolia', 'app.title.sepolia'] as const) assert.doesNotMatch(translate(lang, k), /local|Anvil/i, `${lang} ${k}`);
    assert.match(GLOSSARY['oracle']![lang], /Sepolia/, `${lang} oracle names the Sepolia build`);
    assert.match(GLOSSARY['oracle']![lang], /mock/, `${lang} oracle still names the local mock`);
    assert.match(GLOSSARY['oracle']![lang], /MockUSDC/, `${lang} oracle names MockUSDC`);
    assert.doesNotMatch(GLOSSARY['oracle']![lang], /1 MockUSDC (=|as) 1 USD/, `${lang} oracle does not equate MockUSDC with USD`);
  }
  assert.match(GLOSSARY['oracle']!.vi, /MockUSDC là token giả, không có giá trị thật và không neo giá/);
  assert.match(GLOSSARY['oracle']!.vi, /không có giá trị thật/);
  assert.match(GLOSSARY['oracle']!.vi, /không neo giá/);
  assert.match(GLOSSARY['oracle']!.en, /MockUSDC is a mock token with no real value and no peg/);
  assert.match(GLOSSARY['oracle']!.en, /no real value/);
  assert.match(GLOSSARY['oracle']!.en, /no peg/);
  for (const lang of ['vi', 'en'] as const) {
    assert.match(translate(lang, 'lab.intro'), /Anvil/, `${lang} the Lab says its evidence is from Anvil`);
    assert.match(translate(lang, 'lab.intro'), /Sepolia/, `${lang} the Lab says it is not Sepolia`);
  }
});

// ---- P7-6c-2 G1: <html lang> matches the language of the content ------------------------------------------------------------------------------
test('html lang: the static index.html says lang="vi" (the default language), once, so crawlers and screen readers see Vietnamese before JS runs', () => {
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  assert.equal(DEFAULT_PREFS.lang, 'vi');
  assert.equal(html.match(/<html\b[^>]*>/g)?.length, 1);
  assert.match(html, /<html lang="vi">/);
});

test('html lang: applyDocumentLang follows the chosen language both ways (vi -> en -> vi) and does nothing without a document', () => {
  const doc = { documentElement: { lang: 'vi' } };
  applyDocumentLang(doc, 'en');
  assert.equal(doc.documentElement.lang, 'en');
  applyDocumentLang(doc, 'vi');
  assert.equal(doc.documentElement.lang, 'vi');
  assert.doesNotThrow(() => applyDocumentLang(undefined, 'en'));
  const hostile = { get documentElement(): { lang: string } { throw new Error('no DOM'); } };
  assert.doesNotThrow(() => applyDocumentLang(hostile, 'en'));
});

test('html lang: the prefs provider applies the language to the real document on every change (the same effect that saves the prefs)', () => {
  const src = readFileSync(join(SRC, 'i18n', 'PrefsContext.tsx'), 'utf8');
  assert.match(src, /useEffect\(\(\) => \{\s*savePrefs\(browserStore\(\), prefs\);\s*applyDocumentLang\(globalThis\.document, prefs\.lang\);\s*\}, \[prefs\]\);/);
});
