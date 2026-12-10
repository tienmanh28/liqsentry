import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAddress, zeroAddress } from 'viem';
import type { IndexClient } from '../../../packages/sdk/src/index.ts';
import { parseRuntimeConfig, type RuntimeConfig } from '../src/config/runtime.ts';
import { createIndex, loadPortfolio } from '../src/app/positions.ts';
import { translate } from '../src/i18n/strings.ts';
import { hostedRuntime, readSepoliaPublic } from '../scripts/hosted-build.ts';

/**
 * LIM-15 (Owner approved 10/12/2026): one LP NFT in a pool the SDK does not support (native ETH, currency0 = address(0); token 42956 on Sepolia)
 * made the whole LP table fail. The scan now leaves it out and says how many were skipped; the rest of the list is still shown.
 */
const env = { VITE_LIQSENTRY_API_URL: 'https://api.sepolia.example', LIQSENTRY_WEB_RPC_URL: 'https://rpc.sepolia.example', LIQSENTRY_DEPLOYMENT_BLOCK_HASH: `0x${'ab'.repeat(32)}` };
const cfg: RuntimeConfig = parseRuntimeConfig(hostedRuntime(readSepoliaPublic(), env), 11155111);
const OWNER = getAddress('0x00000000000000000000000000000000000000aa');
const NATIVE = { currency0: zeroAddress, currency1: cfg.pools[0]!.key.currency1, fee: 3000, tickSpacing: 60, hooks: zeroAddress };
const info = (BigInt(600 & 0xffffff) << 32n) | (BigInt(-600 & 0xffffff) << 8n);

/** a fake chain where OWNER received the given LP NFTs (all in a native-ETH pool) right after the deployment block */
function fakeClient(ids: readonly bigint[]): IndexClient {
  const head = cfg.deploymentBlock + 10n;
  const reads: Record<string, unknown> = { ownerOf: OWNER, getApproved: zeroAddress, getPoolAndPositionInfo: [NATIVE, info], getPositionLiquidity: 1n };
  return {
    getChainId: async () => 11155111,
    getBlockNumber: async () => head,
    getBlock: async (a?: { blockNumber?: bigint }) => ({ number: a?.blockNumber ?? head, hash: `0x${'cd'.repeat(32)}`, timestamp: 1n }),
    getLogs: async ({ fromBlock }: { fromBlock: bigint }) =>
      fromBlock > cfg.deploymentBlock + 1n
        ? []
        : ids.map((id, i) => ({
            eventName: 'Transfer',
            args: { from: zeroAddress, to: OWNER, id },
            blockNumber: cfg.deploymentBlock + 1n,
            blockHash: `0x${'ef'.repeat(32)}`,
            logIndex: i,
            transactionHash: `0x${'12'.repeat(32)}`,
          })),
    readContract: async ({ functionName }: { functionName: string }) => {
      assert.ok(functionName in reads, `unexpected read ${functionName}`);
      return reads[functionName];
    },
  } as unknown as IndexClient;
}

test('LIM-15 web (b): a wallet whose only LP NFTs are in a native-ETH pool gets an empty table plus "skipped 2", not an error', async () => {
  const c = fakeClient([42956n, 42957n]);
  const v = await loadPortfolio(c, c, cfg, createIndex(cfg), OWNER);
  assert.deepEqual(v.cards, []);
  assert.deepEqual(v.skipped.map((s) => s.tokenId), [42956n, 42957n]);
  assert.match(v.skipped[0]?.reason ?? '', /currency0/);
});

test('LIM-15 web: the "skipped" line exists in vi and en and carries the count', () => {
  assert.equal(translate('vi', 'lp.skipped', { n: 3 }).startsWith('Bỏ qua 3 vị thế thuộc pool không được hỗ trợ'), true);
  assert.equal(translate('en', 'lp.skipped', { n: 3 }).startsWith('Skipped 3 position(s) in pools that are not supported'), true);
});

test('LIM-15 web: PositionsView shows the line only when something was skipped, with the existing "fine" class (no new style)', () => {
  const src = readFileSync(join(import.meta.dirname, '..', 'src', 'features', 'liquidity', 'PositionsView.tsx'), 'utf8');
  assert.match(src, /\{view\.skipped\.length > 0 && \(\s*<p className="fine" data-testid="lp-skipped"/);
  assert.match(src, /t\('lp\.skipped', \{ n: view\.skipped\.length \}\)/);
});
