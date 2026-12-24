/**
 * How the hosted launcher retries init-namespace (P7-6a). init-namespace exits 3 when ANOTHER worker pass holds the chain lock:
 * during a deploy the old container keeps indexing until the platform stops it, so the new one may find the lock taken for a
 * while. That case alone is waited out, with a growing pause (first pause = the stage delay, doubled each time, at most
 * LOCK_BACKOFF_CAP_MS) for LOCK_WAIT_BUDGET_MS in all. The lock is never taken in another way nor released for someone else:
 * this only asks again later.
 * init-namespace exits 4 when NO RPC node answered (P7-E1). Asking again here would only keep the port closed: the launcher goes on, the API
 * serves what is stored and says how old it is, and the worker, which checks the chain and opens the namespace itself in every pass, keeps
 * asking the nodes in turn. Until 24/12/2026 a rate-limited node meant no API at all.
 * Every other failure keeps the earlier rule: INIT_TRIES tries in all, `delayMs` apart; exit 2 (refused) stops at once.
 */
export const INIT_TRIES = 3;
/** init-namespace's exit code for "a worker pass holds the chain lock; try again" (src/bin/init-namespace.ts) */
export const LOCK_HELD_EXIT = 3;
/** init-namespace's exit code for "no RPC node answered" */
export const RPC_DOWN_EXIT = 4;
export const LOCK_WAIT_BUDGET_MS = 300_000;
export const LOCK_BACKOFF_CAP_MS = 30_000;
/** first pause after a held lock when the stage delay is 0 (a pause of 0 would never use up the budget) */
const LOCK_BACKOFF_MIN_MS = 1_000;

export type InitAttempt = { code: number; interrupted: boolean };
export type InitRetryOptions = {
  /** one run of init-namespace */
  run: () => Promise<InitAttempt>;
  log: (o: Record<string, unknown>) => void;
  /** pause between tries after any failure other than a held lock; also the first pause after a held lock */
  delayMs: number;
  sleep?: (ms: number) => Promise<void>;
  lockBudgetMs?: number;
  lockCapMs?: number;
};
/** 'ready': go on; 'rpc_down': go on too, without the early check; 'interrupted': a stop signal came (exit 0); 'refused': exit 2; 'failed': exit 1 (as before) */
export type InitRetryResult = 'ready' | 'rpc_down' | 'interrupted' | 'refused' | 'failed';

/** pause before lock try number `n` (1 = first pause): delay * 2^(n-1), at most the cap */
export function lockBackoffMs(n: number, delayMs: number, capMs = LOCK_BACKOFF_CAP_MS): number {
  const base = Math.max(delayMs, LOCK_BACKOFF_MIN_MS);
  return Math.min(capMs, base * 2 ** Math.min(n - 1, 30));
}

export async function initWithRetry(o: InitRetryOptions): Promise<InitRetryResult> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const budget = o.lockBudgetMs ?? LOCK_WAIT_BUDGET_MS, cap = o.lockCapMs ?? LOCK_BACKOFF_CAP_MS;
  let otherFailures = 0, lockPauses = 0, waitedMs = 0;
  for (let attempt = 1; ; attempt++) {
    const r = await o.run();
    if (r.interrupted) return 'interrupted';
    if (r.code === 0) return 'ready';
    if (r.code === 2) {
      o.log({ event: 'init_refused' });
      return 'refused';
    }
    if (r.code === RPC_DOWN_EXIT) {
      o.log({ event: 'init_skipped', reason: 'rpc_unavailable', attempts: attempt, message: 'no RPC node answered; starting anyway: the API serves the stored data and the worker keeps trying' });
      return 'rpc_down';
    }
    let inMs: number;
    if (r.code === LOCK_HELD_EXIT) {
      if (waitedMs >= budget) {
        o.log({ event: 'init_failed', attempts: attempt, reason: 'lock_held', waitedMs, message: `another worker pass still holds the chain lock after ${Math.round(waitedMs / 1000)} s of waiting; gave up (the lock was left alone)` });
        return 'failed';
      }
      inMs = Math.min(lockBackoffMs(++lockPauses, o.delayMs, cap), budget - waitedMs);
    } else {
      if (++otherFailures >= INIT_TRIES) {
        o.log({ event: 'init_failed', attempts: attempt });
        return 'failed';
      }
      inMs = o.delayMs;
    }
    o.log({ event: 'init_retry', attempt, inMs, ...(r.code === LOCK_HELD_EXIT ? { reason: 'lock_held' } : {}), waitedMs });
    await sleep(inMs);
    waitedMs += inMs;
  }
}
