import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeErrorResult, parseAbi, type Hex } from 'viem';
import { executeOperation, type ExecutorDeps } from '../src/app/executor.ts';
import type { PlanKind, TransactionPlan } from '../../../packages/sdk/src/index.ts';

/**
 * p5fix-05 (Bug 2): every transaction the app can send (swap, mint, add liquidity, decrease, collect, close NFT and
 * each approval step) is simulated with eth_call BEFORE the wallet is asked. A simulated revert ends the operation as
 * FAILED / SIMULATION_REVERTED and the wallet is never called, so no gas is spent on a transaction that would fail.
 */
const user = '0x00000000000000000000000000000000000a11ce' as const;
const HASH = `0x${'ab'.repeat(32)}` as Hex;

const MAIN_KINDS: readonly PlanKind[] = [
  'swapExactInputSingle',
  'swapExactOutputSingle',
  'mintPosition',
  'increaseLiquidity',
  'decreaseLiquidity',
  'collectFees',
  'burnPosition',
];
const APPROVAL_KINDS: readonly PlanKind[] = ['erc20Approve', 'permit2Approve', 'nftApprove', 'nftSetApprovalForAll'];

const plan = (kind: PlanKind): TransactionPlan => ({
  kind,
  chainId: 31337,
  from: user,
  to: '0x00000000000000000000000000000000000000a4',
  data: '0x1234',
  value: 0n,
  summary: kind,
  risk: 'LOW',
  warnings: [],
});

const deadlinePassed = encodeErrorResult({ abi: parseAbi(['error DeadlinePassed(uint256 deadline)']), errorName: 'DeadlinePassed', args: [1_795_059_936n] });
const routerDeadline = encodeErrorResult({ abi: parseAbi(['error TransactionDeadlinePassed()']), errorName: 'TransactionDeadlinePassed' });

/** `reverting` lists the call indexes (0-based, in simulation order) that revert with `data`. */
function harness(reverting: ReadonlySet<number>, data: Hex) {
  const seen = { call: 0, send: 0 };
  const client = {
    getChainId: async () => 31337,
    getCode: async () => '0x60',
    getBlock: async () => ({ number: 5n, timestamp: 1n }),
    call: async () => {
      const i = seen.call++;
      if (reverting.has(i)) throw Object.assign(new Error('execution reverted'), { data });
      return { data: '0x' };
    },
    estimateGas: async () => 1n,
    waitForTransactionReceipt: async () => ({ status: 'success', blockNumber: 6n, gasUsed: 100n }),
  };
  const d: ExecutorDeps = {
    client: client as never,
    send: async () => {
      seen.send++;
      return HASH;
    },
    walletChainId: async () => 31337,
    walletAccount: () => user,
    expectedChainId: 31337,
    receiptTimeoutMs: 1_000,
    checkDeployment: async () => ({ ok: true, head: 5n }),
  };
  return { d, seen };
}

for (const kind of MAIN_KINDS) {
  for (const [label, data, code] of [
    ['PositionManager DeadlinePassed', deadlinePassed, 'EXPIRED_DEADLINE'],
    ['UniversalRouter TransactionDeadlinePassed', routerDeadline, 'EXPIRED_DEADLINE'],
  ] as const) {
    test(`simulation first: ${kind} reverting with ${label} never reaches the wallet`, async () => {
      const { d, seen } = harness(new Set([0]), data);
      const final = await executeOperation(d, 'op', { approvals: [], main: plan(kind) }, () => {}, () => {});
      assert.equal(seen.call, 1, 'the plan was simulated');
      assert.equal(seen.send, 0, 'nothing was sent to the wallet');
      assert.deepEqual([final.state, final.failure?.kind, final.failure?.code], ['FAILED', 'SIMULATION_REVERTED', code]);
      assert.match(final.failure?.message ?? '', /nothing was sent/);
    });
  }
}

for (const kind of APPROVAL_KINDS) {
  test(`simulation first: a reverting ${kind} step stops the operation before any wallet request`, async () => {
    const { d, seen } = harness(new Set([0]), deadlinePassed);
    const final = await executeOperation(d, 'op', { approvals: [plan(kind)], main: plan('mintPosition') }, () => {}, () => {});
    assert.equal(seen.send, 0);
    assert.equal(seen.call, 1, 'the main transaction is not even simulated after a failed approval');
    assert.deepEqual([final.state, final.failure?.kind], ['FAILED', 'SIMULATION_REVERTED']);
  });
}

test('simulation first: approval passes, main reverts -> only the approval was sent, the main is not', async () => {
  const { d, seen } = harness(new Set([1]), deadlinePassed);
  const final = await executeOperation(d, 'op', { approvals: [plan('erc20Approve')], main: plan('mintPosition') }, () => {}, () => {});
  assert.equal(seen.call, 2, 'approval and main were both simulated');
  assert.equal(seen.send, 1, 'only the approval reached the wallet');
  assert.deepEqual([final.state, final.failure?.kind, final.failure?.code], ['FAILED', 'SIMULATION_REVERTED', 'EXPIRED_DEADLINE']);
});

test('simulation first: every plan kind that succeeds in simulation is sent exactly once (control)', async () => {
  for (const kind of [...MAIN_KINDS, ...APPROVAL_KINDS]) {
    const { d, seen } = harness(new Set(), deadlinePassed);
    const final = await executeOperation(d, 'op', { approvals: [], main: plan(kind) }, () => {}, () => {});
    assert.equal(final.state, 'CONFIRMED', kind);
    assert.deepEqual([seen.call, seen.send], [1, 1], kind);
  }
});
