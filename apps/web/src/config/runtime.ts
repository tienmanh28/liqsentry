import { getAddress, isAddress, isHex, type Address, type Hex } from 'viem';
import {
  LiqSentryError,
  createPoolKey,
  defineDeployment,
  verifyDeployment,
  verifyQuoter,
  type Deployment,
  type PoolKey,
  type ReadClient,
} from '../../../../packages/sdk/src/index.ts';
import { checkHookedPools, parseHookedPools, type GuardInfo } from './hookedPools.ts';
import { LOCAL_CHAIN_ID, SEPOLIA_CHAIN_ID } from './network.ts';

/**
 * Runtime configuration of ONE deployment: written by scripts/devstack.ts for a local Anvil run, or by the hosted build for Sepolia
 * (vite.config.ts). It is fetched at page load (never bundled), so a new Anvil run never reuses addresses of an old one.
 * Policy: chain 31337 over a loopback http RPC, or chain 11155111 over a public https RPC that is a bare origin (a key in a path or a
 * query would be published with the page). No other chain: mainnet is refused.
 */
export { LOCAL_CHAIN_ID, SEPOLIA_CHAIN_ID };

export type TokenInfo = { readonly address: Address; readonly symbol: string; readonly decimals: number };
/** `guard` is set only for a TradeGuard pool (its key is in `allowedHookedPools`, see hookedPools.ts). */
export type PoolConfig = { readonly name: string; readonly key: PoolKey; readonly guard?: GuardInfo };

export type RuntimeConfig = {
  readonly version: 1;
  readonly chainId: number;
  readonly rpcUrl: string;
  /** RPC of the LP inventory scan only (eth_getLogs over history, P7-6c-1); the main rpcUrl when the file has none (local runtime files). */
  readonly logsRpcUrl: string;
  readonly deployment: Deployment;
  readonly quoter: Address;
  /** First block of this deployment (event index start) and its hash (deployment identity). */
  readonly deploymentBlock: bigint;
  readonly deploymentBlockHash: Hex;
  readonly tokens: readonly TokenInfo[];
  /** Unhooked pools first, then the TradeGuard pools of `hookedPools`. */
  readonly pools: readonly PoolConfig[];
  /** Full PoolKeys of the verified TradeGuard pools; passed to every SDK call (Owner decision A). */
  readonly allowedHookedPools: readonly PoolKey[];
};

function bad(what: string): never {
  throw new LiqSentryError('INVALID_INPUT', `runtime config: ${what}`);
}

function addr(v: unknown, what: string): Address {
  if (typeof v !== 'string' || !isAddress(v, { strict: false })) bad(`${what} is not an address`);
  return getAddress(v);
}

function checkRpcUrl(chainId: number, rpcUrl: string, field = 'rpcUrl'): void {
  let u: URL;
  try {
    u = new URL(rpcUrl);
  } catch {
    bad(`${field} is not a URL`);
  }
  if (chainId === LOCAL_CHAIN_ID) {
    if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) bad(`${field} must be a loopback http URL`);
    return;
  }
  const host = u.hostname;
  const literalOrLocal = /^[0-9.]+$/.test(host) || host.includes(':') || host === 'localhost' || !host.includes('.');
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '' || u.pathname !== '/' || literalOrLocal) {
    bad(`${field} must be a public https origin (a host name; no path, query, credentials, IP or localhost)`);
  }
}

/** `expectedChainId`: the chain this build is for (resolveNetwork); a file of another chain is refused. */
export function parseRuntimeConfig(raw: unknown, expectedChainId?: number): RuntimeConfig {
  if (typeof raw !== 'object' || raw === null) bad('not an object');
  const r = raw as Record<string, unknown>;
  if (r['version'] !== 1) bad('unsupported version');
  const chainId = r['chainId'];
  if (chainId !== LOCAL_CHAIN_ID && chainId !== SEPOLIA_CHAIN_ID) bad(`chainId must be ${LOCAL_CHAIN_ID} (local Anvil) or ${SEPOLIA_CHAIN_ID} (Sepolia)`);
  if (expectedChainId !== undefined && chainId !== expectedChainId) bad(`chainId must be ${expectedChainId} for this build`);
  const rpcUrl = r['rpcUrl'];
  if (typeof rpcUrl !== 'string') bad('rpcUrl missing');
  checkRpcUrl(chainId, rpcUrl);
  const logsRaw = r['logsRpcUrl'];
  if (logsRaw !== undefined && typeof logsRaw !== 'string') bad('logsRpcUrl must be a string');
  const logsRpcUrl = logsRaw ?? rpcUrl;
  checkRpcUrl(chainId, logsRpcUrl, 'logsRpcUrl');
  const d = r['deployment'] as Record<string, unknown> | undefined;
  if (d === undefined) bad('deployment missing');
  const deployment = defineDeployment({
    chainId,
    poolManager: addr(d['poolManager'], 'poolManager'),
    positionManager: addr(d['positionManager'], 'positionManager'),
    permit2: addr(d['permit2'], 'permit2'),
    universalRouter: addr(d['universalRouter'], 'universalRouter'),
    stateView: addr(d['stateView'], 'stateView'),
  });
  const block = r['deploymentBlock'];
  if (typeof block !== 'string' || !/^\d+$/.test(block)) bad('deploymentBlock must be a decimal string');
  const hash = r['deploymentBlockHash'];
  if (typeof hash !== 'string' || !isHex(hash) || hash.length !== 66) bad('deploymentBlockHash must be a 32-byte hex');
  const tokensRaw = r['tokens'];
  if (!Array.isArray(tokensRaw) || tokensRaw.length === 0) bad('tokens missing');
  const tokens = tokensRaw.map((t: Record<string, unknown>, i) => {
    const decimals = t['decimals'];
    if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) bad(`tokens[${i}].decimals`);
    const symbol = t['symbol'];
    if (typeof symbol !== 'string' || !/^[A-Za-z0-9.-]{1,16}$/.test(symbol)) bad(`tokens[${i}].symbol`);
    return { address: addr(t['address'], `tokens[${i}]`), symbol, decimals };
  });
  const poolsRaw = r['pools'];
  if (!Array.isArray(poolsRaw)) bad('pools missing');
  const pools = poolsRaw.map((p: Record<string, unknown>, i) => {
    const name = p['name'];
    if (typeof name !== 'string' || name.length === 0 || name.length > 40) bad(`pools[${i}].name`);
    const tokenA = addr(p['tokenA'], `pools[${i}].tokenA`);
    const tokenB = addr(p['tokenB'], `pools[${i}].tokenB`);
    for (const t of [tokenA, tokenB]) if (!tokens.some((k) => k.address === t)) bad(`pools[${i}] uses an unknown token`);
    return { name, key: createPoolKey({ tokenA, tokenB, fee: Number(p['fee']), tickSpacing: Number(p['tickSpacing']) }) };
  });
  const hooked = parseHookedPools(r['hookedPools'], tokens.map((t) => t.address));
  if (pools.length + hooked.length === 0) bad('pools missing');
  return {
    version: 1,
    chainId,
    rpcUrl,
    logsRpcUrl,
    deployment,
    quoter: addr(r['quoter'], 'quoter'),
    deploymentBlock: BigInt(block),
    deploymentBlockHash: hash as Hex,
    tokens,
    pools: [...pools, ...hooked],
    allowedHookedPools: hooked.map((h) => h.key),
  };
}

export type DeploymentCheck =
  | { readonly ok: true; readonly head: bigint }
  | { readonly ok: false; readonly reason: 'WRONG_CHAIN' | 'STALE_DEPLOYMENT' | 'UNREACHABLE' | 'INVALID'; readonly detail: string };

/**
 * Deployment identity before showing any transactional data: chain id, code + PoolManager links
 * (SDK verifyDeployment / verifyQuoter), token code, and the recorded deployment block hash. A
 * restarted Anvil has a different hash (or fewer blocks) -> STALE_DEPLOYMENT.
 */
export async function checkDeployment(client: ReadClient, cfg: RuntimeConfig): Promise<DeploymentCheck> {
  try {
    const chainId = await client.getChainId();
    if (chainId !== cfg.chainId) return { ok: false, reason: 'WRONG_CHAIN', detail: `RPC chain ${chainId} != ${cfg.chainId}` };
    const head = await client.getBlock({ blockTag: 'latest' });
    if (head.number < cfg.deploymentBlock) {
      return { ok: false, reason: 'STALE_DEPLOYMENT', detail: `chain head ${head.number} is before the deployment block ${cfg.deploymentBlock} (node restarted?)` };
    }
    const b = await client.getBlock({ blockNumber: cfg.deploymentBlock });
    if (b.hash !== cfg.deploymentBlockHash) {
      return { ok: false, reason: 'STALE_DEPLOYMENT', detail: `block ${cfg.deploymentBlock} hash changed (node restarted or different chain)` };
    }
    await verifyDeployment(client, cfg.deployment);
    await verifyQuoter(client, cfg.deployment, cfg.quoter);
    for (const t of cfg.tokens) {
      const code = await client.getCode({ address: t.address });
      if (code === undefined || code === '0x') return { ok: false, reason: 'STALE_DEPLOYMENT', detail: `no code at token ${t.symbol}` };
    }
    const guardMismatch = await checkHookedPools(client, cfg.deployment, cfg.pools.flatMap((p) => (p.guard === undefined ? [] : [{ name: p.name, key: p.key, guard: p.guard }])));
    if (guardMismatch !== undefined) return { ok: false, reason: 'INVALID', detail: guardMismatch };
    return { ok: true, head: head.number };
  } catch (e) {
    if (e instanceof LiqSentryError) {
      return { ok: false, reason: e.code === 'WRONG_CHAIN' ? 'WRONG_CHAIN' : e.code === 'MISSING_REQUIRED_DATA' ? 'STALE_DEPLOYMENT' : 'INVALID', detail: e.message };
    }
    return { ok: false, reason: 'UNREACHABLE', detail: e instanceof Error ? e.message.split('\n')[0] ?? 'RPC error' : 'RPC error' };
  }
}

export function tokenOf(cfg: RuntimeConfig, address: Address): TokenInfo {
  const t = cfg.tokens.find((k) => k.address === address);
  if (t === undefined) throw new LiqSentryError('INVALID_INPUT', `unknown token ${address}`);
  return t;
}
