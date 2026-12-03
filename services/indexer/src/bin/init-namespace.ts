/**
 * Operator tool (P7-5): create or confirm the live namespace of the hosted deployment, without ingesting a block (see ingest/init.ts).
 * Idempotent; refuses (exit 2) when another deployment is already live on the chain; never retires anything.
 *   LIQSENTRY_DATABASE_URL            postgres://indexer_writer:...@host:port/db          (required; the DIRECT endpoint, not a pooler)
 *   LIQSENTRY_RPC_URL                 https node url of the chain                         (required)
 *   LIQSENTRY_DEPLOYMENT_BLOCK_HASH   0x + 64 hex, the hash of the deployment start block (required)
 *   LIQSENTRY_DB_TLS                  verify (default here) | off (loopback database only)
 *   --deployment-file <path>          another public deployment file (tests); default services/indexer/deployments/sepolia.json
 * One JSON line on stdout; the urls and the password are never printed.
 * Exit codes: 0 namespace ready, 2 configuration / usage / refused (another deployment, differing stored configuration), 3 chain lock held (try again),
 * 1 anything else, including a database that does not accept the connection (a sleeping Neon database wakes up: the caller retries, it is not a refusal).
 */
import { ConfigError } from '../ingest/config.ts';
import { InitError, initNamespace } from '../ingest/init.ts';
import { RpcError } from '../ingest/rpc.ts';
import { readPublicDeployment, planStore } from '../hosted/plan.ts';
import { writeTempManifest } from '../hosted/manifest-file.ts';
import { openTools, UsageError } from './env.ts';
import { DbConnectError } from './usage-error.ts';

const out = (o: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(o, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}\n`);

async function main(argv: string[]): Promise<number> {
  const at = argv.indexOf('--deployment-file');
  const bad = argv.filter((a, i) => (a.startsWith('--') && a !== '--deployment-file') || (!a.startsWith('--') && argv[i - 1] !== '--deployment-file'));
  if (bad.length > 0 || (at >= 0 && argv[at + 1] === undefined)) throw new UsageError('usage: init-namespace [--deployment-file <path>]');
  const plan = planStore(process.env, readPublicDeployment(at >= 0 ? (argv[at + 1] as string) : undefined));
  const manifest = writeTempManifest(plan.manifest);
  try {
    const { cfg, rpc, db } = await openTools({ ...plan.workerEnv, LIQSENTRY_MANIFEST: manifest.path });
    try {
      const r = await initNamespace(db, rpc, cfg);
      out({ done: true, event: 'namespace_ready', chainId: cfg.chainId, ns: r.ns, created: r.created, status: r.status, indexedHeight: r.indexedHeight, head: r.head, deploymentBlock: cfg.deploymentBlock });
      return 0;
    } finally {
      await db.end().catch(() => undefined);
    }
  } finally {
    manifest.cleanup();
  }
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => {
  // ConfigError messages are ours (addresses, block numbers); an RPC or database error is named, never described (it may carry a url)
  const message = e instanceof UsageError || e instanceof ConfigError || e instanceof InitError ? e.message : 'failed';
  out({ done: false, error: e.name, ...(e instanceof ConfigError ? { code: e.code } : {}), ...(e instanceof RpcError ? { kind: e.kind } : {}), message });
  process.exit(e instanceof DbConnectError ? 1 : e instanceof UsageError || e instanceof ConfigError ? 2 : e instanceof InitError && e.code === 'lock_held' ? 3 : 1);
});
