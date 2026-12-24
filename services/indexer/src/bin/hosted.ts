/**
 * The ONE start command of the hosted service (Render free web service: no background worker is free, so the API and the worker
 * run side by side in the same container). See src/hosted/plan.ts for the environment it needs and why, src/hosted/supervisor.ts
 * for how the processes are kept together.
 *
 *   1. plan: read the public deployment file + environment, fail (exit 2) before starting anything if something is wrong;
 *   2. init-namespace: verify the chain and open (or confirm) the namespace; retried (3 tries, 5 s apart) unless it was refused (exit 2);
 *      while another worker pass holds the chain lock (init exit 3, e.g. the old container during a deploy) it is asked again with a
 *      growing pause (5 s doubling, at most 30 s) for about 5 minutes in all, see src/hosted/init-retry.ts; when no RPC node answers
 *      (init exit 4) step 3 starts anyway, so an RPC outage never takes the API down with it;
 *   3. start `worker` (indexer_writer + RPC) and `api` (api_reader, listens on 0.0.0.0:$PORT) with a minimal environment each.
 * SIGTERM / SIGINT stop both and exit 0; if one dies the other is stopped and this exits non-zero (the platform restarts the service).
 * Options (tests): --deployment-file <path>, --stage-delay-ms <n> (pause between init tries).
 * Exit codes: 0 clean stop, 2 configuration / refused, 1 anything else.
 */
import { planHosted, readPublicDeployment } from '../hosted/plan.ts';
import { initWithRetry } from '../hosted/init-retry.ts';
import { writeTempManifest } from '../hosted/manifest-file.ts';
import { childSpecs } from '../hosted/specs.ts';
import { runStage, supervise } from '../hosted/supervisor.ts';
import { UsageError } from './usage-error.ts';

const out = (o: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), proc: 'hosted', ...o })}\n`);
};
async function main(argv: string[]): Promise<number> {
  const flag = (name: string): string | undefined => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const known = new Set(['--deployment-file', '--stage-delay-ms']);
  if (argv.some((a, i) => (a.startsWith('--') ? !known.has(a) : !known.has(argv[i - 1] ?? '')))) throw new UsageError('usage: hosted [--deployment-file <path>] [--stage-delay-ms <n>]');
  const delay = flag('--stage-delay-ms') === undefined ? 5_000 : Number(flag('--stage-delay-ms'));
  if (!Number.isInteger(delay) || delay < 0 || delay > 60_000) throw new UsageError('--stage-delay-ms: integer in [0, 60000] expected');
  const deploymentFile = flag('--deployment-file');
  const plan = planHosted(process.env, readPublicDeployment(deploymentFile));
  const manifest = writeTempManifest(plan.manifest);
  try {
    const specs = childSpecs(plan, manifest.path, deploymentFile);
    out({ event: 'plan', chainId: plan.chainId, port: plan.port, tls: plan.tls, rpcNodes: 1 + plan.rpcFallbacks.length, intervalMs: plan.workerEnv['LIQSENTRY_INTERVAL_MS'], trustedProxyHops: plan.apiEnv['LIQSENTRY_TRUSTED_PROXY_HOPS'] });
    const init = await initWithRetry({ run: () => runStage(specs.init, { log: out }), log: out, delayMs: delay });
    if (init === 'interrupted') return 0;
    if (init === 'refused') return 2;
    if (init === 'failed') return 1;
    return await supervise({ children: [specs.worker, specs.api], log: out });
  } finally {
    manifest.cleanup();
  }
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => {
  out({ event: 'fatal', error: e.name, message: e instanceof UsageError ? e.message : 'startup failed' });
  process.exit(e instanceof UsageError ? 2 : 1);
});
