import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAddress, zeroAddress } from 'viem';
import { LiqSentryError, createPoolKey, readPoolState, readPosition, readPositions, validatePoolKey, type PoolKey, type ReadClient } from '../src/index.ts';
import { A, B, deployment, throwsCode } from './helpers.ts';

/**
 * LIM-15 (Owner approved 10/12/2026): scanning a wallet's LP NFTs skips a position whose pool the SDK does not support
 * (e.g. a native-ETH pool, currency0 = address(0)) and still returns the supported ones, with the skipped count and reason.
 * Acting on an unsupported pool directly is still rejected exactly as before; other per-position errors (RPC) still surface.
 */
const owner = getAddress('0x00000000000000000000000000000000000000c1');
const OK = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
// Native ETH pool of someone else's LP NFT: currency0 = address(0) (v4 convention), out of SDK scope.
const NATIVE: PoolKey = { currency0: zeroAddress, currency1: getAddress(B), fee: 3000, tickSpacing: 60, hooks: zeroAddress };
const info = (BigInt(600 & 0xffffff) << 32n) | (BigInt(-600 & 0xffffff) << 8n);

/** Fake node: LP NFT id -> pool key; ids in `rpcDown` fail at the node (like a pruned or flaky RPC). */
function client(keys: Record<string, PoolKey>, rpcDown: readonly bigint[] = []): ReadClient {
  const reads: Record<string, (id: bigint) => unknown> = {
    ownerOf: () => owner,
    getApproved: () => zeroAddress,
    getPoolAndPositionInfo: (id) => {
      if (rpcDown.includes(id)) throw new Error('RPC: header not found');
      const k = keys[id.toString()];
      assert.ok(k !== undefined, `unknown id ${id}`);
      return [k, info];
    },
    getPositionLiquidity: () => 10n ** 15n,
    getSlot0: () => [2n ** 96n, 0, 0, 0],
    getLiquidity: () => 10n ** 18n,
    getPositionInfo: () => [10n ** 15n, 0n, 0n],
    getFeeGrowthInside: () => [0n, 0n],
  };
  return {
    getChainId: async () => deployment.chainId,
    getBlock: async () => ({ number: 100n, timestamp: 1_000n, hash: '0x01' }),
    readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
      const f = reads[functionName];
      assert.ok(f !== undefined, functionName);
      return f((args?.[0] as bigint | undefined) ?? 0n);
    },
  } as unknown as ReadClient;
}

test('LIM-15 (a): 1 supported + 1 native-ETH position -> the supported one is returned, 1 skipped with its reason', async () => {
  const r = await readPositions(client({ '1': OK, '2': NATIVE }), deployment, [1n, 2n], { blockNumber: 100n });
  assert.deepEqual(r.positions.map((p) => p.tokenId), [1n]);
  assert.deepEqual(r.positions[0]?.poolKey, OK);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.skipped[0]?.tokenId, 2n);
  assert.equal(r.skipped[0]?.code, 'INVALID_INPUT');
  assert.match(r.skipped[0]?.reason ?? '', /currency0/);
});

test('LIM-15 (a, order): the skipped position may come first; supported ones keep their order', async () => {
  const r = await readPositions(client({ '5': OK, '2': NATIVE, '9': OK }), deployment, [2n, 5n, 9n], { blockNumber: 100n });
  assert.deepEqual(r.positions.map((p) => p.tokenId), [5n, 9n]);
  assert.deepEqual(r.skipped.map((s) => s.tokenId), [2n]);
});

test('LIM-15 (b): only unsupported positions -> empty list plus the skipped ones, no throw', async () => {
  const r = await readPositions(client({ '2': NATIVE, '3': NATIVE }), deployment, [2n, 3n], { blockNumber: 100n });
  assert.deepEqual(r.positions, []);
  assert.deepEqual(r.skipped.map((s) => s.tokenId), [2n, 3n]);
  const empty = await readPositions(client({}), deployment, [], { blockNumber: 100n });
  assert.deepEqual(empty, { positions: [], skipped: [] });
});

test('LIM-15 (b, hooked): a hooked pool not in the verified allowlist is also skipped (UNSUPPORTED_OPERATION), not thrown', async () => {
  const hooked: PoolKey = { ...OK, fee: 0x800000, hooks: getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ec4080') };
  const r = await readPositions(client({ '1': OK, '4': hooked }), deployment, [1n, 4n], { blockNumber: 100n });
  assert.deepEqual(r.positions.map((p) => p.tokenId), [1n]);
  assert.deepEqual(r.skipped.map((s) => [s.tokenId, s.code]), [[4n, 'UNSUPPORTED_OPERATION']]);
});

test('LIM-15 (c): reading the unsupported position directly is still rejected as before', async () => {
  await assert.rejects(
    () => readPosition(client({ '2': NATIVE }), deployment, 2n, { blockNumber: 100n }),
    (e: unknown) => e instanceof LiqSentryError && e.code === 'INVALID_INPUT' && /currency0 must not be the zero address/.test(e.message),
  );
  throwsCode(() => validatePoolKey(NATIVE), 'INVALID_INPUT');
  await assert.rejects(() => readPoolState(client({}), deployment, NATIVE, { blockNumber: 100n }), (e: unknown) => e instanceof LiqSentryError && e.code === 'INVALID_INPUT');
});

test('LIM-15 (d): a non-pool error of one position (RPC failure) still surfaces: it is not hidden as "skipped"', async () => {
  await assert.rejects(
    () => readPositions(client({ '1': OK, '2': NATIVE }, [1n]), deployment, [1n, 2n], { blockNumber: 100n }),
    (e: unknown) => e instanceof LiqSentryError && e.code === 'MISSING_REQUIRED_DATA',
  );
});
