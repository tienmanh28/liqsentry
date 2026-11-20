/**
 * Manifest (apps/web/public/deployment.local.json shape) -> validated indexer config, and the check of that
 * config against the live node. Every wrong value is a ConfigError: the worker answers BLOCKED_CONFIG and
 * writes nothing. Pool ids are keccak256(abi.encode(PoolKey)), computed here, never trusted from the file.
 */
import { createHash } from 'node:crypto';
import { encodeAbiParameters, keccak256, type Hex } from 'viem';
import type { RpcClient } from './rpc.ts';

export class ConfigError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ConfigError';
    this.code = code;
  }
}

export type PoolConfig = {
  poolId: Hex; currency0: Hex; currency1: Hex; fee: number; tickSpacing: number; hooks: Hex;
  oracle: Hex | null; maxDeviationBps: number | null; maxAgeSeconds: number | null; hooked: boolean;
};
export type IndexerConfig = {
  chainId: number; rpcUrl: string; poolManager: Hex; positionManager: Hex; oracles: Hex[];
  deploymentBlock: bigint; deploymentBlockHash: Hex; pools: PoolConfig[]; manifestDigest: Hex;
};

const ZERO = `0x${'0'.repeat(40)}`;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bad = (code: string, msg: string): never => { throw new ConfigError(code, msg); };

function address(v: unknown, what: string): Hex {
  if (typeof v !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(v) || v.toLowerCase() === ZERO) return bad('bad_address', `${what}: not a non-zero 20-byte address`);
  return v.toLowerCase() as Hex;
}
function int(v: unknown, what: string, min: number, max: number, code = 'bad_pool'): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) return bad(code, `${what}: integer in [${min}, ${max}] expected`);
  return v;
}
const poolIdOf = (c0: Hex, c1: Hex, fee: number, ts: number, hooks: Hex): Hex =>
  keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'uint24' }, { type: 'int24' }, { type: 'address' }], [c0, c1, fee, ts, hooks]));

export function parseManifest(raw: unknown, opts: { expectedChainId: number }): IndexerConfig {
  if (!isObj(raw) || !isObj(raw['deployment']) || !Array.isArray(raw['pools']) || !Array.isArray(raw['hookedPools'])) return bad('bad_shape', 'manifest: object with deployment, pools[] and hookedPools[] expected');
  const chainId = raw['chainId'];
  if (typeof chainId !== 'number' || chainId !== opts.expectedChainId) return bad('chain_id_mismatch', `manifest chainId ${String(chainId)} != expected ${opts.expectedChainId}`);
  const rpcUrl = typeof raw['rpcUrl'] === 'string' ? raw['rpcUrl'] : bad('bad_shape', 'manifest: rpcUrl missing');
  const poolManager = address(raw['deployment']['poolManager'], 'deployment.poolManager');
  const positionManager = address(raw['deployment']['positionManager'], 'deployment.positionManager');
  const blockText = raw['deploymentBlock'];
  if (typeof blockText !== 'string' || !/^[0-9]{1,15}$/.test(blockText)) return bad('bad_block', 'deploymentBlock: decimal string expected');
  const hash = raw['deploymentBlockHash'];
  if (typeof hash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(hash)) return bad('bad_hash', 'deploymentBlockHash: 32-byte hex expected');

  const pools = new Map<string, PoolConfig>();
  const add = (p: PoolConfig) => {
    if (pools.has(p.poolId)) bad('duplicate_pool', `pool ${p.poolId} listed twice`);
    pools.set(p.poolId, p);
  };
  for (const [i, p] of raw['pools'].entries()) {
    if (!isObj(p)) return bad('bad_pool', `pools[${i}]: object expected`);
    const a = address(p['tokenA'], `pools[${i}].tokenA`);
    const b = address(p['tokenB'], `pools[${i}].tokenB`);
    if (a === b) return bad('bad_pool', `pools[${i}]: tokenA == tokenB`);
    const [c0, c1] = a < b ? [a, b] : [b, a];
    const fee = int(p['fee'], `pools[${i}].fee`, 0, 16_777_215);
    const ts = int(p['tickSpacing'], `pools[${i}].tickSpacing`, 1, 8_388_607);
    add({ poolId: poolIdOf(c0, c1, fee, ts, ZERO as Hex), currency0: c0, currency1: c1, fee, tickSpacing: ts, hooks: ZERO as Hex, oracle: null, maxDeviationBps: null, maxAgeSeconds: null, hooked: false });
  }
  for (const [i, p] of raw['hookedPools'].entries()) {
    const key = isObj(p) ? p['poolKey'] : undefined;
    if (!isObj(p) || !isObj(key)) return bad('bad_pool', `hookedPools[${i}]: object with poolKey expected`);
    const c0 = address(key['currency0'], `hookedPools[${i}].poolKey.currency0`);
    const c1 = address(key['currency1'], `hookedPools[${i}].poolKey.currency1`);
    if (!(c0 < c1)) return bad('bad_pool', `hookedPools[${i}]: poolKey currencies must be sorted and different`);
    const hooks = address(key['hooks'], `hookedPools[${i}].poolKey.hooks`);
    if (address(p['hook'], `hookedPools[${i}].hook`) !== hooks) return bad('bad_pool', `hookedPools[${i}]: hook != poolKey.hooks`);
    const fee = int(key['fee'], `hookedPools[${i}].poolKey.fee`, 0, 16_777_215);
    const ts = int(key['tickSpacing'], `hookedPools[${i}].poolKey.tickSpacing`, 1, 8_388_607);
    add({
      poolId: poolIdOf(c0, c1, fee, ts, hooks), currency0: c0, currency1: c1, fee, tickSpacing: ts, hooks,
      oracle: address(p['oracle'], `hookedPools[${i}].oracle`),
      maxDeviationBps: int(p['maxDeviationBps'], `hookedPools[${i}].maxDeviationBps`, 1, 10_000),
      maxAgeSeconds: int(p['maxAgeSeconds'], `hookedPools[${i}].maxAgeSeconds`, 1, 2_147_483_647),
      hooked: true,
    });
  }
  if (pools.size === 0) return bad('no_pools', 'manifest lists no pool: nothing to index');

  const sorted = [...pools.values()].sort((x, y) => (x.poolId < y.poolId ? -1 : 1));
  const oracles = [...new Set(sorted.flatMap((p) => (p.oracle === null ? [] : [p.oracle])))].sort();
  const canonical = JSON.stringify({ chainId, poolManager, positionManager, oracles, deploymentBlock: blockText.replace(/^0+(?=\d)/, ''), deploymentBlockHash: hash.toLowerCase(), pools: sorted });
  return {
    chainId, rpcUrl, poolManager, positionManager, oracles, deploymentBlock: BigInt(blockText), deploymentBlockHash: hash.toLowerCase() as Hex,
    pools: sorted, manifestDigest: `0x${createHash('sha256').update(canonical).digest('hex')}`,
  };
}

export type ChainCheck = { head: bigint; codeDigests: Record<string, Hex> };

/** The live node must be the chain the manifest describes. RPC outages propagate as RpcError (not a config problem). */
export async function verifyChain(rpc: RpcClient, cfg: IndexerConfig): Promise<ChainCheck> {
  const chain = BigInt(await rpc.call<string>('eth_chainId', []));
  if (chain !== BigInt(cfg.chainId)) return bad('chain_id_mismatch', `node chainId ${chain} != manifest ${cfg.chainId}`);
  const head = BigInt(await rpc.call<string>('eth_blockNumber', []));
  const block = head < cfg.deploymentBlock ? null : await rpc.call<{ hash: string } | null>('eth_getBlockByNumber', [`0x${cfg.deploymentBlock.toString(16)}`, false]);
  if (block === null) return bad('deployment_block_missing', `deployment block ${cfg.deploymentBlock} not found (head ${head})`);
  if (block.hash.toLowerCase() !== cfg.deploymentBlockHash) return bad('deployment_hash_mismatch', `node block ${cfg.deploymentBlock} has another hash than the manifest (reset node or wrong manifest)`);
  const codeDigests: Record<string, Hex> = {};
  for (const addr of [cfg.poolManager, cfg.positionManager, ...cfg.oracles]) {
    const code = await rpc.call<string>('eth_getCode', [addr, 'latest']);
    if (code === '0x' || code === '0x0') return bad('no_code', `no contract code at ${addr}`);
    codeDigests[addr] = keccak256(code as Hex);
  }
  return { head, codeDigests };
}
