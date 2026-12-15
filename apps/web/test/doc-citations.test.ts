import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

/**
 * P7-F2A (Owner decision, 16/12/2026): living documents are cited by anchor, section or ID, never by line number.
 * README.md was rewritten in PR #29 and every `README.md:<n>` citation pointed at the wrong text; the Master Spec grows.
 *
 * Scanned: every tracked Markdown file and NOTICE (`git ls-files`, submodules under lib/ excluded), except EXEMPT.
 *   1. RED on a line-number citation of README.md, README.vi.md or LIQSENTRY_MASTER_SPEC.md: `README.md:12`,
 *      `../README.md:12`, a bare `:14` after such a path, `README.md#L12`, and prose "Master Spec line 2909",
 *      "README dòng 3". Other files (runbooks, incident notes, code) may still be cited by line: they are closed
 *      records or code, kept as they are by the same decision.
 *   2. Every anchor cited, as a Markdown link `[t](path.md#anchor)` or in backticks `path.md#anchor`, exists in the
 *      target: a GitHub heading slug or an explicit `<a id="...">`. An anchor with non-ASCII letters is an error, and an
 *      anchor into README.vi.md must be an explicit ASCII `<a id>` (Q5: Vietnamese heading slugs are not trusted).
 *   3. In backticks, IDs after the anchor (`README.md#known-... LIM-06`) occur in that heading's section, and a quoted
 *      heading right after the citation ("Known security limitations ...") is that heading's text.
 *   4. `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-10` (and prose "Master Spec §8.3"): the section has exactly one heading,
 *      and every ID or condition letter "(c)" after it occurs in that section. A number used by more than one heading
 *      (sub-documents of the Spec restart their numbering) resolves only if exactly one of them lies in its chapter `## N.`.
 * Do NOT add a file to EXEMPT or to the skipped forms to make a citation pass: rewrite the citation.
 */
const ROOT = join(import.meta.dirname, '..', '..', '..');
const SPEC = 'LIQSENTRY_MASTER_SPEC.md';
export const GUARDED: readonly string[] = ['README.md', 'README.vi.md', SPEC];

/** Owner decision P7-F2A Q3: dated records keep their citations as written. Each entry says why. */
export const EXEMPT: Readonly<Record<string, string>> = {
  'CHANGELOG.md': 'closed log: records what README and the Spec said at the time, word for word',
  'docs/deploy/CHECKLIST-P7-4.md': 'dated record (P7-4b, 03/12/2026); its second line says its Spec line numbers are as of that date',
  NOTICE: 'its one line citation is "the submodule\'s README.md (line 37)", the pinned lib/v4-periphery README, not a root document',
};

const ID = String.raw`[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+|[ATB]\d{2}`;
const GUARD_NAME = String.raw`(?:README\.md|README\.vi\.md|LIQSENTRY_MASTER_SPEC\.md)`;
const PATH_LINE = new RegExp(String.raw`(?<![\w./-])((?:\.{1,2}/)*${GUARD_NAME})(?::\d+(?:-\d+)?|#L\d+)`, 'g');
const PROSE_LINE = /(?<![\w./-])(?:Master Spec|Spec|LIQSENTRY_MASTER_SPEC\.md|README(?:\.vi)?(?:\.md)?)(?![\w.-])[^.;:\n]{0,30}?(?<![\p{L}\p{N}])(?:dòng|lines?)\s+\d+/giu;
const BACKTICK_ANCHOR = /`((?:\.{1,2}\/)*[\w./-]+\.md)#([^`\s]+)([^`]*)`/g;
const LINK_ANCHOR = /\]\(([^)\s#]*)#([^)\s]+)\)/g;
const SPEC_CITE = /`LIQSENTRY_MASTER_SPEC\.md §(\d+(?:\.\d+)*)([^`]*)`/g;
const SPEC_PROSE = /(?:LIQSENTRY_MASTER_SPEC\.md`?\s?|Master Spec\s)§(\d+(?:\.\d+)*)/g;

interface Heading {
  line: number;
  level: number;
  text: string;
  num: string | undefined;
}
interface Parsed {
  lines: string[];
  headings: Heading[];
  anchors: Map<string, number>;
  explicit: Set<string>;
}
export interface Stats {
  sources: number;
  anchors: number;
  quotedHeadings: number;
  sections: number;
  ids: number;
}

/** Heading text as GitHub renders it: no inline code ticks, link targets, emphasis or HTML tags. */
export function plain(heading: string): string {
  return heading
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*|\*|~~/g, '')
    .trim();
}

/** GitHub heading anchor (github-slugger): lower case, punctuation and symbols removed, spaces to hyphens. */
export function slug(heading: string): string {
  return plain(heading)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/** Lines with fenced code blanked, so neither headings nor citations are read from code blocks. */
function prose(text: string): string[] {
  let fence: string | null = null;
  return text.split('\n').map((l) => {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
    if (fence !== null) {
      if (f && f[1]![0] === fence) fence = null;
      return '';
    }
    if (f) {
      fence = f[1]![0]!;
      return '';
    }
    return l;
  });
}

export function parse(text: string): Parsed {
  const lines = prose(text);
  const headings: Heading[] = [];
  const anchors = new Map<string, number>();
  const explicit = new Set<string>();
  const seen = new Map<string, number>();
  let pending: string[] = [];
  lines.forEach((l, i) => {
    for (const m of l.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) pending.push(m[1]!);
    const h = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(l);
    if (!h) return;
    const base = slug(h[2]!);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const idx = headings.length;
    const text = plain(h[2]!);
    headings.push({ line: i + 1, level: h[1]!.length, text, num: /^(\d+(?:\.\d+)*)\.?\s/.exec(text)?.[1] });
    anchors.set(n === 0 ? base : `${base}-${n}`, idx);
    for (const id of pending) {
      explicit.add(id);
      anchors.set(id, idx);
    }
    pending = [];
  });
  for (const id of pending) {
    explicit.add(id);
    anchors.set(id, -1);
  }
  return { lines, headings, anchors, explicit };
}

function section(p: Parsed, idx: number): string {
  const h = p.headings[idx]!;
  let end = p.lines.length;
  for (const g of p.headings.slice(idx + 1)) {
    if (g.level <= h.level) {
      end = g.line - 1;
      break;
    }
  }
  return p.lines.slice(h.line - 1, end).join('\n');
}

/** Index of the one Spec heading numbered `num`, or the reason there is not exactly one. */
export function specSection(p: Parsed, num: string): number | string {
  const all = p.headings.flatMap((h, i) => (h.num === num && h.level >= 2 ? [i] : []));
  if (all.length === 1) return all[0]!;
  if (all.length === 0) return `§${num} has no heading in ${SPEC}`;
  const chapters = p.headings.flatMap((h, i) => (h.level === 2 && h.num === num.split('.')[0] ? [i] : []));
  if (chapters.length === 1) {
    const ch = p.headings[chapters[0]!]!;
    const next = p.headings.slice(chapters[0]! + 1).find((h) => h.level <= 2);
    const inside = all.filter((i) => p.headings[i]!.line >= ch.line && (next === undefined || p.headings[i]!.line < next.line));
    if (inside.length === 1) return inside[0]!;
  }
  return `§${num} matches ${all.length} headings in ${SPEC} and not exactly one inside chapter ${num.split('.')[0]}`;
}

function idTokens(rest: string): string[] {
  const range = new RegExp(String.raw`\b(${ID})\.\.(${ID})\b`, 'g');
  const out: string[] = [];
  for (const m of rest.matchAll(range)) out.push(m[1]!, m[2]!);
  for (const m of rest.replace(range, ' ').matchAll(new RegExp(String.raw`\b(${ID})\b`, 'g'))) out.push(m[1]!);
  return out;
}

const hasToken = (text: string, t: string): boolean => new RegExp(String.raw`(?<![A-Za-z0-9-])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9])`).test(text);

function resolve(from: string, p: string, relative: boolean): string {
  return relative || p.startsWith('./') || p.startsWith('../') ? posix.normalize(posix.join(posix.dirname(from), p)) : posix.normalize(p);
}

/** Every citation error in `docs` (path -> text of each tracked document), as `file:line: message`. */
export function checkDocs(docs: ReadonlyMap<string, string>): { errors: string[]; stats: Stats } {
  const errors: string[] = [];
  const stats: Stats = { sources: 0, anchors: 0, quotedHeadings: 0, sections: 0, ids: 0 };
  const parsed = new Map<string, Parsed>();
  const get = (f: string): Parsed | undefined => {
    if (!parsed.has(f) && docs.has(f)) parsed.set(f, parse(docs.get(f)!));
    return parsed.get(f);
  };

  /** Heading index for `frag` in `target`, or an error message. */
  const anchor = (target: string, frag: string): number | string => {
    const t = get(target);
    if (t === undefined) return `${target} is not a tracked document`;
    let f = frag;
    try {
      f = decodeURIComponent(frag);
    } catch {
      /* keep the raw fragment */
    }
    if (/[^\x20-\x7e]/.test(f)) return `anchor #${f} has non-ASCII letters; put an ASCII <a id="..."> above the heading and cite that`;
    if (target === 'README.vi.md' && !t.explicit.has(f)) return `README.vi.md#${f} is not an explicit <a id>; Vietnamese heading slugs are not cited`;
    const idx = t.anchors.get(f);
    return idx === undefined ? `${target} has no anchor #${f}` : idx;
  };

  for (const [file, text] of [...docs].sort(([a], [b]) => a.localeCompare(b))) {
    if (file in EXEMPT) continue;
    stats.sources += 1;
    const spec = get(SPEC);
    prose(text).forEach((line, i) => {
      const at = `${file}:${i + 1}`;

      // 1. line-number citations of the guarded documents
      for (const m of line.matchAll(PATH_LINE)) {
        if (GUARDED.includes(resolve(file, m[1]!, false))) errors.push(`${at}: ${m[0]} cites a living document by line number; cite its anchor, section or ID`);
      }
      for (const m of line.matchAll(PROSE_LINE)) errors.push(`${at}: "${m[0]}" cites a living document by line number; cite its anchor, section or ID`);
      let last: string | null = null;
      for (const m of line.matchAll(/`([^`]+)`/g)) {
        const span = m[1]!;
        const bare = /^:\d+(?:-\d+)?$/.test(span);
        if (bare && last !== null && GUARDED.includes(resolve(file, last, false))) errors.push(`${at}: \`${span}\` continues ${last}, a line-number citation of a living document`);
        const p = /^((?:\.{1,2}\/)*[\w./-]+\.[A-Za-z]+)(?=$|[:#\s§])/.exec(span);
        if (p) last = p[1]!;
      }

      // 2. Markdown link anchors
      for (const m of line.matchAll(LINK_ANCHOR)) {
        const p = m[1]!;
        if (p.includes(':')) continue;
        const target = p === '' ? file : resolve(file, p, true);
        if (!target.endsWith('.md')) continue;
        stats.anchors += 1;
        const r = anchor(target, m[2]!);
        if (typeof r === 'string') errors.push(`${at}: link ${m[0]}: ${r}`);
      }

      // 3. backtick anchor citations, the IDs after them and the quoted heading text
      for (const m of line.matchAll(BACKTICK_ANCHOR)) {
        const target = resolve(file, m[1]!, false);
        stats.anchors += 1;
        const r = anchor(target, m[2]!);
        if (typeof r === 'string') {
          errors.push(`${at}: ${m[0]}: ${r}`);
          continue;
        }
        const t = get(target)!;
        const sec = r < 0 ? '' : section(t, r);
        for (const id of idTokens(m[3]!)) {
          stats.ids += 1;
          if (!hasToken(sec, id)) errors.push(`${at}: ${id} is not in the section of ${target}#${m[2]!}`);
        }
        const q = /^[\s,(]*(?:section |mục )?"([^"]+)"/.exec(line.slice(m.index + m[0].length));
        if (q) {
          stats.quotedHeadings += 1;
          const heading = r < 0 ? undefined : t.headings[r]!.text;
          if (heading !== q[1]) errors.push(`${at}: quoted heading "${q[1]!}" is not the heading of ${target}#${m[2]!} ("${heading ?? 'none'}")`);
        }
      }

      // 4. Master Spec sections and the IDs or conditions cited in them
      if (spec === undefined) return;
      for (const m of line.matchAll(SPEC_CITE)) {
        stats.sections += 1;
        const r = specSection(spec, m[1]!);
        if (typeof r === 'string') {
          errors.push(`${at}: ${r}`);
          continue;
        }
        const sec = section(spec, r);
        for (const id of idTokens(m[2]!)) {
          stats.ids += 1;
          if (!hasToken(sec, id)) errors.push(`${at}: ${id} is not in ${SPEC} §${m[1]!}`);
        }
        for (const c of m[2]!.matchAll(/\(([a-z])\)/g)) {
          stats.ids += 1;
          if (!sec.includes(`(${c[1]!})`)) errors.push(`${at}: condition (${c[1]!}) is not in ${SPEC} §${m[1]!}`);
        }
      }
      for (const m of line.matchAll(SPEC_PROSE)) {
        stats.sections += 1;
        const r = specSection(spec, m[1]!);
        if (typeof r === 'string') errors.push(`${at}: ${r}`);
      }
    });
  }
  return { errors, stats };
}

function repoDocs(): Map<string, string> {
  const out = execFileSync('git', ['-C', ROOT, 'ls-files', '-z', '--', '*.md', 'NOTICE', ':!lib'], { encoding: 'utf8' });
  return new Map(
    out
      .split('\0')
      .filter((f) => f !== '')
      .map((f) => [f, readFileSync(join(ROOT, f), 'utf8')] as const),
  );
}

test('doc citations: the scan reads the living documents, and every EXEMPT entry is a tracked document with a reason', () => {
  const docs = repoDocs();
  for (const f of [...GUARDED, 'THREAT-MODEL.md', 'SECURITY.md', 'docs/RUNNING.md']) assert.ok(docs.has(f), `${f} is not scanned`);
  for (const [f, why] of Object.entries(EXEMPT)) {
    assert.ok(docs.has(f), `EXEMPT lists ${f}, which is not a tracked document`);
    assert.ok(why.length > 20, `EXEMPT ${f} has no reason`);
  }
});

test('doc citations: no line-number citation of README.md, README.vi.md or the Master Spec; every anchor, section and ID cited exists', () => {
  const { errors, stats } = checkDocs(repoDocs());
  assert.deepEqual(errors, []);
  // the scan is not vacuous (16/12/2026: 78 sections, 17 anchors, 10 quoted headings, 40 IDs)
  assert.ok(stats.sections >= 60, `only ${stats.sections} Spec section citations checked`);
  assert.ok(stats.anchors >= 15, `only ${stats.anchors} anchors checked`);
  assert.ok(stats.quotedHeadings >= 9, `only ${stats.quotedHeadings} quoted headings checked`);
  assert.ok(stats.ids >= 30, `only ${stats.ids} IDs checked`);
});

const README = ['# Demo', '', '## Known limits (not fixed)', '', '- **Off-chain guards** (LIM-06): text.', '', '<a id="run"></a>', '## Run locally', ''].join('\n');
const README_VI = ['# Demo', '', '<a id="limits"></a>', '## Giới hạn đã biết', '', '## Chạy trên máy', ''].join('\n');
const SPEC_DOC = ['# Spec', '', '## 1. Blueprint', '', '### 7. Matrix', '', '## 7. Threats', '', '### 7.2 Known Limitations', '', '| LIM-06 | guards (c) |', '', '### 7.5 Register', '', '| TH-024 | fee tier |', ''].join('\n');
const fixture = (extra: Record<string, string>): Map<string, string> =>
  new Map<string, string>([['README.md', README], ['README.vi.md', README_VI], [SPEC, SPEC_DOC], ...Object.entries(extra)]);

test('doc citations: a correct fixture passes (anchor + ID + heading, link, README.vi <a id>, Spec §+ID, chapter-resolved §7)', () => {
  const good = [
    'See `README.md#known-limits-not-fixed LIM-06` ("Known limits (not fixed)") and [run](../README.md#run), [vi](../README.vi.md#limits).',
    'Spec: `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-06 (c)`, `LIQSENTRY_MASTER_SPEC.md §7.5 TH-024`, Master Spec §7. Code by line is fine: `src/x.sol:12`, `services/indexer/README.md:69`.',
  ].join('\n');
  assert.deepEqual(checkDocs(fixture({ 'docs/a.md': good })).errors, []);
});

test('doc citations: every planted error is caught (negative test)', () => {
  const planted: [string, string][] = [
    ['see `README.md:12`', 'by line number'],
    ['see `../README.md:5`', 'by line number'],
    ['see `README.vi.md:5-9`', 'by line number'],
    ['see `LIQSENTRY_MASTER_SPEC.md:2909`', 'by line number'],
    ['see `README.md`; `:14`', 'continues README.md'],
    ['see [x](../README.md#L12)', 'by line number'],
    ['accepted (Master Spec line 2909)', 'by line number'],
    ['README dòng 3 nói vậy', 'by line number'],
    ['see `README.md#no-such-heading`', 'has no anchor #no-such-heading'],
    ['see [x](../README.md#no-such-heading)', 'has no anchor #no-such-heading'],
    ['see [x](../NOPE.md#a)', 'NOPE.md is not a tracked document'],
    ['see `README.md#run` ("Run remotely")', 'quoted heading "Run remotely"'],
    ['see `README.md#known-limits-not-fixed LIM-99`', 'LIM-99 is not in the section'],
    ['see [x](../README.vi.md#chạy-trên-máy)', 'non-ASCII'],
    ['see [x](../README.vi.md#demo)', 'not an explicit <a id>'],
    ['see `LIQSENTRY_MASTER_SPEC.md §9.9 LIM-06`', '§9.9 has no heading'],
    ['see `LIQSENTRY_MASTER_SPEC.md §7.2 TH-024`', 'TH-024 is not in LIQSENTRY_MASTER_SPEC.md §7.2'],
    ['see `LIQSENTRY_MASTER_SPEC.md §7.5 TH-024 (d)`', 'condition (d)'],
    ['see Master Spec §1.1', '§1.1 has no heading'],
  ];
  for (const [line, expected] of planted) {
    const { errors } = checkDocs(fixture({ 'docs/bad.md': `intro\n${line}\n` }));
    assert.ok(
      errors.some((e) => e.startsWith('docs/bad.md:2: ') && e.includes(expected)),
      `not caught: ${line} -> ${JSON.stringify(errors)}`,
    );
  }
  // a line citation inside a guarded document itself is caught too
  assert.ok(checkDocs(fixture({ [SPEC]: `${SPEC_DOC}\nsee \`README.md:3\`\n` })).errors.some((e) => e.startsWith(`${SPEC}:`)));
  // a section number used twice outside any chapter of that number is ambiguous
  const twice = `${SPEC_DOC}\n## 2. Other\n\n### 3.1 A\n\n## 4. More\n\n### 3.1 B\n`;
  assert.ok(checkDocs(fixture({ [SPEC]: twice, 'docs/bad.md': 'x `LIQSENTRY_MASTER_SPEC.md §3.1`\n' })).errors.some((e) => e.includes('§3.1 matches 2 headings')));
});

test('doc citations: the three EXEMPT records are skipped, and nothing else is', () => {
  const bad = 'README dòng 3 and `README.md:12`\n';
  const exempt = checkDocs(fixture({ 'CHANGELOG.md': bad, 'docs/deploy/CHECKLIST-P7-4.md': bad, NOTICE: bad }));
  assert.deepEqual(exempt.errors, []);
  const other = checkDocs(fixture({ 'docs/deploy/OTHER.md': bad, 'CHANGELOG.vi.md': bad }));
  assert.equal(other.errors.length, 4, JSON.stringify(other.errors));
});
