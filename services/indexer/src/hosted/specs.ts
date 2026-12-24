/** The three commands of a hosted start, each with its own minimal environment (see plan.ts). Nothing is inherited from the supervisor. */
import { join } from 'node:path';
import { rpcFallbackEnv, type HostedPlan } from './plan.ts';
import type { ChildSpec } from './supervisor.ts';

const BIN = join(import.meta.dirname, '..', 'bin');
/**
 * Memory flags of the two children: Render free gives the whole container 512 MB. Measured on a local Anvil with the real start
 * (test/anvil/hosted.anvil.ts, evidence in ~/liqsentry-clean-checks/p7/p7-5/): without --max-semi-space-size the worker's RSS grew
 * from 130 MB to ~260 MB while catching up 5 000+ blocks (V8's young generation balloons on big JSON responses) and the three processes
 * peaked at 449 MB; with it the worker stays at ~135 MB and the total peaks at 324 MB (20 000 blocks behind), and the catch-up is faster.
 * MALLOC_ARENA_MAX=2 added only ~15 MB and is not used. --max-old-space-size makes a runaway heap a loud crash of one child
 * (the supervisor then restarts the service) instead of the platform killing the whole container.
 */
const FLAGS = ['--max-old-space-size=96', '--max-semi-space-size=2'] as const;
export const NODE_FLAGS = { worker: FLAGS, api: FLAGS } as const;

export function childSpecs(plan: HostedPlan, manifestPath: string, deploymentFile?: string): { init: ChildSpec; worker: ChildSpec; api: ChildSpec } {
  const node = process.execPath;
  const hash = plan.manifest['deploymentBlockHash'] as string;
  return {
    // init-namespace assembles the manifest itself from the same public file + hash
    init: {
      name: 'init', command: node, args: [join(BIN, 'init-namespace.ts'), ...(deploymentFile === undefined ? [] : ['--deployment-file', deploymentFile])],
      env: { ...plan.workerEnv, ...rpcFallbackEnv(plan), LIQSENTRY_DEPLOYMENT_BLOCK_HASH: hash },
    },
    worker: { name: 'worker', command: node, args: [...NODE_FLAGS.worker, join(BIN, 'worker.ts')], env: { ...plan.workerEnv, ...rpcFallbackEnv(plan), LIQSENTRY_MANIFEST: manifestPath } },
    api: { name: 'api', command: node, args: [...NODE_FLAGS.api, join(BIN, 'api.ts')], env: plan.apiEnv },
  };
}
