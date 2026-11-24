/**
 * The worker loop: pass, pause, pass, ... until a signal or an iteration limit (tests). Each pass is one `runOnce`
 * from the stored checkpoint, so a block is never skipped: whatever one pass did not reach, the next one reads.
 * The checkpoint is moved only by the store, never by this loop, and never after an error.
 *  - pass reached the head           -> pause `intervalMs`;
 *  - pass stopped at its batch limit -> no pause (more to read);
 *  - DEGRADED / LOCK_HELD / BLOCKED_CONFIG / RESYNC_REQUIRED
 *                                    -> backoff: `backoffMs`, doubled per consecutive bad pass, capped at
 *                                       `maxBackoffMs`, reset by a good pass. (RESYNC_REQUIRED and BLOCKED_CONFIG keep
 *                                       being polled: once the operator retires the namespace or fixes the config the
 *                                       next pass simply works, no restart.)
 *  - an unexpected error (not one the worker names: e.g. the database connection is gone) ends the loop by throwing;
 *    the process exits non-zero and its supervisor restarts it.
 * A signal is honoured at once while pausing, and between batches while a pass runs (the pass gets the signal).
 */
import type { RunResult } from './worker.ts';

export type LoopResult = { iterations: number; stopped: 'signal' | 'max_iterations'; last: RunResult | undefined };
export type LoopOptions = {
  run: (signal: AbortSignal) => Promise<RunResult>;
  signal: AbortSignal;
  /** pause after a pass that reached the head */
  intervalMs: number;
  backoffMs?: number;
  maxBackoffMs?: number;
  /** stop after this many passes (tests); default: until the signal */
  maxIterations?: number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  onResult?: (r: RunResult, iteration: number) => void | Promise<void>;
};

/** Resolves after `ms`, or at once when the signal fires (or is already set). Leaves no listener or timer behind. */
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

export async function runLoop(o: LoopOptions): Promise<LoopResult> {
  const sleep = o.sleep ?? abortableSleep;
  const [base, cap] = [o.backoffMs ?? 1000, o.maxBackoffMs ?? 30_000];
  let iterations = 0, trouble = 0;
  let last: RunResult | undefined;
  while (!o.signal.aborted && (o.maxIterations === undefined || iterations < o.maxIterations)) {
    last = await o.run(o.signal);
    iterations++;
    await o.onResult?.(last, iterations);
    if (o.signal.aborted || (o.maxIterations !== undefined && iterations >= o.maxIterations)) break;
    if (last.status === 'SYNCING') {
      trouble = 0;
      await sleep(last.caughtUp ? o.intervalMs : 0, o.signal);
    } else {
      await sleep(Math.min(base * 2 ** trouble, cap), o.signal);
      trouble++;
    }
  }
  return { iterations, stopped: o.signal.aborted ? 'signal' : 'max_iterations', last };
}
