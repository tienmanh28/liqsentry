import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeErrorResult, parseAbi, type Hex } from 'viem';
import { checkDeployment, parseRuntimeConfig } from '../src/config/runtime.ts';
import { executeOperation, type ActivityEntry, type ExecutorDeps } from '../src/app/executor.ts';
import { canStart, idle, txReducer, TxTransitionError, type TxSnapshot } from '../src/app/txMachine.ts';
import { classifyWalletError, firstAccount, parseChainId } from '../src/wallet/eip1193.ts';
import { isQuoteStale, parseTokenAmount } from '../src/app/swap.ts';
import { parseSwapSlippage } from '../src/lib/slippage.ts';
import { presetTicks } from '../src/app/positions.ts';
import { STRINGS } from '../src/i18n/strings.ts';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';

const A = '0x1111111111111111111111111111111111111111';
const B = '0x2222222222222222222222222222222222222222';
const user = '0x00000000000000000000000000000000000a11ce' as const;
const HASH = `0x${'ab'.repeat(32)}` as Hex;

// ------------------------------------------------------------------ state machine

test('tx machine: happy path; a hash is SUBMITTED, never CONFIRMED', () => {
  let s: TxSnapshot = idle;
  for (const e of [{ type: 'START', label: 'x' }, { type: 'SIMULATE' }, { type: 'PROMPT_WALLET' }, { type: 'SENT', hash: HASH }] as const) s = txReducer(s, e);
  assert.equal(s.state, 'SUBMITTED');
  assert.equal(canStart(s), false, 'duplicate submission blocked while in flight');
  s = txReducer(txReducer(s, { type: 'CONFIRMING' }), { type: 'MINED', success: true, blockNumber: 7n, gasUsed: 21_000n });
  assert.deepEqual([s.state, s.blockNumber, s.hash], ['CONFIRMED', 7n, HASH]);
  assert.equal(canStart(s), true);
});

test('tx machine: mined revert, rejection, unknown, invalid transitions', () => {
  const sent = [{ type: 'START', label: 'x' }, { type: 'SIMULATE' }, { type: 'PROMPT_WALLET' }, { type: 'SENT', hash: HASH }] as const;
  let s: TxSnapshot = sent.reduce((a, e) => txReducer(a, e), idle);
  const rev = txReducer(s, { type: 'MINED', success: false, blockNumber: 9n, gasUsed: 1n });
  assert.deepEqual([rev.state, rev.failure?.kind], ['FAILED', 'MINED_REVERTED']);
  const unknown = txReducer(s, { type: 'TIMEOUT' });
  assert.equal(unknown.state, 'UNKNOWN');
  assert.equal(canStart(unknown), false, 'unknown outcome: never auto-resend');
  assert.throws(() => txReducer(unknown, { type: 'START', label: 'again' }), TxTransitionError);
  s = txReducer(txReducer(txReducer(idle, { type: 'START', label: 'x' }), { type: 'SIMULATE' }), { type: 'PROMPT_WALLET' });
  assert.equal(txReducer(s, { type: 'REJECTED' }).state, 'REJECTED');
  assert.throws(() => txReducer(idle, { type: 'SENT', hash: HASH }), TxTransitionError);
  assert.throws(() => txReducer(idle, { type: 'MINED', success: true, blockNumber: 1n, gasUsed: 1n }), TxTransitionError);
});

// ------------------------------------------------------------------ wallet helpers

test('wallet errors: user rejection is recognised through causes; other errors are RPC', () => {
  assert.equal(classifyWalletError({ code: 4001 }), 'USER_REJECTED');
  assert.equal(classifyWalletError({ cause: { cause: { code: 4001 } } }), 'USER_REJECTED');
  assert.equal(classifyWalletError({ name: 'UserRejectedRequestError' }), 'USER_REJECTED');
  assert.equal(classifyWalletError({ code: 4902 }), 'UNSUPPORTED');
  assert.equal(classifyWalletError(new Error('boom')), 'RPC');
  assert.equal(parseChainId('0x7a69'), 31337);
  assert.equal(parseChainId('nope'), undefined);
  assert.equal(firstAccount([A.toUpperCase().replace('0X', '0x')]), '0x1111111111111111111111111111111111111111');
  assert.equal(firstAccount([]), undefined);
});

// ------------------------------------------------------------------ runtime config

const goodConfig = {
  version: 1,
  chainId: 31337,
  rpcUrl: 'http://127.0.0.1:8545',
  deployment: {
    poolManager: '0x00000000000000000000000000000000000000a1',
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
  ],
  pools: [{ name: 'WETH / mUSDC-A', tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 }],
};

test('runtime config: local-only policy and strict validation', () => {
  const c = parseRuntimeConfig(goodConfig);
  assert.equal(c.deploymentBlock, 1n);
  assert.equal(c.pools[0]?.key.currency0, '0x1111111111111111111111111111111111111111');
  for (const bad of [
    { ...goodConfig, chainId: 1 },
    { ...goodConfig, rpcUrl: 'https://mainnet.example.org' },
    { ...goodConfig, rpcUrl: 'http://10.0.0.5:8545' },
    { ...goodConfig, deploymentBlockHash: '0x1234' },
    { ...goodConfig, pools: [{ ...goodConfig.pools[0], tokenB: '0x3333333333333333333333333333333333333333' }] },
    { ...goodConfig, tokens: [{ address: A, symbol: '<script>', decimals: 18 }] },
  ]) {
    assert.throws(() => parseRuntimeConfig(bad));
  }
});

function chainClient(o: { chainId?: number; head?: bigint; hash?: string; fail?: boolean }) {
  return {
    getChainId: async () => {
      if (o.fail === true) throw new Error('fetch failed');
      return o.chainId ?? 31337;
    },
    getBlock: async (a: { blockTag?: string; blockNumber?: bigint }) =>
      a.blockTag === 'latest' ? { number: o.head ?? 10n, hash: '0x', timestamp: 1n } : { number: a.blockNumber, hash: o.hash ?? `0x${'11'.repeat(32)}` },
  } as never;
}

test('deployment identity: wrong chain, restarted node and unreachable RPC are detected', async () => {
  const c = parseRuntimeConfig(goodConfig);
  assert.deepEqual((await checkDeployment(chainClient({ chainId: 1 }), c)).ok, false);
  const reset = await checkDeployment(chainClient({ head: 0n }), c);
  assert.equal(reset.ok === false && reset.reason, 'STALE_DEPLOYMENT');
  const rehash = await checkDeployment(chainClient({ hash: `0x${'22'.repeat(32)}` }), c);
  assert.equal(rehash.ok === false && rehash.reason, 'STALE_DEPLOYMENT');
  const down = await checkDeployment(chainClient({ fail: true }), c);
  assert.equal(down.ok === false && down.reason, 'UNREACHABLE');
});

// ------------------------------------------------------------------ inputs

test('amount and slippage parsing: no zero, no junk, no excess precision, bounded slippage', () => {
  assert.deepEqual(parseTokenAmount('1.5', 18), { ok: true, value: 1_500_000_000_000_000_000n });
  for (const bad of ['', '0', '0.0', '-1', '1e3', 'abc', '1.1234567']) assert.equal(parseTokenAmount(bad, 6).ok, false, bad);
  assert.deepEqual(parseSwapSlippage('0.5'), { ok: true, bps: 50n, pct: '0.5', high: false });
  for (const bad of ['11', '5.01', '0.001', '0', '0.09']) assert.equal(parseSwapSlippage(bad).ok, false, bad);
  const q = { blockNumber: 100n, blockTimestamp: 1_000n } as never;
  assert.equal(isQuoteStale(q, { number: 102n, timestamp: 1_030n }), false);
  assert.equal(isQuoteStale(q, { number: 104n, timestamp: 1_030n }), true);
  assert.equal(isQuoteStale(q, { number: 101n, timestamp: 1_061n }), true);
});

test('range presets are aligned and wording never calls out-of-range a loss', () => {
  for (const preset of ['NARROW', 'MEDIUM', 'WIDE'] as const) {
    const r = presetTicks(-196_257, 60, preset);
    assert.ok(r.tickLower % 60 === 0, `lower ${r.tickLower} aligned`); // === treats -0 as 0
    assert.ok(r.tickUpper % 60 === 0, `upper ${r.tickUpper} aligned`);
    assert.ok(r.tickLower < -196_257 && r.tickUpper > -196_257);
  }
  for (const k of ['range.body.BELOW_RANGE', 'range.body.ABOVE_RANGE'] as const) {
    assert.match(STRINGS[k].en, /not a loss/);
    assert.match(STRINGS[k].vi, /không phải khoản lỗ/);
  }
});

// ------------------------------------------------------------------ executor (fake wallet + chain)

const plan = (o: Partial<TransactionPlan> = {}): TransactionPlan => ({
  kind: 'swapExactInputSingle',
  chainId: 31337,
  from: user,
  to: '0x00000000000000000000000000000000000000a4',
  data: '0x1234',
  value: 0n,
  summary: 'swap',
  risk: 'LOW',
  warnings: [],
  ...o,
});

function deps(o: { sim?: 'ok' | Hex; send?: 'ok' | 'reject' | 'rpc'; receipt?: 'success' | 'reverted' | 'timeout'; walletChain?: number; account?: string | undefined }) {
  const calls = { send: 0 };
  const client = {
    getChainId: async () => 31337,
    getCode: async () => '0x60',
    getBlock: async () => ({ number: 5n, timestamp: 1n }),
    call: async () => {
      if (o.sim !== undefined && o.sim !== 'ok') throw Object.assign(new Error('execution reverted'), { data: o.sim });
      return { data: '0x' };
    },
    estimateGas: async () => 1n,
    waitForTransactionReceipt: async () => {
      if (o.receipt === 'timeout') throw new Error('timeout');
      return { status: o.receipt ?? 'success', blockNumber: 6n, gasUsed: 100n };
    },
  };
  const d: ExecutorDeps = {
    client: client as never,
    send: async () => {
      calls.send++;
      if (o.send === 'reject') throw Object.assign(new Error('User rejected'), { code: 4001 });
      if (o.send === 'rpc') throw new Error('nonce too low');
      return HASH;
    },
    walletChainId: async () => o.walletChain ?? 31337,
    walletAccount: () => ('account' in o ? (o.account as never) : user),
    expectedChainId: 31337,
    receiptTimeoutMs: 1_000,
    checkDeployment: async () => ({ ok: true, head: 5n }),
  };
  return { d, calls };
}

async function run(o: Parameters<typeof deps>[0], approvals: TransactionPlan[] = []) {
  const { d, calls } = deps(o);
  const states: string[] = [];
  const activity: ActivityEntry[] = [];
  const final = await executeOperation(d, 'op', { approvals, main: plan() }, (s) => states.push(s.state), (e) => activity.push(e));
  return { final, states, activity, calls };
}

test('executor: confirmed path passes through SUBMITTED; activity records the receipt', async () => {
  const r = await run({}, [plan({ kind: 'erc20Approve' })]);
  assert.equal(r.final.state, 'CONFIRMED');
  assert.deepEqual(r.states, ['VALIDATING', 'NEEDS_APPROVAL', 'SIMULATING', 'AWAITING_WALLET', 'SUBMITTED', 'CONFIRMING', 'CONFIRMED']);
  assert.equal(r.calls.send, 2);
  assert.deepEqual(r.activity.map((a) => [a.kind, a.state, a.blockNumber]), [['erc20Approve', 'CONFIRMED', 6n], ['swapExactInputSingle', 'CONFIRMED', 6n]]);
});

test('executor: validation and simulation failures never reach the wallet', async () => {
  const noWallet = await run({ account: undefined });
  assert.deepEqual([noWallet.final.state, noWallet.final.failure?.code, noWallet.calls.send], ['FAILED', 'NO_WALLET', 0]);
  const other = await run({ account: '0x0000000000000000000000000000000000000b0b' });
  assert.equal(other.final.failure?.code, 'ACCOUNT_CHANGED');
  const chain = await run({ walletChain: 1 });
  assert.deepEqual([chain.final.failure?.code, chain.calls.send], ['WRONG_CHAIN', 0]);
  const revert = encodeErrorResult({ abi: parseAbi(['error V4TooLittleReceived(uint256,uint256)']), errorName: 'V4TooLittleReceived', args: [2n, 1n] });
  const sim = await run({ sim: revert });
  assert.deepEqual([sim.final.state, sim.final.failure?.kind, sim.final.failure?.code, sim.calls.send], ['FAILED', 'SIMULATION_REVERTED', 'SLIPPAGE_CONSTRAINT', 0]);
});

test('executor: rejection, RPC error, mined revert and unknown outcome are distinct', async () => {
  const rej = await run({ send: 'reject' });
  assert.deepEqual([rej.final.state, rej.activity.length], ['REJECTED', 0]);
  const rpc = await run({ send: 'rpc' });
  assert.deepEqual([rpc.final.state, rpc.final.failure?.kind], ['FAILED', 'RPC']);
  const mined = await run({ receipt: 'reverted' });
  assert.deepEqual([mined.final.state, mined.final.failure?.kind, mined.activity[0]?.state], ['FAILED', 'MINED_REVERTED', 'FAILED']);
  const unknown = await run({ receipt: 'timeout' });
  assert.deepEqual([unknown.final.state, unknown.activity[0]?.state, unknown.final.hash], ['UNKNOWN', 'UNKNOWN', HASH]);
  const rejApproval = await run({ send: 'reject' }, [plan({ kind: 'permit2Approve' })]);
  assert.deepEqual([rejApproval.final.state, rejApproval.calls.send], ['REJECTED', 1]);
});
