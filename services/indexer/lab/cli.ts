/**
 * P6 G6 Security Lab entry point (called by script/local/p6_lab_run.sh or `npm run lab`).
 * Starts its OWN Anvil (devstack, free loopback port from --from-port), runs the scenarios one by one, writes ONE evidence
 * JSON outside git tracking, stops the Anvil it started (also on error and on SIGINT/SIGTERM).
 * Exit code: 0 every scenario PASS | 1 at least one scenario FAIL | 2 the Lab could not run (usage, no Anvil, bad output dir).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Evidence } from './evidence.ts';
import { runLab } from './run.ts';
import type { Scenario } from './kit.ts';
import { ALL } from './scenarios.ts';
import { startWorld, type World } from './world.ts';

const REPO = resolve(import.meta.dirname, '../../..');
export const exitCodeFor = (ev: Evidence): 0 | 1 => (ev.summary.verdict === 'PASS' ? 0 : 1);

const first = (cmd: string, args: string[]): string => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n')[0]?.trim() ?? 'unknown';
  } catch {
    return 'unavailable';
  }
};
const commit = (): string => {
  const head = first('git', ['-C', REPO, 'rev-parse', '--short', 'HEAD']);
  const dirty = first('git', ['-C', REPO, 'status', '--porcelain']) !== '';
  return dirty ? `${head}+uncommitted` : head;
};

/** An output dir inside the repo must be git-ignored (evidence is runtime output, never committed). */
function assertOutDir(out: string): void {
  const rel = relative(REPO, out);
  if (rel.startsWith('..') || rel === '') return; // outside the repo
  try {
    execFileSync('git', ['-C', REPO, 'check-ignore', '-q', join(rel, 'x.json')], { stdio: 'ignore' });
  } catch {
    throw new Error(`output dir ${out} is inside the repo and not git-ignored; refusing to write evidence there`);
  }
}

function parse(argv: string[]): { out: string; fromPort: number; only: string[] } {
  const o = { out: join(REPO, 'out-p6-lab'), fromPort: 8945, only: [] as string[] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--out' && v !== undefined) (o.out = resolve(v), i++);
    else if (a === '--from-port' && v !== undefined && /^\d+$/.test(v)) (o.fromPort = Number(v), i++);
    else if (a === '--only' && v !== undefined) (o.only = v.split(',').filter(Boolean), i++);
    else throw new Error(`usage: lab/cli.ts [--out DIR] [--from-port N] [--only L01,L02]  (bad argument: ${String(a)})`);
  }
  return o;
}

function table(ev: Evidence): string {
  const lines = ev.scenarios.map((s) => `  ${s.verdict}  ${s.id}  ${s.title}`);
  for (const s of ev.scenarios.filter((x) => x.verdict === 'FAIL')) {
    for (const c of s.checks.filter((x) => !x.ok)) lines.push(`      ${s.id} "${c.name}": expected ${JSON.stringify(c.expected)}, actual ${JSON.stringify(c.actual)}`);
    if (s.error !== undefined) lines.push(`      ${s.id} error: ${s.error}`);
  }
  return lines.join('\n');
}

/** `scenarios` is a parameter so a test can run the real CLI path with a planted failing scenario. */
export async function main(argv: string[], scenarios: Scenario[] = ALL): Promise<number> {
  let world: World | undefined;
  const stop = (): void => world?.stop();
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => (stop(), process.exit(sig === 'SIGINT' ? 130 : 143)));
  try {
    const o = parse(argv);
    const unknown = o.only.filter((id) => !scenarios.some((s) => s.id === id));
    if (unknown.length > 0) throw new Error(`unknown scenario id: ${unknown.join(', ')}`);
    assertOutDir(o.out);
    for (const tool of ['anvil', 'forge']) if (first(tool, ['--version']) === 'unavailable') throw new Error(`${tool} not found in PATH (install Foundry); the Lab starts its own Anvil`);
    const list = o.only.length === 0 ? scenarios : scenarios.filter((s) => o.only.includes(s.id));
    world = await startWorld(o.fromPort);
    const ev = await runLab(world, list, {
      commit: commit(), command: `node lab/cli.ts ${argv.join(' ')}`.trim(),
      tools: { anvil: first('anvil', ['--version']), forge: first('forge', ['--version']), node: process.version },
    });
    mkdirSync(o.out, { recursive: true });
    const file = join(o.out, `evidence-${ev.meta.startedAt.replace(/[:.]/g, '-')}.json`);
    const text = `${JSON.stringify(ev, null, 2)}\n`;
    writeFileSync(file, text);
    writeFileSync(join(o.out, 'latest.json'), text);
    console.log(`Security Lab: ${ev.summary.pass}/${ev.summary.total} scenarios PASS (TEST verdicts on one local fixture, not a safety proof)\n${table(ev)}\nevidence: ${file}`);
    return exitCodeFor(ev);
  } catch (e) {
    console.error(`Security Lab could not run: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  } finally {
    stop();
  }
}

if (import.meta.main) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
