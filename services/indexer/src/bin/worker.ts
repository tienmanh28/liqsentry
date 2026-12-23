/**
 * The indexer worker process: runs the loop until SIGTERM / SIGINT, then finishes the batch in hand (batches are
 * atomic, the checkpoint is where the last committed batch left it) and exits 0. An unexpected error exits 1.
 * One JSON line per pass on stdout (no secrets in it; a failed pass adds method / kind / httpStatus / rpcCode / blockNumber / detail, see error-detail.ts). Configuration: see env.ts, plus optional
 *   LIQSENTRY_INTERVAL_MS (2000) LIQSENTRY_MAX_RANGE (500) LIQSENTRY_MAX_LOG_RANGE (unlimited) LIQSENTRY_WINDOW (64)
 *   LIQSENTRY_MAX_ITERATIONS (unlimited; for tests)
 *   LIQSENTRY_NODE_BEHIND_POLLS (3: on chain 31337 only, this many polls in a row of "the node is behind us" = an Anvil revert)
 *   LIQSENTRY_RATE_LIMIT_RETRIES (4: see env.ts)
 *   LIQSENTRY_RPC_FALLBACK_URLS (none: see rpc-urls.ts): after a pass that failed because of the node, the next pass reads from the next node
 */
import { passEvent } from '../ingest/error-detail.ts';
import { runLoop } from '../ingest/loop.ts';
import { RpcPool } from '../ingest/rpc-pool.ts';
import { newWorkerState, runOnce } from '../ingest/worker.ts';
import { intEnv, openTools, UsageError } from './env.ts';

const out = (o: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), ...o }, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}\n`);
};

async function main(): Promise<number> {
  const env = process.env;
  const [intervalMs, maxRange, maxLogRange, window, maxIterations, regressPolls] = [
    intEnv(env, 'LIQSENTRY_INTERVAL_MS', 2000, 0, 3_600_000) as number, intEnv(env, 'LIQSENTRY_MAX_RANGE', undefined, 1, 100_000), intEnv(env, 'LIQSENTRY_MAX_LOG_RANGE', undefined, 1, 100_000),
    intEnv(env, 'LIQSENTRY_WINDOW', undefined, 1, 10_000), intEnv(env, 'LIQSENTRY_MAX_ITERATIONS', undefined, 1, 1_000_000_000),
    intEnv(env, 'LIQSENTRY_NODE_BEHIND_POLLS', undefined, 1, 1_000),
  ];
  const ac = new AbortController();
  const { cfg, rpcs, db } = await openTools(env, ac.signal);
  const nodes = new RpcPool(rpcs);
  const state = newWorkerState();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => { out({ event: 'signal', signal: sig }); ac.abort(); });
  out({ event: 'start', chainId: cfg.chainId, rpcNodes: nodes.size });
  try {
    const r = await runLoop({
      signal: ac.signal, intervalMs, ...(maxIterations === undefined ? {} : { maxIterations }),
      run: (signal) => runOnce({ cfg, rpc: nodes.current, db, signal, state, ...(regressPolls === undefined ? {} : { regressPolls }), ...(maxRange === undefined ? {} : { maxRange }), ...(maxLogRange === undefined ? {} : { maxLogRange }), ...(window === undefined ? {} : { window }) }),
      onResult: (x, i) => {
        out(passEvent(x, i));
        const moved = nodes.after(x);
        if (moved !== undefined) out({ event: 'rpc_switch', ...moved, of: nodes.size, because: x.errorClass });
      },
    });
    out({ event: 'stop', reason: r.stopped, iterations: r.iterations });
    return 0;
  } finally {
    await db.end().catch(() => undefined);
  }
}

main().then((code) => process.exit(code), (e: Error) => {
  out({ event: 'fatal', error: e.name, message: e.message });
  process.exit(e instanceof UsageError ? 2 : 1);
});
