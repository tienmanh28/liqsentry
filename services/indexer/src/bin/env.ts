/**
 * Process configuration of the two command-line tools, from environment variables only (never a .env file read by
 * us, never printed: the database URL holds the password). Local Anvil first: chain 31337 unless told otherwise.
 *   LIQSENTRY_DATABASE_URL   postgres://indexer_writer:...@host:port/db   (required)
 *   LIQSENTRY_MANIFEST       path of the deployment manifest JSON           (required)
 *   LIQSENTRY_RPC_URL        overrides the manifest's rpcUrl                (optional)
 *   LIQSENTRY_RPC_FALLBACK_URLS  more nodes, used one at a time when the first fails (optional; rpc-urls.ts)
 *   LIQSENTRY_CHAIN_ID       default 31337
 *   LIQSENTRY_RATE_LIMIT_RETRIES  extra tries after "rate limited" (HTTP 429 etc.), default 4, 0..20
 *   LIQSENTRY_DB_TLS         off (default) | verify: TLS with certificate and host name checked (src/db/tls.ts)
 */
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { parseManifest, type IndexerConfig } from '../ingest/config.ts';
import { RpcClient } from '../ingest/rpc.ts';
import { MAX_TRUSTED_PROXY_HOPS } from '../api/client-ip.ts';
import { resolveDbSsl } from '../db/tls.ts';
import { FALLBACK_VAR, parseRpcFallbacks } from './rpc-urls.ts';
import { DbConnectError, UsageError } from './usage-error.ts';

export { UsageError };
type Env = Record<string, string | undefined>;

const need = (env: Env, name: string): string => env[name] ?? ((): never => { throw new UsageError(`${name} is required`); })();
export function intEnv(env: Env, name: string, dflt: number | undefined, min: number, max: number): number | undefined {
  const v = env[name];
  if (v === undefined || v === '') return dflt;
  const n = Number(v);
  if (!/^[0-9]+$/.test(v) || n < min || n > max) throw new UsageError(`${name}: integer in [${min}, ${max}] expected`);
  return n;
}

/** The one browser origin the read API's CORS allows. Default = the web dev server's address (apps/web: 5317 dev, 5318 preview). */
export const DEFAULT_API_ORIGIN = 'http://127.0.0.1:5317';
export function resolveApiOrigin(env: Env): string {
  const origin = env['LIQSENTRY_API_ORIGIN'] ?? DEFAULT_API_ORIGIN;
  if (!/^https?:\/\/[A-Za-z0-9.[\]:-]+$/.test(origin)) throw new UsageError(`LIQSENTRY_API_ORIGIN: an origin like ${DEFAULT_API_ORIGIN} expected`);
  return origin;
}

/** LIQSENTRY_TRUSTED_PROXY_HOPS (P7-1): how many reverse proxies in front of the read API append to X-Forwarded-For. Default 0 = the TCP peer. */
export const resolveTrustedProxyHops = (env: Env): number => intEnv(env, 'LIQSENTRY_TRUSTED_PROXY_HOPS', 0, 0, MAX_TRUSTED_PROXY_HOPS) as number;

/** `rpcs`: LIQSENTRY_RPC_URL (or the manifest's url) first, then the fallbacks; `rpc` is the first of them. */
export type Tools = { cfg: IndexerConfig; rpc: RpcClient; rpcs: RpcClient[]; db: Client };
export async function openTools(env: Env = process.env, signal?: AbortSignal): Promise<Tools> {
  const databaseUrl = need(env, 'LIQSENTRY_DATABASE_URL');
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(need(env, 'LIQSENTRY_MANIFEST'), 'utf8'));
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(`LIQSENTRY_MANIFEST: cannot read a JSON file (${(e as Error).name})`);
  }
  const cfg = parseManifest(raw, { expectedChainId: intEnv(env, 'LIQSENTRY_CHAIN_ID', 31337, 1, 2 ** 31 - 1) as number });
  const rateLimitRetries = intEnv(env, 'LIQSENTRY_RATE_LIMIT_RETRIES', undefined, 0, 20);
  const client = (url: string): RpcClient => new RpcClient({ url, ...(signal === undefined ? {} : { signal }), ...(rateLimitRetries === undefined ? {} : { rateLimitRetries }) });
  const primary = env['LIQSENTRY_RPC_URL'] ?? cfg.rpcUrl;
  const rpc = client(primary);
  const rpcs = [rpc, ...parseRpcFallbacks(env[FALLBACK_VAR], primary).map(client)];
  const ssl = resolveDbSsl(env, 'LIQSENTRY_DATABASE_URL', databaseUrl); // LIQSENTRY_DB_TLS: off (default) | verify
  const db = new Client({ connectionString: databaseUrl, application_name: 'liqsentry-indexer', ssl });
  await db.connect().catch((e: Error) => { throw new DbConnectError(`database: cannot connect (${e.name})`); });
  return { cfg, rpc, rpcs, db };
}
