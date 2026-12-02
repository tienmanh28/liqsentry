/**
 * The read-only API process: reads the indexer database as the api_reader role (VIEWs only), never calls an RPC node and holds no key.
 * Runs until SIGTERM / SIGINT, then stops accepting, lets requests in flight finish (2 s) and exits 0. One JSON line per event on
 * stdout (never the database URL: it holds the password). Configuration from the environment only:
 *   LIQSENTRY_API_DATABASE_URL        postgres://api_reader:...@host:port/db                (required)
 *   LIQSENTRY_CHAIN_ID                default 31337
 *   LIQSENTRY_API_HOST / _PORT        default 127.0.0.1 / 8787 (port 0 = any free port)
 *   LIQSENTRY_API_ORIGIN              the one browser origin allowed by CORS, default http://127.0.0.1:5317 (web dev; preview is 5318)
 *   LIQSENTRY_API_CONFIRMATIONS       indexing delay C the worker is run with, default 0 (Anvil)
 *   LIQSENTRY_WINDOW                  reorg window W shown by /v1/sync, default 64 (use the worker's value)
 *   LIQSENTRY_API_STALE_AFTER_S       a worker silent for longer than this is reported STALE, default 60
 *   LIQSENTRY_API_RATE_PER_MIN / _BURST   per-client token bucket, default 60 / 10
 *   LIQSENTRY_TRUSTED_PROXY_HOPS      reverse proxies in front that append to X-Forwarded-For, default 0 (client = TCP peer), 0..10;
 *                                     N > 0: client = N-th entry from the right (see src/api/client-ip.ts). Set it ONLY behind exactly N such proxies
 *   LIQSENTRY_API_POOL_SIZE           database connections, default 5
 *   LIQSENTRY_API_STATEMENT_TIMEOUT_MS  default 3000
 */
import { ApiDb } from '../api/db.ts';
import { createApiServer, stopServer } from '../api/http.ts';
import { TokenBuckets } from '../api/ratelimit.ts';
import { handleApi } from '../api/router.ts';
import { resolveDbSsl } from '../db/tls.ts';
import { intEnv, resolveApiOrigin, resolveTrustedProxyHops, UsageError } from './env.ts';

const out = (o: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), ...o })}\n`);
};

async function main(): Promise<number> {
  const env = process.env;
  const url = env['LIQSENTRY_API_DATABASE_URL'];
  if (url === undefined || url === '') throw new UsageError('LIQSENTRY_API_DATABASE_URL is required');
  const origin = resolveApiOrigin(env);
  const trustedProxyHops = resolveTrustedProxyHops(env);
  const n = (name: string, d: number, min: number, max: number): number => intEnv(env, name, d, min, max) as number;
  const chainId = BigInt(n('LIQSENTRY_CHAIN_ID', 31337, 1, 2 ** 31 - 1));
  const confirmations = BigInt(n('LIQSENTRY_API_CONFIRMATIONS', 0, 0, 10_000));
  const windowW = n('LIQSENTRY_WINDOW', 64, 1, 10_000);
  const db = ApiDb.open({
    url, ssl: resolveDbSsl(env, 'LIQSENTRY_API_DATABASE_URL', url), chainId, confirmations, staleAfterS: n('LIQSENTRY_API_STALE_AFTER_S', 60, 1, 86_400), statementTimeoutMs: n('LIQSENTRY_API_STATEMENT_TIMEOUT_MS', 3_000, 100, 60_000),
    connectTimeoutMs: 3_000, poolSize: n('LIQSENTRY_API_POOL_SIZE', 5, 1, 50),
  });
  const limiter = new TokenBuckets({ burst: n('LIQSENTRY_API_BURST', 10, 1, 1_000), perMinute: n('LIQSENTRY_API_RATE_PER_MIN', 60, 1, 100_000) });
  // a failing query is logged by class only: the message of a database error can hold SQL text
  const cfg = { windowW, confirmations, onInternal: (e: unknown): void => out({ event: 'internal_error', error: e instanceof Error ? e.name : 'unknown' }) };
  const server = createApiServer({ handle: (path, query, id) => handleApi(db, cfg, path, query, id), limiter, allowOrigin: origin, trustedProxyHops });
  const host = env['LIQSENTRY_API_HOST'] ?? '127.0.0.1';
  const port = n('LIQSENTRY_API_PORT', 8787, 0, 65_535);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const addr = server.address();
  out({ event: 'start', host, port: typeof addr === 'object' && addr !== null ? addr.port : port, chainId: chainId.toString(), trustedProxyHops, database: (await db.ping()) ? 'up' : 'down' });
  await new Promise<void>((resolve) => {
    for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => { out({ event: 'signal', signal: sig }); resolve(); });
  });
  await stopServer(server, 2_000);
  await db.close().catch(() => undefined);
  out({ event: 'stop' });
  return 0;
}

main().then((code) => process.exit(code), (e: Error) => {
  out({ event: 'fatal', error: e.name, message: e instanceof UsageError ? e.message : 'startup failed' });
  process.exit(e instanceof UsageError ? 2 : 1);
});
