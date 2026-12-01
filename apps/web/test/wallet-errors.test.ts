import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWalletClient, custom, defineChain, type Hex } from 'viem';
import { walletErrorSentence, walletErrorText } from '../src/lib/errors.ts';
import { executeOperation, type ExecutorDeps } from '../src/app/executor.ts';
import { walletErrorCode, walletErrorInfo } from '../src/wallet/eip1193.ts';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';

const CASES: [number, RegExp, RegExp][] = [
  [-32002, /MetaMask đang có một yêu cầu chờ bạn xử lý\. Mở MetaMask .*thử lại\./, /MetaMask already has a request waiting/],
  [4001, /Bạn đã từ chối yêu cầu trong ví\./, /You rejected the request in your wallet\./],
  [4900, /mất kết nối hoặc đang ở sai mạng/, /lost its connection or is on the wrong network/],
  [4901, /mất kết nối hoặc đang ở sai mạng/, /lost its connection or is on the wrong network/],
  [-32603, /Lỗi nội bộ của ví hoặc RPC/, /Internal error in the wallet or the RPC/],
];

test('each wallet code is translated in VI and EN', () => {
  for (const [code, vi, en] of CASES) {
    assert.match(walletErrorSentence(code, 'vi'), vi, `vi ${code}`);
    assert.match(walletErrorSentence(code, 'en'), en, `en ${code}`);
  }
});

test('unknown / missing code: generic sentence; Easy hides code and original text, Expert keeps both', () => {
  for (const code of [7777, undefined]) {
    assert.match(walletErrorSentence(code, 'vi'), /không nhận ra/);
    assert.match(walletErrorSentence(code, 'en'), /do not recognise/);
  }
  const f = { code: 7777, message: 'boom detail' };
  const easy = walletErrorText(f, 'en', 'easy');
  assert.ok(!easy.includes('7777') && !easy.includes('boom'));
  const expert = walletErrorText(f, 'en', 'expert');
  assert.ok(expert.includes('7777') && expert.includes('boom detail') && expert.startsWith(easy));
  assert.ok(walletErrorText(f, 'vi', 'expert').includes('mã ví 7777'));
});

test('walletErrorCode reads the code through the cause chain (viem wraps errors)', () => {
  assert.equal(walletErrorCode(Object.assign(new Error('x'), { cause: { code: -32002 } })), -32002);
  assert.equal(walletErrorCode(new Error('no code')), undefined);
  assert.equal(walletErrorCode({ code: 'ACTION_REJECTED' }), undefined);
  // viem: unknown code -> UnknownRpcError(-1) with the wallet's original error as cause
  const wrapped = Object.assign(new Error('An unknown RPC error occurred.'), { code: -1, cause: Object.assign(new Error('orig msg'), { code: 5555 }) });
  assert.deepEqual(walletErrorInfo(wrapped), { code: 5555, message: 'orig msg' });
});

// ---- Gate 1 mock: MetaMask semantics (same method pending -> -32002) driven through the real executor + viem.
const ME = '0x00000000000000000000000000000000000a11ce' as const;
const chain = defineChain({ id: 31337, name: 'a', nativeCurrency: { name: 'E', symbol: 'E', decimals: 18 }, rpcUrls: { default: { http: ['http://x'] } } });
const plan = (kind: string) => ({ kind, from: ME, to: '0x1111111111111111111111111111111111111111', data: '0x01', value: 0n, chainId: 31337, summary: kind, risk: 'LOW', warnings: [] }) as unknown as TransactionPlan;
const client = {
  getChainId: async () => 31337,
  getCode: async () => '0x60',
  getBlock: async () => ({ number: 1n, timestamp: 1n }),
  call: async () => ({}),
  waitForTransactionReceipt: async () => ({ status: 'success', blockNumber: 2n, gasUsed: 1n }),
};
function metaMaskLike() {
  let pending: ((v: unknown) => void) | undefined;
  let sends = 0;
  const provider = {
    async request({ method }: { method: string }) {
      if (method === 'eth_chainId') return '0x7a69';
      if (pending !== undefined) throw Object.assign(new Error('Requested resource not available.'), { code: -32002 });
      sends++;
      return new Promise((r) => (pending = (v) => ((pending = undefined), r(v))));
    },
  };
  return { provider, answer: () => pending?.(`0x${'ab'.repeat(32)}`), sends: () => sends };
}
function deps(provider: { request: (a: { method: string }) => Promise<unknown> }): ExecutorDeps {
  const wc = createWalletClient({ chain, transport: custom(provider as never) });
  return {
    client: client as never,
    send: (p) => wc.sendTransaction({ account: p.from, to: p.to, data: p.data, value: p.value, chain }) as Promise<Hex>,
    walletChainId: async () => 31337,
    walletAccount: () => ME,
    expectedChainId: 31337,
    receiptTimeoutMs: 1000,
    checkDeployment: async () => ({ ok: true, head: 5n }),
  };
}
const tick = () => new Promise((r) => setTimeout(r, 30));

test('approvals + swap are strictly sequential: one wallet request at a time, no -32002', async () => {
  const w = metaMaskLike();
  const p = executeOperation(deps(w.provider), 'swap', { approvals: [plan('approve'), plan('permit2')], main: plan('swap') }, () => {}, () => {});
  for (let i = 0; i < 3; i++) {
    await tick();
    w.answer();
  }
  assert.equal((await p).state, 'CONFIRMED');
  assert.equal(w.sends(), 3);
});

test('a -32002 from the wallet ends as FAILED with walletCode -32002 (UI translates it)', async () => {
  const w = metaMaskLike();
  const first = executeOperation(deps(w.provider), 'swap', { approvals: [], main: plan('swap') }, () => {}, () => {});
  await tick();
  const second = await executeOperation(deps(w.provider), 'swap', { approvals: [], main: plan('swap') }, () => {}, () => {});
  assert.equal(second.state, 'FAILED');
  assert.deepEqual([second.failure?.kind, second.failure?.code, second.failure?.walletCode], ['RPC', 'RPC', -32002]);
  w.answer();
  await first;
});
