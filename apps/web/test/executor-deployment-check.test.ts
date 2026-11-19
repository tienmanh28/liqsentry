import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Hex } from 'viem';
import { executeOperation, type ExecutorDeps } from '../src/app/executor.ts';
import type { DeploymentCheck } from '../src/config/runtime.ts';
import { explainError } from '../src/lib/errors.ts';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';

/**
 * rvb-04 (Review B, B-I4). The page polls the deployment identity every 15 s, so a node restart can sit
 * unnoticed for up to 15 s while the Send button is still enabled. executeOperation therefore re-checks the
 * deployment itself, right before anything is simulated or sent, outside that polling loop.
 */
const user = '0x00000000000000000000000000000000000a11ce' as const;
const HASH = `0x${'ab'.repeat(32)}` as Hex;

const plan = (kind: TransactionPlan['kind'] = 'mintPosition'): TransactionPlan => ({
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

function harness(check: () => Promise<DeploymentCheck>) {
  const seen = { check: 0, call: 0, send: 0, order: [] as string[] };
  const client = {
    getChainId: async () => 31337,
    getCode: async () => '0x60',
    getBlock: async () => ({ number: 5n, timestamp: 1n }),
    call: async () => {
      seen.call++;
      seen.order.push('simulate');
      return { data: '0x' };
    },
    estimateGas: async () => 1n,
    waitForTransactionReceipt: async () => ({ status: 'success', blockNumber: 6n, gasUsed: 100n }),
  };
  const d: ExecutorDeps = {
    client: client as never,
    send: async () => {
      seen.send++;
      seen.order.push('send');
      return HASH;
    },
    walletChainId: async () => 31337,
    walletAccount: () => user,
    expectedChainId: 31337,
    receiptTimeoutMs: 1_000,
    checkDeployment: async () => {
      seen.check++;
      seen.order.push('check');
      return check();
    },
  };
  return { d, seen };
}

const ok = async (): Promise<DeploymentCheck> => ({ ok: true, head: 5n });

for (const reason of ['STALE_DEPLOYMENT', 'WRONG_CHAIN', 'INVALID', 'UNREACHABLE'] as const) {
  test(`B-I4: a deployment check failing with ${reason} stops the operation before any simulation or wallet request`, async () => {
    const { d, seen } = harness(async () => ({ ok: false, reason, detail: 'x' }));
    for (const approvals of [[], [plan('erc20Approve')]]) {
      seen.call = seen.send = 0;
      const final = await executeOperation(d, 'op', { approvals, main: plan() }, () => {}, () => {});
      assert.equal(final.state, 'FAILED');
      assert.equal(seen.call, 0, 'nothing was simulated');
      assert.equal(seen.send, 0, 'the wallet was never asked');
      assert.match(final.failure?.message ?? '', /nothing was sent/);
    }
  });
}

test('B-I4: a restarted node (STALE_DEPLOYMENT) reports a stale-deployment code, not a generic error', async () => {
  const { d } = harness(async () => ({ ok: false, reason: 'STALE_DEPLOYMENT', detail: 'block 1 hash changed (node restarted or different chain)' }));
  const final = await executeOperation(d, 'op', { approvals: [], main: plan() }, () => {}, () => {});
  assert.deepEqual([final.state, final.failure?.kind, final.failure?.code], ['FAILED', 'VALIDATION', 'STALE_DEPLOYMENT']);
});

test('B-I4: the check throwing is a failure too (never treated as "fine")', async () => {
  const { d, seen } = harness(async () => {
    throw new Error('boom');
  });
  const final = await executeOperation(d, 'op', { approvals: [], main: plan() }, () => {}, () => {});
  assert.equal(final.state, 'FAILED');
  assert.equal(seen.send, 0);
  assert.equal(seen.call, 0);
});

test('B-I4: a healthy deployment runs the check exactly once, BEFORE the first simulation, then sends (control)', async () => {
  const { d, seen } = harness(ok);
  const final = await executeOperation(d, 'op', { approvals: [plan('erc20Approve')], main: plan() }, () => {}, () => {});
  assert.equal(final.state, 'CONFIRMED');
  assert.equal(seen.check, 1);
  assert.deepEqual(seen.order, ['check', 'simulate', 'send', 'simulate', 'send']);
});

test('B-I4: validation failures that need no network (no wallet) do not even reach the check', async () => {
  const { d, seen } = harness(ok);
  const final = await executeOperation({ ...d, walletAccount: () => undefined }, 'op', { approvals: [], main: plan() }, () => {}, () => {});
  assert.equal(final.failure?.code, 'NO_WALLET');
  assert.equal(seen.check, 0);
});

test('B-I4 wording: stale-deployment and unreachable sentences exist in VI and EN, Easy hides the code, Expert keeps it', () => {
  for (const [code, vi, en] of [
    ['STALE_DEPLOYMENT', /khởi động lại|Anvil/i, /restart|Anvil/i],
    ['DEPLOYMENT_INVALID', /khởi động lại|Anvil|không khớp/i, /restart|Anvil|match/i],
    ['DEPLOYMENT_UNREACHABLE', /RPC|kết nối/i, /RPC|connect/i],
  ] as const) {
    const text = `${code}: deployment check failed before sending: detail (nothing was sent)`;
    const sVi = explainError(text, 'vi', 'easy');
    const sEn = explainError(text, 'en', 'easy');
    assert.notEqual(sVi, text, code);
    assert.notEqual(sEn, text, code);
    assert.match(sVi, vi);
    assert.match(sEn, en);
    assert.ok(!sVi.includes(code) && !sEn.includes(code), 'Easy hides the technical code');
    for (const [lang, s] of [['vi', sVi], ['en', sEn]] as const) {
      const expert = explainError(text, lang, 'expert');
      assert.ok(expert.startsWith(s));
      assert.ok(expert.includes(text));
    }
  }
});
