import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseRuntimeConfig } from '../src/config/runtime.ts';
import { resolveNetwork } from '../src/config/network.ts';

/** P7-5: the web app can be pointed at the real Sepolia deployment, and ONLY through a configuration that is safe to publish. */
const SEPOLIA_FILE = join(import.meta.dirname, '..', 'deployments', 'sepolia.json');
const pub = JSON.parse(readFileSync(SEPOLIA_FILE, 'utf8')) as Record<string, unknown>;
const HASH = `0x${'ab'.repeat(32)}`;
const sepolia = { ...pub, rpcUrl: 'https://rpc.sepolia.example', deploymentBlockHash: HASH };

test('the public Sepolia file + a keyless https RPC + the block hash parse as chain 11155111, with the hooked pool as the only pool', () => {
  const c = parseRuntimeConfig(sepolia);
  assert.equal(c.chainId, 11155111);
  assert.equal(c.rpcUrl, 'https://rpc.sepolia.example');
  assert.equal(c.deploymentBlock, 12262775n);
  assert.equal(c.pools.length, 1);
  assert.equal(c.pools[0]?.guard?.maxDeviationBps, 200n);
  assert.equal(c.allowedHookedPools.length, 1);
  assert.equal(c.deployment.chainId, 11155111);
});

test('the public Sepolia file holds no RPC url, no hash of a block, no transaction hash and no 64-hex string', () => {
  const text = readFileSync(SEPOLIA_FILE, 'utf8');
  assert.ok(!('rpcUrl' in pub) && !('deploymentBlockHash' in pub));
  assert.doesNotMatch(text, /[0-9a-fA-F]{64}/);
  assert.doesNotMatch(text, /https?:\/\//);
});

test('an RPC that could carry a key or that is not a public https origin is refused on Sepolia', () => {
  for (const rpcUrl of [
    'http://rpc.sepolia.example', // not https
    'https://rpc.sepolia.example/v2/0123456789abcdef', // the key lives in the path
    'https://rpc.sepolia.example/?apikey=x', // the key lives in the query
    'https://rpc.sepolia.example/#x',
    'https://user:pass@rpc.sepolia.example', // credentials
    'https://localhost:8545', // loopback is the local chain's, not Sepolia's
    'https://127.0.0.1',
    'https://[::1]',
    'https://10.0.0.5',
    'https://rpc',
    'ws://rpc.sepolia.example',
    '',
  ]) {
    assert.throws(() => parseRuntimeConfig({ ...sepolia, rpcUrl }), /runtime config|Invalid URL/, rpcUrl);
  }
  assert.doesNotThrow(() => parseRuntimeConfig({ ...sepolia, rpcUrl: 'https://rpc.sepolia.example/' }));
  assert.doesNotThrow(() => parseRuntimeConfig({ ...sepolia, rpcUrl: 'https://rpc.sepolia.example:8443' }));
});

test('the local policy is unchanged: 31337 only over a loopback http RPC; mainnet and other chains stay refused', () => {
  const local = { ...sepolia, chainId: 31337, rpcUrl: 'http://127.0.0.1:8545', deployment: pub['deployment'] };
  assert.equal(parseRuntimeConfig(local).chainId, 31337);
  assert.throws(() => parseRuntimeConfig({ ...local, rpcUrl: 'https://rpc.sepolia.example' }), /loopback/);
  for (const chainId of [1, 10, 8453, 11155420, 0, '11155111', null]) {
    assert.throws(() => parseRuntimeConfig({ ...sepolia, chainId }), /chainId/, String(chainId));
  }
});

test('no pool at all is still refused (an empty `pools` is fine only when a hooked pool exists)', () => {
  assert.throws(() => parseRuntimeConfig({ ...sepolia, hookedPools: [] }), /pools/);
  const without: Record<string, unknown> = { ...sepolia };
  delete without['hookedPools'];
  assert.throws(() => parseRuntimeConfig(without), /pools/);
});

test('a build for one network refuses the file of another: the expected chain is checked against the parsed one', () => {
  assert.doesNotThrow(() => parseRuntimeConfig(sepolia, 11155111));
  assert.throws(() => parseRuntimeConfig(sepolia, 31337), /chainId/);
});

test('resolveNetwork: empty or "local" is the local devstack, "sepolia" is the hosted one, anything else fails closed', () => {
  assert.deepEqual(resolveNetwork({}), { name: 'local', chainId: 31337, runtimeFile: '/deployment.local.json', chainName: 'Anvil (local)' });
  assert.deepEqual(resolveNetwork({ VITE_LIQSENTRY_NETWORK: '' }), resolveNetwork({}));
  assert.equal(resolveNetwork({ VITE_LIQSENTRY_NETWORK: 'local' }).name, 'local');
  assert.deepEqual(resolveNetwork({ VITE_LIQSENTRY_NETWORK: 'sepolia' }), { name: 'sepolia', chainId: 11155111, runtimeFile: '/deployment.sepolia.json', chainName: 'Sepolia' });
  for (const bad of ['mainnet', 'Sepolia', 'sepolia ', '1', 'goerli']) {
    assert.throws(() => resolveNetwork({ VITE_LIQSENTRY_NETWORK: bad }), /VITE_LIQSENTRY_NETWORK/, bad);
  }
});

/** the wording a visitor of the Sepolia site can meet must not send them to the local devstack (chain 31337) */
test('Sepolia wording: wallet help, wrong-chain banner, switch failure, swap button and coverage text name no local chain', async () => {
  const { translate } = await import('../src/i18n/strings.ts');
  const keys = ['wallet.none.help', 'wallet.wrongChain', 'wallet.err.SWITCH_FAILED', 'swap.btn.noWallet', 'swap.btn.notVerified', 'lp.coverage.complete', 'guard.src.oracle'] as const;
  for (const lang of ['vi', 'en'] as const) {
    for (const k of keys) {
      const text = translate(lang, k, { chain: 11155111, expected: 11155111 });
      assert.doesNotMatch(text, /31337|local|Anvil/i, `${lang} ${k}: ${text}`);
    }
    assert.match(translate(lang, 'wallet.none.help', { chain: 11155111 }), /11155111/);
  }
});
