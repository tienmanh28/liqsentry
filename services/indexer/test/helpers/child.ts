/** Run one of src/bin/*.ts as a real child process with a controlled environment; collect its JSON lines. */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SERVICE_ROOT } from './db-fixture.ts';

export type Line = Record<string, unknown>;
export type Child = {
  proc: ChildProcess; lines: Line[]; output: () => string;
  exited: Promise<{ code: number | null; signal: string | null }>;
  waitFor: (pred: (l: Line) => boolean, ms?: number) => Promise<Line>;
};

export function runBin(script: 'worker.ts' | 'retire-namespace.ts' | 'api.ts' | 'hosted.ts' | 'init-namespace.ts', args: string[], env: Record<string, string>): Child {
  // nothing from our own environment except PATH: the child sees exactly what the test gives it
  const proc = spawn(process.execPath, [join(SERVICE_ROOT, 'src/bin', script), ...args], { env: { PATH: process.env['PATH'] ?? '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const lines: Line[] = [];
  let raw = '', pending = '';
  const feed = (chunk: Buffer) => {
    raw += chunk.toString();
    pending += chunk.toString();
    for (let i = pending.indexOf('\n'); i >= 0; i = pending.indexOf('\n')) {
      const l = pending.slice(0, i);
      pending = pending.slice(i + 1);
      try { lines.push(JSON.parse(l) as Line); } catch { /* a warning line, not ours */ }
    }
  };
  proc.stdout?.on('data', feed);
  proc.stderr?.on('data', (c: Buffer) => { raw += c.toString(); });
  const exited = new Promise<{ code: number | null; signal: string | null }>((ok) => proc.on('exit', (code, signal) => ok({ code, signal })));
  const waitFor = async (pred: (l: Line) => boolean, ms = 30_000): Promise<Line> => {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 25))) {
      const hit = lines.find(pred);
      if (hit !== undefined) return hit;
    }
    throw new Error(`timeout waiting for a line; output so far:\n${raw.slice(-1500)}`);
  };
  return { proc, lines, output: () => raw, exited, waitFor };
}

/** Exit within `ms` or fail (and kill it). */
export async function exitsWithin(c: Child, ms: number): Promise<{ code: number | null; signal: string | null }> {
  const t = new Promise<never>((_, no) => setTimeout(() => { c.proc.kill('SIGKILL'); no(new Error(`did not exit within ${ms} ms; output:\n${c.output().slice(-1500)}`)); }, ms).unref());
  return Promise.race([c.exited, t]);
}

/** The manifest the bin tools read, in a throwaway directory. */
export function writeManifest(manifest: unknown): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'p6-manifest-'));
  const path = join(dir, 'deployment.json');
  writeFileSync(path, JSON.stringify(manifest));
  return { path, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
