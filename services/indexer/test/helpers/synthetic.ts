/**
 * Synthetic (no node) fixtures for store-level tests: a manifest, blocks whose hash is derived from a (height, fork)
 * pair, swap facts and batches. Fork 0 is the "old" chain, fork N > 0 an alternative branch of the same heights.
 */
import { parseManifest, type IndexerConfig } from '../../src/ingest/config.ts';
import type { Decoded } from '../../src/ingest/decode.ts';
import type { Batch } from '../../src/ingest/store.ts';
import { a20, h32 } from './fixtures.ts';

export const manifest = (over: Record<string, unknown> = {}) => ({
  version: 1, chainId: 31337, rpcUrl: 'http://127.0.0.1:8545',
  deployment: { poolManager: a20(0xa1), positionManager: a20(0xa2) },
  deploymentBlock: '10', deploymentBlockHash: h32(0x10),
  pools: [{ name: 'A', tokenA: a20(2), tokenB: a20(1), fee: 3000, tickSpacing: 60 }],
  hookedPools: [{ name: 'H', poolKey: { currency0: a20(1), currency1: a20(2), fee: 3000, tickSpacing: 60, hooks: a20(0xb1) }, hook: a20(0xb1), oracle: a20(0xc1), maxDeviationBps: 200, maxAgeSeconds: 3600 }],
  ...over,
});
export const cfg: IndexerConfig = parseManifest(manifest(), { expectedChainId: 31337 });
export const digests = { [a20(0xa1)]: h32(0xd1), [a20(0xa2)]: h32(0xd2), [a20(0xc1)]: h32(0xd3) } as Record<string, `0x${string}`>;

/** Hash of the block at `height` on branch `fork`. Height 10 (the deployment block) is the same on every branch. */
export const bh = (height: number, fork = 0): string => (height <= 10 ? h32(height) : h32(fork * 0x10000 + height));
export const blk = (height: number, fork = 0) => ({ hash: bh(height, fork), height: BigInt(height), parentHash: bh(height - 1, fork), time: 1000n + BigInt(height) + BigInt(fork) * 7n });

/** A swap in block (height, fork); the amount makes content differ between branches. */
export const swapIn = (height: number, logIndex: number, fork = 0): Decoded => ({
  log: { blockHash: bh(height, fork) as `0x${string}`, logIndex, height: BigInt(height), txHash: h32(0x900000 + fork * 0x1000 + height) as `0x${string}`, txIndex: 0, emitter: a20(0xa1) as `0x${string}`, topics: [h32(11), h32(12)] as `0x${string}`[], data: '0x', kind: 'swap' },
  table: 'swaps',
  fact: { pool_id: h32(5), sender: a20(8), amount0: String(-1000 - height - fork), amount1: '2000', sqrt_price_x96: '79228162514264337593543950336', liquidity: '1000000', tick: 0, fee: 3000 },
});

export const batchOf = (from: number, to: number, fork: number, expectHash: string | null, expectRevision = 0n, decoded: Decoded[] = []): Batch => ({
  blocks: Array.from({ length: to - from + 1 }, (_, i) => blk(from + i, fork)),
  decoded,
  txMeta: [...new Set(decoded.map((d) => d.log.txHash))].map((hash) => ({ hash, from: a20(0x77), to: a20(0xa1) })),
  expectHash, expectRevision, observedHead: BigInt(to), observedHeadHash: bh(to, fork),
});
