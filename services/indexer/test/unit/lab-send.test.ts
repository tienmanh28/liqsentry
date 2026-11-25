/** P6 G6: the Lab's one sender refuses anything that is not a loopback node on chain 31337, before it sends anything. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Address, Hex } from 'viem';
import { sendFrom, type SendDeps } from '../../lab/anvil-send.ts';

const FROM = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as Address;
const TO = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' as Address;
const HASH = `0x${'12'.repeat(32)}` as Hex;

function fake(chainId: number, status: 'success' | 'reverted' = 'success') {
  const calls: string[] = [];
  const sent: Record<string, unknown>[] = [];
  const mk = (rpc: string): SendDeps => ({
    rpc,
    client: {
      getChainId: async () => (calls.push('chainId'), chainId),
      waitForTransactionReceipt: async () => (calls.push('receipt'), { status, blockNumber: 42n, transactionHash: HASH, gasUsed: 21_000n }),
    },
    wallet: { sendTransaction: async (a) => (calls.push('send'), sent.push(a), HASH) },
  });
  return { calls, sent, mk };
}

test('a node that is not on loopback is refused before ANY call (no chain id query, no send)', async () => {
  for (const url of ['https://rpc.sepolia.org', 'http://10.0.0.5:8545', 'http://127.0.0.1.evil.example:8545', 'http://localhost.evil.example:1', 'ws://127.0.0.1:8545', 'not a url']) {
    const f = fake(31337);
    await assert.rejects(sendFrom(f.mk(url), { from: FROM, to: TO, data: '0x' }), /loopback|url/i, url);
    assert.deepEqual(f.calls, [], url);
  }
});

test('a loopback node that is NOT chain 31337 is refused and nothing is sent', async () => {
  for (const id of [1, 11155111, 0, 31338]) {
    const f = fake(id);
    await assert.rejects(sendFrom(f.mk('http://127.0.0.1:8545'), { from: FROM, to: TO, data: '0x' }), /31337/, `chain ${id}`);
    assert.ok(!f.calls.includes('send'), `chain ${id}`);
  }
});

test('loopback + 31337: sends exactly once, checks the chain first, passes from/to/data/value, gives a fixed default gas', async () => {
  const f = fake(31337);
  for (const url of ['http://127.0.0.1:8745', 'http://localhost:8746', 'http://[::1]:8747']) {
    const r = await sendFrom(f.mk(url), { from: FROM, to: TO, data: '0xdeadbeef', value: 5n });
    assert.deepEqual({ status: r.status, block: r.block, hash: r.hash, gasUsed: r.gasUsed }, { status: 'success', block: 42, hash: HASH, gasUsed: 21_000n }, url);
  }
  assert.deepEqual(f.calls, ['chainId', 'send', 'receipt', 'chainId', 'send', 'receipt', 'chainId', 'send', 'receipt']);
  assert.deepEqual(f.sent[0], { account: FROM, to: TO, data: '0xdeadbeef', value: 5n, gas: 1_500_000n });
});

test('an explicit gas is respected; a reverted receipt is returned as data, not thrown (a blocked swap is a RESULT)', async () => {
  const f = fake(31337, 'reverted');
  const r = await sendFrom(f.mk('http://127.0.0.1:9000'), { from: FROM, to: TO, data: '0x', gas: 777n });
  assert.equal(r.status, 'reverted');
  assert.equal(f.sent[0]?.['gas'], 777n);
  assert.ok(!('value' in (f.sent[0] as object)), 'no value key when none was given');
});
