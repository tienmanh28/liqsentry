/**
 * What a HOSTED run (P7-5: one container, API + worker, a real public testnet) is made of, decided from the environment ONLY and
 * checked before anything starts. Nothing here connects anywhere; every failure is a UsageError (exit 2) whose message names the
 * variable, never its value (the database URLs hold passwords, the RPC URL may hold a key).
 *
 * Public part: services/indexer/deployments/sepolia.json (addresses, start block; no hash, no RPC, no key). The one value that
 * cannot live in the repository, the hash of the start block (the hygiene scan bans 64-hex strings in the source tree), comes from
 * LIQSENTRY_DEPLOYMENT_BLOCK_HASH; the manifest the unchanged parseManifest/verifyChain read is assembled here at start-up, and
 * verifyChain then compares that hash with the real chain, so a wrong value stops the run instead of indexing another chain.
 *
 * Least privilege is part of the plan: the worker gets the WRITER url + the RPC url, the API gets the READER url, neither sees the
 * other's. The two urls must belong to indexer_writer and api_reader respectively (a swapped pair would give the API write rights).
 * Transport security can be switched off only towards loopback (local tests): a hosted database needs LIQSENTRY_DB_TLS=verify
 * (the default here) and a hosted RPC needs https.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_TRUSTED_PROXY_HOPS } from '../api/client-ip.ts';
import { FALLBACK_VAR, hostedRpcFallbacks, isLoopbackHost, NO_FALLBACK } from '../bin/rpc-urls.ts';
import { UsageError } from '../bin/usage-error.ts';

type Env = Record<string, string | undefined>;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const SEPOLIA_CHAIN_ID = 11155111;
export const DEFAULT_DEPLOYMENT_FILE = join(import.meta.dirname, '..', '..', 'deployments', 'sepolia.json');
/** a name that can never resolve (RFC 2606): the real RPC url is LIQSENTRY_RPC_URL, never a file */
export const PLACEHOLDER_RPC_URL = 'https://rpc.invalid/';
export const WRITER_ROLE = 'indexer_writer';
export const READER_ROLE = 'api_reader';
/** Sepolia produces a block every 12 s: polling faster only spends the public RPC and keeps the database awake */
export const HOSTED_INTERVAL_MS = '12000';
export const DEFAULT_PORT = 10000;

function url(env: Env, name: string, protocols: string[]): URL {
  const v = env[name];
  if (v === undefined || v === '') throw new UsageError(`${name} is required`);
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new UsageError(`${name}: not a valid URL (special characters in a password must be percent-encoded)`);
  }
  if (!protocols.includes(u.protocol)) throw new UsageError(`${name}: ${protocols.join(' or ')} expected`);
  return u;
}

export type DbTarget = { url: string; host: string; user: string };
function dbTarget(env: Env, name: string, role: string): DbTarget {
  const u = url(env, name, ['postgres:', 'postgresql:']);
  let user = '';
  try {
    user = decodeURIComponent(u.username);
  } catch { /* stays empty: refused below */ }
  if (user !== role) throw new UsageError(`${name}: the user of this URL must be the role ${role}`);
  return { url: env[name] as string, host: u.hostname, user: role };
}

/** the browser origin of the web app: https, a real host name, nothing else (no path, port, userinfo, query, localhost, IP literal) */
export function hostedApiOrigin(env: Env): string {
  const v = env['LIQSENTRY_API_ORIGIN'];
  if (v === undefined || v === '') throw new UsageError('LIQSENTRY_API_ORIGIN is required (the one https origin of the web app; there is no default when hosted)');
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new UsageError('LIQSENTRY_API_ORIGIN: an origin like https://name.pages.dev expected');
  }
  const looksLikeIp = /^[0-9.]+$/.test(u.hostname) || u.hostname.includes(':');
  if (u.protocol !== 'https:' || u.origin !== v || !u.hostname.includes('.') || looksLikeIp || isLoopbackHost(u.hostname)) {
    throw new UsageError('LIQSENTRY_API_ORIGIN: an https origin with a host name and nothing else (no path, no trailing slash, no localhost or IP) expected');
  }
  return v;
}

export type PublicDeployment = Record<string, unknown> & { chainId: number; deploymentBlock: string };

/** The public file. It must not hold what only the environment may supply. */
export function readPublicDeployment(file: string = DEFAULT_DEPLOYMENT_FILE): PublicDeployment {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new UsageError('deployment file: cannot read a JSON file');
  }
  if (!isObj(raw)) throw new UsageError('deployment file: a JSON object expected');
  for (const forbidden of ['rpcUrl', 'deploymentBlockHash']) {
    if (forbidden in raw) throw new UsageError(`deployment file: must not hold ${forbidden} (it comes from the environment)`);
  }
  const chainId = raw['chainId'];
  if (typeof chainId !== 'number' || !Number.isInteger(chainId) || chainId < 1) throw new UsageError('deployment file: chainId must be a positive integer');
  if (chainId === 1) throw new UsageError('deployment file: chainId 1 (mainnet) is refused: hosted mode is for test networks');
  if (typeof raw['deploymentBlock'] !== 'string' || !/^[0-9]{1,15}$/.test(raw['deploymentBlock'])) throw new UsageError('deployment file: deploymentBlock must be a decimal string');
  return raw as PublicDeployment;
}

/** The raw manifest parseManifest reads: the public file plus the hash and a placeholder RPC (the worker is given the real one separately). */
export function buildHostedManifest(pub: PublicDeployment, env: Env): Record<string, unknown> {
  for (const forbidden of ['rpcUrl', 'deploymentBlockHash']) {
    if (forbidden in pub) throw new UsageError(`deployment file: must not hold ${forbidden} (it comes from the environment)`);
  }
  const hash = env['LIQSENTRY_DEPLOYMENT_BLOCK_HASH'];
  if (hash === undefined || hash === '') throw new UsageError('LIQSENTRY_DEPLOYMENT_BLOCK_HASH is required (the hash of the deployment start block: 0x + 64 hex)');
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new UsageError('LIQSENTRY_DEPLOYMENT_BLOCK_HASH: 0x followed by 64 hex characters expected');
  return { ...pub, rpcUrl: PLACEHOLDER_RPC_URL, deploymentBlockHash: hash };
}

export type StorePlan = {
  chainId: number;
  manifest: Record<string, unknown>;
  writer: DbTarget;
  tls: 'verify' | 'off';
  /** environment of the worker (and of init-namespace), without the manifest path and the fallback nodes: the caller adds LIQSENTRY_MANIFEST and rpcFallbackEnv(plan) */
  workerEnv: Record<string, string>;
  rpcFallbacks: string[]; // nodes to read from when LIQSENTRY_RPC_URL fails (P7-E1): LIQSENTRY_RPC_FALLBACK_URLS, else the public nodes of the chain
};
export type HostedPlan = StorePlan & { port: number; apiOrigin: string; reader: DbTarget; apiEnv: Record<string, string> };

/** variables passed through when set; the bins check their values */
const WORKER_PASS = ['LIQSENTRY_MAX_RANGE', 'LIQSENTRY_MAX_LOG_RANGE', 'LIQSENTRY_WINDOW', 'LIQSENTRY_RATE_LIMIT_RETRIES', 'LIQSENTRY_NODE_BEHIND_POLLS'] as const;
const API_PASS = ['LIQSENTRY_WINDOW', 'LIQSENTRY_API_CONFIRMATIONS', 'LIQSENTRY_API_STALE_AFTER_S', 'LIQSENTRY_API_RATE_PER_MIN', 'LIQSENTRY_API_BURST', 'LIQSENTRY_API_POOL_SIZE', 'LIQSENTRY_API_STATEMENT_TIMEOUT_MS'] as const;
const pick = (env: Env, names: readonly string[]): Record<string, string> =>
  Object.fromEntries(names.flatMap((n) => (env[n] === undefined || env[n] === '' ? [] : [[n, env[n] as string]])));

/** Everything the worker side needs (also what init-namespace needs). */
export function planStore(env: Env, pub: PublicDeployment = readPublicDeployment()): StorePlan {
  const chainId = pub.chainId;
  const declared = env['LIQSENTRY_CHAIN_ID'];
  if (declared !== undefined && declared !== '' && declared !== String(chainId)) throw new UsageError(`LIQSENTRY_CHAIN_ID: ${chainId} expected (the chain of the deployment file) or unset`);
  const manifest = buildHostedManifest(pub, env);
  const writer = dbTarget(env, 'LIQSENTRY_DATABASE_URL', WRITER_ROLE);
  const rpc = url(env, 'LIQSENTRY_RPC_URL', ['https:', 'http:']);
  if (rpc.protocol === 'http:' && !isLoopbackHost(rpc.hostname)) throw new UsageError('LIQSENTRY_RPC_URL: https expected (http only towards loopback)');
  const tlsValue = env['LIQSENTRY_DB_TLS'] === undefined || env['LIQSENTRY_DB_TLS'] === '' ? 'verify' : env['LIQSENTRY_DB_TLS'];
  if (tlsValue !== 'verify' && tlsValue !== 'off') throw new UsageError('LIQSENTRY_DB_TLS: one of off, verify expected');
  if (tlsValue === 'off' && !isLoopbackHost(writer.host)) throw new UsageError('LIQSENTRY_DB_TLS=off is accepted only for a database on loopback; a hosted database needs verify');
  return {
    chainId, manifest, writer, tls: tlsValue, rpcFallbacks: hostedRpcFallbacks(env[FALLBACK_VAR], rpc.href, chainId),
    workerEnv: {
      LIQSENTRY_DATABASE_URL: writer.url, LIQSENTRY_RPC_URL: env['LIQSENTRY_RPC_URL'] as string, LIQSENTRY_CHAIN_ID: String(chainId), LIQSENTRY_DB_TLS: tlsValue,
      LIQSENTRY_INTERVAL_MS: env['LIQSENTRY_INTERVAL_MS'] === undefined || env['LIQSENTRY_INTERVAL_MS'] === '' ? HOSTED_INTERVAL_MS : env['LIQSENTRY_INTERVAL_MS'],
      ...pick(env, WORKER_PASS),
    },
  };
}

export function planHosted(env: Env, pub: PublicDeployment = readPublicDeployment()): HostedPlan {
  const store = planStore(env, pub);
  const apiOrigin = hostedApiOrigin(env);
  const reader = dbTarget(env, 'LIQSENTRY_API_DATABASE_URL', READER_ROLE);
  if (reader.url === store.writer.url) throw new UsageError('LIQSENTRY_API_DATABASE_URL must not be the writer URL: the API reads as api_reader');
  if (store.tls === 'off' && !isLoopbackHost(reader.host)) throw new UsageError('LIQSENTRY_DB_TLS=off is accepted only for a database on loopback; a hosted database needs verify');
  const portText = env['PORT'] === undefined || env['PORT'] === '' ? String(DEFAULT_PORT) : env['PORT'];
  if (!/^[0-9]{1,5}$/.test(portText) || Number(portText) < 1 || Number(portText) > 65_535) throw new UsageError('PORT: integer in [1, 65535] expected');
  const hops = env['LIQSENTRY_TRUSTED_PROXY_HOPS'];
  if (hops !== undefined && hops !== '' && (!/^[0-9]{1,2}$/.test(hops) || Number(hops) > MAX_TRUSTED_PROXY_HOPS)) throw new UsageError(`LIQSENTRY_TRUSTED_PROXY_HOPS: integer in [0, ${MAX_TRUSTED_PROXY_HOPS}] expected`);
  return {
    ...store, port: Number(portText), apiOrigin, reader,
    apiEnv: {
      LIQSENTRY_API_DATABASE_URL: reader.url, LIQSENTRY_CHAIN_ID: String(store.chainId), LIQSENTRY_DB_TLS: store.tls,
      LIQSENTRY_API_HOST: '0.0.0.0', LIQSENTRY_API_PORT: portText, LIQSENTRY_API_ORIGIN: apiOrigin,
      LIQSENTRY_TRUSTED_PROXY_HOPS: hops === undefined || hops === '' ? '0' : hops,
      ...pick(env, API_PASS),
    },
  };
}

/** The fallback nodes as the children read them; "none" is written out so that a child never applies a default of its own. */
export const rpcFallbackEnv = (p: Pick<StorePlan, 'rpcFallbacks'>): Record<string, string> => ({ [FALLBACK_VAR]: p.rpcFallbacks.length === 0 ? NO_FALLBACK : p.rpcFallbacks.join(',') });
