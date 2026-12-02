/**
 * FB-5 gate 2: a structural guard for FB4-N1. One database may hold several chains and the read-model views show every active
 * namespace; the API serves one. pp7-11 made every route read through routes/ns.ts (`nsScope(...).rel(view)`), which is the view
 * already restricted to the served namespace. This file keeps it that way for code written LATER:
 *
 * 1. The relations to guard come from the database, not from a list in this file: every table or view of the `indexer` schema that
 *    has an `ns` column (information_schema.columns, after the real migrations). A relation added by a future migration is covered
 *    without touching this test (checked below with a view created on the fly).
 * 2. Every string and template literal of src/api and src/db is read with the TypeScript parser. A literal that names one of those
 *    relations (`indexer.<rel>`, or `FROM <rel>` / `JOIN <rel>`) must bind the relation's ns to a parameter in the same literal
 *    (`<alias>.ns = $..`, bare `ns = $..` when the relation has no alias, or `<alias>.ns = <other>.ns` with the other bound). A
 *    literal that is only a view name (or indexer.<rel>) must be the argument of `rel(...)`, and `indexer.${..}` (a computed name) is allowed only
 *    in the helper itself and only together with its `WHERE ns = ..`. Exceptions are named and must match exactly (no stale entry).
 * 3. The helper's own output is checked (the `WHERE ns = $n::bigint` it adds, and its input checks), and every view the routes ask
 *    for exists and has an ns column, and reads as api_reader.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import ts from 'typescript';
import { nsScope } from '../../src/api/routes/ns.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, SERVICE_ROOT, type TestDb } from '../helpers/db-fixture.ts';

/** the source scanned: every .ts under these folders (the API and the DB code) */
const SCANNED = ['src/api', 'src/db'];
/** the helper: the only place where `indexer.${view}` may be built */
const HELPER = 'src/api/routes/ns.ts';
/**
 * Named exceptions, each one with its reason. Matched exactly: a missing hit fails too.
 * SYNC_SQL picks the served namespace by chain id (one active namespace per chain), so it cannot filter by that namespace.
 */
const EXCEPTIONS = ['src/api/db.ts v_sync_state s', 'src/api/db.ts v_namespaces n'];

type Ref = { file: string; line: number; rel: string; alias: string | null };
type Finding = Ref & { kind: 'unbound' | 'name' | 'computed'; text: string };
type Scan = { findings: Finding[]; bound: Ref[]; helperArgs: { file: string; line: number; view: string }[] };

const KEYWORDS = /^(?:WHERE|ON|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|NATURAL|LATERAL|USING|GROUP|ORDER|LIMIT|OFFSET|UNION|AND|OR|AS)$/;
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PARAM = String.raw`\$[\w]*(?:::\w+)?`; // $1 / $1::bigint, or a template placeholder ($__)

const literalText = (n: ts.Node): string | null => {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => '$__' + s.literal.text).join('');
  return null;
};
const calleeName = (e: ts.Expression): string | null => (ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : null);

/** scan one source file (exported for the self-checks below) */
export function scanSource(file: string, source: string, nsRels: ReadonlySet<string>): Scan {
  const out: Scan = { findings: [], bound: [], helperArgs: [] };
  if (nsRels.size === 0) throw new Error('no ns relation to guard: the information_schema query found nothing');
  const names = [...nsRels].sort((a, b) => b.length - a.length).map(esc).join('|');
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const visit = (node: ts.Node): void => {
    const text = literalText(node);
    if (text !== null) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      const parent = node.parent;
      const isRelArg = parent !== undefined && ts.isCallExpression(parent) && calleeName(parent.expression) === 'rel' && parent.arguments.some((a) => a === node);
      if (isRelArg) out.helperArgs.push({ file, line, view: text });
      else {
        // a bare view name (or an indexer.-qualified relation name) outside rel(): a way around the helper. A bare table name is
        // not flagged: the API role cannot read tables, and words like 'pools' are also route names.
        const bare = text.trim().replace(/^indexer\./, '');
        if (nsRels.has(bare) && (bare !== text.trim() || bare.startsWith('v_'))) out.findings.push({ file, line, rel: bare, alias: null, kind: 'name', text });
      }
      if (/indexer\s*\.\s*\$__/.test(text) && !(file === HELPER && new RegExp(`indexer\\.\\$__ WHERE ns = \\$__\\)`).test(text))) {
        out.findings.push({ file, line, rel: '(computed)', alias: null, kind: 'computed', text });
      }
      const refs: Ref[] = [];
      const re = new RegExp(String.raw`(?:\bindexer\s*\.\s*|\b(?:FROM|JOIN)\s+)(${names})\b(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?`, 'g');
      for (const m of text.matchAll(re)) {
        const alias = m[2] !== undefined && !KEYWORDS.test(m[2]) ? m[2] : null;
        refs.push({ file, line, rel: m[1] as string, alias });
      }
      if (refs.length > 0) {
        const bound = new Set<string>();
        for (const r of refs) {
          if (r.alias === null) continue;
          const a = esc(r.alias);
          if (new RegExp(`\\b${a}\\.ns\\s*=\\s*${PARAM}|${PARAM}\\s*=\\s*${a}\\.ns\\b`).test(text)) bound.add(r.alias);
        }
        for (let grew = true; grew;) { // <a>.ns = <b>.ns with b bound
          grew = false;
          for (const r of refs) {
            if (r.alias === null || bound.has(r.alias)) continue;
            for (const b of bound) {
              const [x, y] = [esc(r.alias), esc(b)];
              if (new RegExp(`\\b${x}\\.ns\\s*=\\s*${y}\\.ns\\b|\\b${y}\\.ns\\s*=\\s*${x}\\.ns\\b`).test(text)) { bound.add(r.alias); grew = true; break; }
            }
          }
        }
        const bare = new RegExp(`(?<![\\w.])ns\\s*=\\s*${PARAM}`).test(text);
        for (const r of refs) {
          const ok = r.alias !== null ? bound.has(r.alias) || (refs.length === 1 && bare) : bare;
          if (ok) out.bound.push(r);
          else out.findings.push({ ...r, kind: 'unbound', text });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

const tsFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

function scanRepo(nsRels: ReadonlySet<string>): Scan & { files: number } {
  const all: Scan = { findings: [], bound: [], helperArgs: [] };
  let files = 0;
  for (const d of SCANNED) {
    for (const abs of tsFiles(join(SERVICE_ROOT, d))) {
      files++;
      const s = scanSource(relative(SERVICE_ROOT, abs), readFileSync(abs, 'utf8'), nsRels);
      all.findings.push(...s.findings); all.bound.push(...s.bound); all.helperArgs.push(...s.helperArgs);
    }
  }
  return { ...all, files };
}
const key = (f: Ref): string => `${f.file} ${f.rel} ${f.alias ?? '-'}`;
const show = (f: Finding): string => `${f.file}:${f.line} ${f.kind} ${f.rel}${f.alias ? ' ' + f.alias : ''} :: ${f.text.replace(/\s+/g, ' ').slice(0, 160)}`;

let pg: PgServer;
let admin: Client;
let db: TestDb;
let reader: Client;

const nsRelations = async (): Promise<Set<string>> => new Set((await db.owner.query<{ t: string }>(
  "SELECT DISTINCT table_name AS t FROM information_schema.columns WHERE table_schema = 'indexer' AND column_name = 'ns'",
)).rows.map((r) => r.t));

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'fb5-ns-guard');
  db = await createDb(pg, admin);
  reader = await db.asRole('api_reader');
});
after(async () => {
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

test('ns guard: every read of a relation with an ns column in src/api and src/db is bound to the served namespace', async () => {
  const rels = await nsRelations();
  // the schema really has them (tables and the API's views); not a vacuous list
  for (const r of ['blocks', 'swaps', 'v_swaps', 'v_activity', 'v_tx_meta', 'v_indexed_contracts']) assert.ok(rels.has(r), `information_schema: ${r} has ns`);
  const s = scanRepo(rels);
  assert.ok(s.files >= 10, `scanned ${s.files} files`);
  const hits = s.findings.filter((f) => !EXCEPTIONS.includes(key(f)));
  assert.deepEqual(hits.map(show), [], 'a relation with an ns column is read without the served-namespace condition (use nsScope(...).rel)');
  // every exception is still real and still the only one of its kind (a stale exception fails)
  assert.deepEqual(s.findings.map(key).sort(), [...EXCEPTIONS].sort());
  // the routes really go through the helper (a scan that sees nothing must not pass)
  assert.ok(s.helperArgs.length >= 20, `rel(...) calls seen: ${s.helperArgs.length}`);
  for (const h of s.helperArgs) assert.ok(rels.has(h.view) && /^v_/.test(h.view), `${h.file}:${h.line} rel('${h.view}') must name an indexer view with an ns column`);
  // the direct reads that remain are the bound ones in db.ts (checkCursor), nothing else
  assert.deepEqual(s.bound.map(key).sort(), ['src/api/db.ts v_blocks -']);
});

test('ns guard: a relation added later with an ns column is covered without editing this test', async () => {
  const sample = 'export const q = (s: { q: (x: string) => unknown }) => s.q(`SELECT * FROM indexer.v_fb5_new_view z WHERE z.id = $1`);';
  const prior = await nsRelations();
  assert.equal(prior.has('v_fb5_new_view'), false);
  assert.deepEqual(scanSource('src/api/routes/sample.ts', sample, prior).findings, []);
  await db.owner.query('CREATE VIEW indexer.v_fb5_new_view AS SELECT ns, height AS id FROM indexer.blocks');
  try {
    const now = await nsRelations();
    assert.ok(now.has('v_fb5_new_view'));
    assert.deepEqual(scanSource('src/api/routes/sample.ts', sample, now).findings.map((f) => `${f.kind} ${f.rel} ${f.alias}`), ['unbound v_fb5_new_view z']);
    const fixed = sample.replace('WHERE z.id = $1', 'WHERE z.ns = $2 AND z.id = $1');
    assert.deepEqual(scanSource('src/api/routes/sample.ts', fixed, now).findings, []);
  } finally {
    await db.owner.query('DROP VIEW indexer.v_fb5_new_view');
  }
});

test('ns guard: the scanner catches the ways a route can lose the filter', async () => {
  const rels = await nsRelations();
  const kinds = (src: string): string[] => scanSource('src/api/routes/x.ts', src, rels).findings.map((f) => `${f.kind} ${f.rel}`);
  assert.deepEqual(kinds('const a = `SELECT * FROM indexer.v_swaps w WHERE w.pool_id = $1`;'), ['unbound v_swaps']);
  assert.deepEqual(kinds("const a = 'SELECT * FROM indexer.v_swaps WHERE pool_id = $1';"), ['unbound v_swaps']);
  assert.deepEqual(kinds('const a = `SELECT * FROM v_swaps AS w JOIN indexer.v_tx_meta m ON m.tx_hash = w.tx_hash WHERE w.ns = $1`;'), ['unbound v_tx_meta']);
  assert.deepEqual(kinds('const a = `SELECT * FROM indexer.v_swaps w JOIN indexer.v_tx_meta m ON m.ns = w.ns AND m.tx_hash = w.tx_hash WHERE w.ns = ${x}`;'), []);
  assert.deepEqual(kinds('const a = { from: `indexer.v_activity x` };'), ['unbound v_activity']);
  assert.deepEqual(kinds("const v = 'v_activity'; const a = `SELECT * FROM indexer.${v} x WHERE x.ns = $1`;"), ['name v_activity', 'computed (computed)']);
  assert.deepEqual(kinds("const a = n.rel('v_activity'); const b = scope.rel('v_swaps');"), []);
  assert.deepEqual(kinds("throw new Error('no swaps FROM the pool');"), [], 'prose is not SQL');
  assert.deepEqual(kinds("route('pools'); const t = 'indexer.swaps';"), ['name swaps', 'unbound swaps'], 'a route name is not a relation; a qualified one is');
});

test('ns guard: the helper adds the served-namespace condition and checks its inputs', async () => {
  const values: unknown[] = [];
  const p = { add: (v: unknown, cast = ''): string => { values.push(v); return `$${values.length}${cast}`; } };
  const n = nsScope(7, p);
  assert.equal(n.rel('v_swaps'), '(SELECT * FROM indexer.v_swaps WHERE ns = $1::bigint)');
  assert.equal(n.rel('v_tx_meta'), '(SELECT * FROM indexer.v_tx_meta WHERE ns = $1::bigint)', 'one bind parameter per statement');
  assert.equal(n.pmJoin('t', 'emitter'), "JOIN (SELECT * FROM indexer.v_indexed_contracts WHERE ns = $1::bigint) ic ON ic.role = 'position_manager' AND ic.address = t.emitter");
  assert.deepEqual(values, ['7']);
  for (const bad of ['swaps', 'v_swaps x', 'v_swaps;', 'indexer.v_swaps', 'V_SWAPS', '']) assert.throws(() => n.rel(bad), /not a read-model view/, bad);
  for (const bad of [-1, 1.5, '1 OR true', '', 'x']) assert.throws(() => nsScope(bad as number, p), /namespace id/, String(bad));

  // and every view the routes ask for is readable through it as api_reader (the API role), with the filter really applied
  const rels = await nsRelations();
  const views = [...new Set(scanRepo(rels).helperArgs.map((h) => h.view))].sort();
  assert.ok(views.length >= 10, views.join(','));
  for (const v of views) {
    const vals: unknown[] = [];
    const sql = `SELECT count(*)::int AS n FROM ${nsScope(1, { add: (x, c = '') => { vals.push(x); return `$${vals.length}${c}`; } }).rel(v)} x`;
    const r = await reader.query(sql, vals);
    assert.equal(typeof (r.rows[0] as { n: number }).n, 'number', v);
  }
});
