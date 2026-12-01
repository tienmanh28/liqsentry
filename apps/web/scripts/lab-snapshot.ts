/**
 * Turns one Security Lab evidence file (liqsentry.lab.evidence/1, written by script/local/p6_lab_run.sh) into the sanitized snapshot the web
 * ships: node scripts/lab-snapshot.ts <evidence.json> [out.json]  (default out: public/lab-snapshot.json). Refuses a dirty tree, a foreign schema,
 * a summary that does not match the scenarios, or anything but L01..L11. Drops the command line, the RPC URL, the account note and every receipt hash.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SCENARIO_IDS, SNAPSHOT_SCHEMA, parseSnapshot, type Snapshot } from '../src/lib/lab/snapshot.ts';

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x);
const need = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`lab evidence: ${msg}`);
};
const obj = (x: unknown, what: string): Rec => {
  need(isRec(x), `${what} is not an object`);
  return x as Rec;
};

export function buildSnapshot(evidence: unknown): Snapshot {
  const e = obj(evidence, 'evidence');
  need(e['schema'] === 'liqsentry.lab.evidence/1', 'schema is not liqsentry.lab.evidence/1');
  const meta = obj(e['meta'], 'meta');
  const config = obj(meta['config'], 'meta.config');
  const commit = meta['commit'];
  need(typeof commit === 'string' && /^[0-9a-f]{7,40}$/.test(commit), 'commit is not a clean commit id (a dirty tree has a "+" suffix); run the Lab on a clean checkout');
  need(typeof config['maxDeviationBps'] === 'number', 'config.maxDeviationBps is not a number');
  need(typeof config['oracle'] === 'string' && config['oracle'].startsWith('mock'), 'config.oracle is not a mock oracle');
  const scenarios = e['scenarios'];
  need(Array.isArray(scenarios) && scenarios.length === SCENARIO_IDS.length && scenarios.every((s, i) => isRec(s) && s['id'] === SCENARIO_IDS[i]), 'the scenarios are not exactly L01..L11 in order');
  const list = scenarios as Rec[];
  const pass = list.filter((s) => s['verdict'] === 'PASS').length;
  const sum = obj(e['summary'], 'summary');
  need(sum['total'] === list.length && sum['pass'] === pass && sum['fail'] === list.length - pass, 'summary does not match the scenarios');
  return parseSnapshot({
    schema: SNAPSHOT_SCHEMA,
    meta: {
      commit, runAt: meta['finishedAt'], chainId: meta['chainId'],
      validFor: { pools: 1, maxDeviationBps: config['maxDeviationBps'], oracle: 'mock' },
      config: { maxAgeSeconds: config['maxAgeSeconds'], tickSpacing: config['tickSpacing'], hookFeeTiersPips: config['hookFeeTiersPips'] },
      tools: obj(meta['tools'], 'meta.tools'),
    },
    summary: { total: list.length, pass, fail: list.length - pass, verdict: pass === list.length ? 'PASS' : 'FAIL' },
    scenarios: list.map((s) => ({
      id: s['id'], title: s['title'], refs: s['refs'], description: s['description'], checks: s['checks'],
      receipts: (Array.isArray(s['receipts']) ? s['receipts'] : []).map((r: unknown) => {
        const o = obj(r, 'receipt');
        return { label: o['label'], status: o['status'], block: o['block'] };
      }),
      measurements: s['measurements'], limits: s['limits'], verdict: s['verdict'],
    })),
    disclaimer: e['disclaimer'],
  });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (input === undefined) {
    console.error('usage: node scripts/lab-snapshot.ts <evidence.json> [out.json]');
    process.exit(2);
  }
  const out = output ?? fileURLToPath(new URL('../public/lab-snapshot.json', import.meta.url));
  const snap = buildSnapshot(JSON.parse(readFileSync(input, 'utf8')));
  writeFileSync(out, `${JSON.stringify(snap, null, 2)}\n`);
  console.log(`lab snapshot: ${snap.scenarios.length} scenarios, ${snap.summary.verdict}, commit ${snap.meta.commit} -> ${out}`);
}
