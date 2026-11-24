/**
 * Operator tool: retire the live namespace of the chain and start a new one (see ingest/retire.ts).
 *   retire-namespace --confirm [--reason <a-z0-9_>] [--no-ingest] [--even-if-healthy]
 * Without --confirm it only says what it would do and touches nothing (not even the database).
 * After retiring it runs one ingest pass from the deployment block, unless --no-ingest (the worker will do it).
 * Only a namespace that needs it is retired (RESYNC_REQUIRED, or another deployment than the manifest = namespace_conflict);
 * a healthy one is refused (exit 2) unless --even-if-healthy.
 * Exit codes: 0 done, 2 usage / not confirmed / nothing to retire, 3 chain lock held (try again), 1 anything else.
 */
import { verifyChain } from '../ingest/config.ts';
import { REASON, retireAndReopen, RetireError } from '../ingest/retire.ts';
import { runOnce } from '../ingest/worker.ts';
import { openTools, UsageError } from './env.ts';

const out = (o: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(o, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}\n`);

async function main(argv: string[]): Promise<number> {
  const known = new Set(['--confirm', '--no-ingest', '--reason', '--even-if-healthy']);
  const bad = argv.filter((a, i) => a.startsWith('--') && !known.has(a) && argv[i - 1] !== '--reason');
  if (bad.length > 0) throw new UsageError(`unknown option ${bad[0]}`);
  const at = argv.indexOf('--reason');
  const reason = at < 0 ? 'operator_resync' : (argv[at + 1] ?? '');
  if (!REASON.test(reason)) throw new UsageError('--reason: 1-64 characters of a-z, 0-9, _');
  if (!argv.includes('--confirm')) {
    out({ done: false, why: 'not confirmed', would: 'mark the live namespace of the chain retired (nothing is deleted), open a new one for the manifest and ingest again from the deployment block', rerun: 'add --confirm' });
    return 2;
  }
  const { cfg, rpc, db } = await openTools();
  try {
    const { codeDigests } = await verifyChain(rpc, cfg);
    const r = await retireAndReopen(db, cfg, codeDigests, reason, { evenIfHealthy: argv.includes('--even-if-healthy') });
    out({ done: true, retiredNamespaces: r.retired, newNamespace: r.opened, reason });
    if (!argv.includes('--no-ingest')) {
      const p = await runOnce({ cfg, rpc, db });
      out({ ingest: p.status, errorClass: p.errorClass, caughtUp: p.caughtUp, indexedHeight: p.indexedHeight, batches: p.batches });
    }
    return 0;
  } finally {
    await db.end().catch(() => undefined);
  }
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => {
  out({ done: false, error: e.name, message: e.message });
  process.exit(e instanceof UsageError || (e instanceof RetireError && e.code === 'not_needed') ? 2 : e instanceof RetireError && e.code === 'lock_held' ? 3 : 1);
});
