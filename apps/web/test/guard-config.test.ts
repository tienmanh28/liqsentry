/**
 * P5 Phase 2 Gate 1: TradeGuard pools in the runtime config. The full PoolKey of each entry is the
 * app's allowlist; a malformed entry is refused at parse time, an on-chain mismatch (hook code,
 * permission bits, supportedKey on any of 5 fields, PoolManager, oracle, M, maxAge) is refused by
 * the deployment check, and the SDK keeps rejecting hooked keys that are not in the allowlist.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAddress, type Address } from 'viem';
import { LiqSentryError, readPoolState, type ReadClient } from '../../../packages/sdk/src/index.ts';
import { checkHookedPools, parseHookedPools } from '../src/config/hookedPools.ts';
import { parseRuntimeConfig } from '../src/config/runtime.ts';

const A = getAddress('0x1111111111111111111111111111111111111111');
const B = getAddress('0x2222222222222222222222222222222222222222');
const C = getAddress('0x3333333333333333333333333333333333333333');
const HOOK = getAddress('0x00d02d0c8d632ea4920c0ef8e74cea125d7a0080');
const ORACLE = getAddress('0x00000000000000000000000000000000000000b1');
const PM = getAddress('0x00000000000000000000000000000000000000a1');
const key = { currency0: A, currency1: B, fee: 0x800000, tickSpacing: 60, hooks: HOOK };
const entry = { name: 'WETH / mUSDC-A · TradeGuard', poolKey: key, hook: HOOK, oracle: ORACLE, maxDeviationBps: 200, maxAgeSeconds: 3600 };

const base = {
  version: 1,
  chainId: 31337,
  rpcUrl: 'http://127.0.0.1:8545',
  deployment: {
    poolManager: PM,
    positionManager: '0x00000000000000000000000000000000000000a2',
    permit2: '0x00000000000000000000000000000000000000a3',
    universalRouter: '0x00000000000000000000000000000000000000a4',
    stateView: '0x00000000000000000000000000000000000000a5',
  },
  quoter: '0x00000000000000000000000000000000000000a6',
  deploymentBlock: '1',
  deploymentBlockHash: `0x${'11'.repeat(32)}`,
  tokens: [
    { address: A, symbol: 'WETH', decimals: 18 },
    { address: B, symbol: 'mUSDC-A', decimals: 6 },
    { address: C, symbol: 'mUSDC-B', decimals: 6 },
  ],
  pools: [{ name: 'WETH / mUSDC-A', tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 }],
};

test('guard config: hookedPools become pools with guard info and the exact-key allowlist', () => {
  const c = parseRuntimeConfig({ ...base, hookedPools: [entry] });
  assert.equal(c.pools.length, 2);
  assert.equal(c.pools[0]?.guard, undefined, 'unhooked pool has no guard');
  assert.deepEqual(c.pools[1]?.key, key);
  assert.deepEqual(c.pools[1]?.guard, { hook: HOOK, oracle: ORACLE, maxDeviationBps: 200n, maxAgeSeconds: 3600n });
  assert.deepEqual(c.allowedHookedPools, [key]);
  const none = parseRuntimeConfig(base);
  assert.deepEqual([none.pools.length, none.allowedHookedPools], [1, []], 'no hookedPools -> empty allowlist');
});

test('guard config: malformed TradeGuard entries are refused at parse time', () => {
  const cases: [string, unknown][] = [
    ['not an array', entry],
    ['hook differs from poolKey.hooks', [{ ...entry, hook: getAddress('0x1234567890abcdef1234567890abcdef12340080') }]],
    ['static fee', [{ ...entry, poolKey: { ...key, fee: 3000 } }]],
    ['wrong hook bits', [{ ...entry, hook: getAddress('0x00d02d0c8d632ea4920c0ef8e74cea125d7a00c0'), poolKey: { ...key, hooks: getAddress('0x00d02d0c8d632ea4920c0ef8e74cea125d7a00c0') } }]],
    ['unsorted pair', [{ ...entry, poolKey: { ...key, currency0: B, currency1: A } }]],
    ['unknown token', [{ ...entry, poolKey: { ...key, currency1: getAddress('0x4444444444444444444444444444444444444444') } }]],
    ['M = 0', [{ ...entry, maxDeviationBps: 0 }]],
    ['maxAge missing', [{ ...entry, maxAgeSeconds: undefined }]],
    ['duplicate', [entry, entry]],
    ['tickSpacing as string', [{ ...entry, poolKey: { ...key, tickSpacing: '60' } }]],
  ];
  for (const [what, hookedPools] of cases) {
    assert.throws(() => parseRuntimeConfig({ ...base, hookedPools }), LiqSentryError, what);
  }
});

type Onchain = { code: string; key: typeof key; manager: Address; oracle: Address; maxAge: bigint; maxDev: bigint; oracleCode: string };
const good: Onchain = { code: '0x6080', key, manager: PM, oracle: ORACLE, maxAge: 3600n, maxDev: 200n, oracleCode: '0x6080' };
function chain(o: Onchain): ReadClient {
  const reads: Record<string, unknown> = { supportedKey: o.key, poolManager: o.manager, oracle: o.oracle, maxAge: o.maxAge, maxDeviationBps: o.maxDev };
  return {
    getCode: async ({ address }: { address: Address }) => (address === ORACLE ? o.oracleCode : o.code),
    readContract: async ({ functionName }: { functionName: string }) => reads[functionName],
  } as unknown as ReadClient;
}

test('guard config: on-chain identity must match on every field, else the app refuses', async () => {
  const pools = parseHookedPools([entry], [A, B, C]);
  const d = parseRuntimeConfig(base).deployment;
  assert.equal(await checkHookedPools(chain(good), d, pools), undefined);
  const off: [string, Partial<Onchain>, RegExp][] = [
    ['no hook code', { code: '0x' }, /no code at hook/],
    ['supportedKey currency0', { key: { ...key, currency0: C } }, /supportedKey/],
    ['supportedKey currency1', { key: { ...key, currency1: C } }, /supportedKey/],
    ['supportedKey fee', { key: { ...key, fee: 3000 } }, /supportedKey/],
    ['supportedKey tickSpacing', { key: { ...key, tickSpacing: 10 } }, /supportedKey/],
    ['supportedKey hooks', { key: { ...key, hooks: ORACLE } }, /supportedKey/],
    ['other PoolManager', { manager: ORACLE }, /PoolManager/],
    ['other oracle', { oracle: PM }, /oracle differs/],
    ['other M', { maxDev: 300n }, /maxDeviationBps/],
    ['other maxAge', { maxAge: 60n }, /maxAge/],
    ['no oracle code', { oracleCode: '0x' }, /no code at oracle/],
  ];
  for (const [what, patch, re] of off) {
    const r = await checkHookedPools(chain({ ...good, ...patch }), d, pools);
    assert.match(r ?? '', re, what);
  }
  const notHook = { ...chain(good), readContract: async () => Promise.reject(new Error('execution reverted')) } as unknown as ReadClient;
  assert.match((await checkHookedPools(notHook, d, pools)) ?? '', /not a LiqSentry TradeGuard hook/);
});

test('guard config: the SDK still refuses a hooked key outside the config allowlist', async () => {
  const c = parseRuntimeConfig({ ...base, hookedPools: [entry] });
  const other = { ...key, tickSpacing: 10 };
  const client = { getChainId: async () => 31337 } as unknown as ReadClient;
  await assert.rejects(readPoolState(client, c.deployment, other, { allowedHookedPools: c.allowedHookedPools }), (e: unknown) => e instanceof LiqSentryError && e.code === 'UNSUPPORTED_OPERATION');
  await assert.rejects(readPoolState(client, c.deployment, key), (e: unknown) => e instanceof LiqSentryError && e.code === 'UNSUPPORTED_OPERATION');
});
