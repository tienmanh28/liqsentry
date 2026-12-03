/**
 * Runs several child processes in ONE container (the hosted service: API + worker) and keeps them honest:
 *  - each child gets exactly the environment its spec holds, nothing inherited (a child never sees another one's database url);
 *  - its stdout / stderr are forwarded line by line with a `[name] ` prefix;
 *  - the first child that exits (for any reason, even code 0: none of ours is meant to finish) takes the others down
 *    (SIGTERM, SIGKILL after graceMs) and the supervisor exits NON-ZERO, so the platform restarts the whole service instead of
 *    leaving half of it running behind a healthy-looking port;
 *  - SIGTERM / SIGINT to the supervisor are forwarded to every child; it exits 0 only when all of them stopped cleanly (exit 0, or
 *    ended by the signal it forwarded), 1 when one had to be killed or failed.
 * It never writes the environment or the command line of a child to a log.
 */
import { spawn, type ChildProcess } from 'node:child_process';

export type ChildSpec = { name: string; command: string; args: string[]; env: Record<string, string> };
export type SuperviseLog = (o: Record<string, unknown>) => void;
export type SignalSource = Pick<NodeJS.Process, 'on' | 'off'>;
export type SuperviseOptions = {
  children: ChildSpec[];
  /** how long a child gets after SIGTERM before SIGKILL (default 20 000; the platform's own limit must be longer) */
  graceMs?: number;
  log: SuperviseLog;
  /** where lines of a child go (default process.stdout) */
  sink?: (line: string) => void;
  signals?: SignalSource;
};

const FORWARDED = ['SIGTERM', 'SIGINT'] as const;
type Outcome = { code: number | null; signal: NodeJS.Signals | null };

function forwardLines(stream: NodeJS.ReadableStream | null, name: string, sink: (line: string) => void): void {
  if (stream === null) return;
  let pending = '';
  stream.on('data', (chunk: Buffer) => {
    pending += chunk.toString();
    for (let i = pending.indexOf('\n'); i >= 0; i = pending.indexOf('\n')) {
      sink(`[${name}] ${pending.slice(0, i)}`);
      pending = pending.slice(i + 1);
    }
  });
  stream.on('end', () => { if (pending !== '') sink(`[${name}] ${pending}`); });
}

export async function supervise(o: SuperviseOptions): Promise<number> {
  if (o.children.length === 0) return 0;
  const graceMs = o.graceMs ?? 20_000;
  const sink = o.sink ?? ((line: string) => { process.stdout.write(`${line}\n`); });
  const signals = o.signals ?? process;
  const live = new Map<string, { proc: ChildProcess; outcome: Promise<Outcome> }>();
  let stopping: 'signal' | 'child_exit' | undefined;
  let sentSignal: NodeJS.Signals | undefined;
  let killedByUs = false;
  let firstFailure: { name: string; outcome: Outcome } | undefined;
  let finished!: () => void;
  const allDone = new Promise<void>((r) => { finished = r; });

  const stopAll = (signal: NodeJS.Signals): void => {
    for (const { proc } of live.values()) if (proc.exitCode === null && proc.signalCode === null) proc.kill(signal);
    const timer = setTimeout(() => {
      for (const [name, { proc }] of live) {
        if (proc.exitCode === null && proc.signalCode === null) {
          killedByUs = true;
          o.log({ event: 'kill', child: name, afterMs: graceMs });
          proc.kill('SIGKILL');
        }
      }
    }, graceMs);
    timer.unref();
    void allDone.then(() => clearTimeout(timer));
  };

  const onSignal = (sig: NodeJS.Signals): void => {
    if (stopping !== undefined) return;
    stopping = 'signal';
    sentSignal = sig;
    o.log({ event: 'signal', signal: sig });
    stopAll(sig);
  };
  const handlers = FORWARDED.map((s) => [s, () => onSignal(s)] as const);
  for (const [s, h] of handlers) signals.on(s, h);

  for (const spec of o.children) {
    const proc = spawn(spec.command, spec.args, { env: spec.env, stdio: ['ignore', 'pipe', 'pipe'] });
    forwardLines(proc.stdout, spec.name, sink);
    forwardLines(proc.stderr, spec.name, sink);
    const outcome = new Promise<Outcome>((resolve) => {
      proc.once('error', () => resolve({ code: 1, signal: null }));
      proc.once('close', (code, signal) => resolve({ code, signal }));
    });
    live.set(spec.name, { proc, outcome });
    o.log({ event: 'child_start', child: spec.name, pid: proc.pid ?? null });
    void outcome.then((r) => {
      o.log({ event: 'child_exit', child: spec.name, code: r.code, signal: r.signal });
      const clean = r.code === 0 || (r.signal !== null && r.signal === sentSignal);
      if (stopping === undefined) {
        stopping = 'child_exit';
        firstFailure = { name: spec.name, outcome: r };
        stopAll('SIGTERM');
      } else if (!clean && firstFailure === undefined && stopping === 'signal') {
        firstFailure = { name: spec.name, outcome: r };
      }
      live.delete(spec.name);
      if (live.size === 0) finished();
    });
  }

  await allDone;
  for (const [s, h] of handlers) signals.off(s, h);
  if (stopping === 'child_exit' || killedByUs) return 1;
  return firstFailure === undefined ? 0 : 1;
}

/** Runs one command to completion with the same rules (prefix, exact environment); the exit code is the child's (a signal counts as 1). */
export async function runStage(spec: ChildSpec, o: { log: SuperviseLog; sink?: (line: string) => void; signals?: SignalSource; graceMs?: number }): Promise<{ code: number; interrupted: boolean }> {
  const sink = o.sink ?? ((line: string) => { process.stdout.write(`${line}\n`); });
  const signals = o.signals ?? process;
  const proc = spawn(spec.command, spec.args, { env: spec.env, stdio: ['ignore', 'pipe', 'pipe'] });
  forwardLines(proc.stdout, spec.name, sink);
  forwardLines(proc.stderr, spec.name, sink);
  let interrupted = false;
  let timer: NodeJS.Timeout | undefined;
  const handlers = FORWARDED.map((s) => [s, () => {
    if (interrupted) return;
    interrupted = true;
    o.log({ event: 'signal', signal: s, stage: spec.name });
    proc.kill(s);
    timer = setTimeout(() => proc.kill('SIGKILL'), o.graceMs ?? 20_000);
    timer.unref();
  }] as const);
  for (const [s, h] of handlers) signals.on(s, h);
  o.log({ event: 'stage_start', stage: spec.name, pid: proc.pid ?? null });
  const r = await new Promise<Outcome>((resolve) => {
    proc.once('error', () => resolve({ code: 1, signal: null }));
    proc.once('close', (code, signal) => resolve({ code, signal }));
  });
  if (timer !== undefined) clearTimeout(timer);
  for (const [s, h] of handlers) signals.off(s, h);
  o.log({ event: 'stage_exit', stage: spec.name, code: r.code, signal: r.signal });
  return { code: r.code ?? 1, interrupted };
}
