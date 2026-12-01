/** P6 G3-C: manifest parsing and chain verification. Any wrong value is a ConfigError (-> BLOCKED_CONFIG, nothing written). */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { keccak256 } from 'viem';
import { ConfigError, parseManifest, verifyChain } from '../../src/ingest/config.ts';
import { RpcClient } from '../../src/ingest/rpc.ts';
import { byMethod, startFakeRpc, type FakeRpc } from '../helpers/fake-rpc.ts';

const a = (n: number) => `0x${n.toString(16).padStart(40, '0')}`;
const h = (n: number) => `0x${n.toString(16).padStart(64, '0')}`;
const pad32 = (hex: string) => hex.slice(2).padStart(64, '0');

function manifest(): Record<string, any> {
  return {
    version: 1,
    chainId: 31337,
    rpcUrl: 'http://127.0.0.1:8545',
    deployment: { poolManager: a(0xa1), positionManager: a(0xa2), permit2: a(0xa3), universalRouter: a(0xa4), stateView: a(0xa5) },
    deploymentBlock: '12',
    deploymentBlockHash: h(0x1212),
    tokens: [{ address: a(1), symbol: 'WETH', decimals: 18 }],
    pools: [{ name: 'A', tokenA: a(2), tokenB: a(1), fee: 3000, tickSpacing: 60 }],
    hookedPools: [{ name: 'H', poolKey: { currency0: a(1), currency1: a(2), fee: 3000, tickSpacing: 60, hooks: a(0xb1) }, hook: a(0xb1), oracle: a(0xc1), maxDeviationBps: 200, maxAgeSeconds: 3600 }],
  };
}
const fails = (m: unknown, code: string, expected = 31337) => assert.throws(() => parseManifest(m, { expectedChainId: expected }), (e: unknown) => e instanceof ConfigError && e.code === code, code);

test('a valid manifest yields lowercase addresses, sorted keys, ABI-encoded pool ids and the oracle addresses', () => {
  const m = manifest();
  m.deployment.poolManager = a(0xa1).toUpperCase().replace('0X', '0x');
  const c = parseManifest(m, { expectedChainId: 31337 });
  assert.equal(c.poolManager, a(0xa1));
  assert.deepEqual(c.oracles, [a(0xc1)]);
  assert.equal(c.deploymentBlock, 12n);
  assert.equal(c.pools.length, 2);
  const plain = c.pools.find((p) => !p.hooked);
  assert.ok(plain);
  // tokenA = 0x…02, tokenB = 0x…01: the key is sorted (currency0 < currency1) and the id is keccak(abi.encode(key))
  assert.deepEqual([plain.currency0, plain.currency1], [a(1), a(2)]);
  assert.equal(plain.poolId, keccak256(`0x${pad32(a(1))}${pad32(a(2))}${pad32('0xbb8')}${pad32('0x3c')}${pad32(a(0))}`));
  const hooked = c.pools.find((p) => p.hooked);
  assert.deepEqual([hooked?.hooks, hooked?.oracle, hooked?.maxDeviationBps, hooked?.maxAgeSeconds], [a(0xb1), a(0xc1), 200, 3600]);
});

test('the digest is stable under pool order and address case, and changes when any manifest field that matters changes', () => {
  const base = parseManifest(manifest(), { expectedChainId: 31337 }).manifestDigest;
  const reordered = manifest();
  reordered.pools.push({ name: 'B', tokenA: a(3), tokenB: a(1), fee: 500, tickSpacing: 10 });
  const withB = parseManifest(reordered, { expectedChainId: 31337 }).manifestDigest;
  assert.notEqual(withB, base, 'an extra pool changes the digest');
  const ab = manifest();
  ab.pools.unshift({ name: 'B', tokenA: a(3), tokenB: a(1), fee: 500, tickSpacing: 10 });
  assert.equal(parseManifest(ab, { expectedChainId: 31337 }).manifestDigest, withB, 'order does not matter');
  const upper = manifest();
  upper.deployment.positionManager = a(0xa2).toUpperCase().replace('0X', '0x');
  assert.equal(parseManifest(upper, { expectedChainId: 31337 }).manifestDigest, base, 'case does not matter');
  const lowHash = manifest();
  lowHash.deploymentBlockHash = h(0xabcdef);
  const upHash = manifest();
  upHash.deploymentBlockHash = `0x${h(0xabcdef).slice(2).toUpperCase()}`;
  assert.notEqual(upHash.deploymentBlockHash, lowHash.deploymentBlockHash, 'the hash really is upper-cased');
  assert.equal(parseManifest(upHash, { expectedChainId: 31337 }).manifestDigest, parseManifest(lowHash, { expectedChainId: 31337 }).manifestDigest, 'hash case does not matter');
  for (const edit of [(x: any) => (x.deploymentBlock = '13'), (x: any) => (x.deployment.poolManager = a(0xee)), (x: any) => (x.hookedPools[0].maxAgeSeconds = 10), (x: any) => (x.pools[0].fee = 500), (x: any) => (x.deploymentBlockHash = h(5))]) {
    const x = manifest();
    edit(x);
    assert.notEqual(parseManifest(x, { expectedChainId: 31337 }).manifestDigest, base);
  }
});

test('wrong values are ConfigErrors with a stable code', () => {
  fails(manifest(), 'chain_id_mismatch', 1);
  for (const [code, edit] of [
    ['bad_shape', (x: any) => (x.deployment = null)],
    ['bad_address', (x: any) => (x.deployment.poolManager = '0x1234')],
    ['bad_address', (x: any) => (x.deployment.positionManager = a(0))],
    ['bad_block', (x: any) => (x.deploymentBlock = '-1')],
    ['bad_block', (x: any) => (x.deploymentBlock = 'abc')],
    ['bad_hash', (x: any) => (x.deploymentBlockHash = '0x12')],
    ['no_pools', (x: any) => { x.pools = []; x.hookedPools = []; }],
    ['bad_pool', (x: any) => (x.pools[0].tokenB = x.pools[0].tokenA)],
    ['bad_pool', (x: any) => (x.pools[0].fee = 2 ** 24)],
    ['bad_pool', (x: any) => (x.pools[0].tickSpacing = 0)],
    ['bad_pool', (x: any) => (x.hookedPools[0].maxDeviationBps = 0)],
    ['bad_pool', (x: any) => (x.hookedPools[0].maxDeviationBps = 10001)],
    ['bad_pool', (x: any) => (x.hookedPools[0].maxAgeSeconds = 0)],
    ['bad_pool', (x: any) => (x.hookedPools[0].poolKey.hooks = a(0xb2))],
    ['bad_pool', (x: any) => (x.hookedPools[0].poolKey.currency0 = a(2), x.hookedPools[0].poolKey.currency1 = a(1))],
    ['bad_address', (x: any) => (x.hookedPools[0].oracle = a(0))],
    ['duplicate_pool', (x: any) => x.pools.push({ ...x.pools[0] })],
    ['duplicate_pool', (x: any) => x.pools.push({ name: 'dup', tokenA: a(2), tokenB: a(1), fee: 3000, tickSpacing: 60 }, { name: 'dup2', tokenA: a(1), tokenB: a(2), fee: 3000, tickSpacing: 60 })],
  ] as const) {
    const x = manifest();
    edit(x);
    fails(x, code);
  }
  fails(null, 'bad_shape');
  fails('x', 'bad_shape');
});

const fakes: FakeRpc[] = [];
afterEach(async () => { await Promise.all(fakes.splice(0).map((f) => f.close())); });
const rpcFor = async (table: Parameters<typeof byMethod>[0]) => {
  const fake = await startFakeRpc([byMethod(table)]);
  fakes.push(fake);
  return new RpcClient({ url: fake.url, retries: 0 });
};
const goodChain = (over: Record<string, unknown> = {}) => ({
  eth_chainId: '0x7a69',
  eth_blockNumber: '0x20',
  eth_getBlockByNumber: (p: unknown[]) => (p[0] === '0xc' ? { number: '0xc', hash: h(0x1212), parentHash: h(1) } : null),
  eth_getCode: '0x6001',
  ...over,
});

test('verifyChain passes on a matching node and returns one code digest per watched contract', async () => {
  const c = parseManifest(manifest(), { expectedChainId: 31337 });
  const v = await verifyChain(await rpcFor(goodChain()), c);
  assert.deepEqual(Object.keys(v.codeDigests).sort(), [a(0xa1), a(0xa2), a(0xc1)].sort());
  assert.equal(v.codeDigests[a(0xa1)], keccak256('0x6001'));
  assert.equal(v.head, 32n);
});

test('verifyChain rejects: other chain id, other block hash at the deployment block, missing code, deployment block above head', async () => {
  const c = parseManifest(manifest(), { expectedChainId: 31337 });
  const bad = async (over: Record<string, unknown>, code: string) =>
    assert.rejects(verifyChain(await rpcFor(goodChain(over)), c), (e: unknown) => e instanceof ConfigError && e.code === code, code);
  await bad({ eth_chainId: '0x1' }, 'chain_id_mismatch');
  await bad({ eth_getBlockByNumber: { number: '0xc', hash: h(0xdead), parentHash: h(1) } }, 'deployment_hash_mismatch');
  await bad({ eth_getBlockByNumber: null }, 'deployment_block_missing');
  await bad({ eth_getCode: '0x' }, 'no_code');
  await bad({ eth_blockNumber: '0x5' }, 'deployment_block_missing');
});
