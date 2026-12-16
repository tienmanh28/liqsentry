import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeAbiParameters, decodeFunctionData, getAddress, maxUint256, type Hex } from 'viem';
import {
  Actions,
  buildExactInputSingle,
  buildExactOutputSingle,
  createPoolKey,
  permit2Abi,
  erc20Abi,
  planNftApprove,
  planNftOperator,
  planPermit2Approvals,
  positionManagerAbi,
  universalRouterAbi,
  type Permit2State,
} from '../src/index.ts';
import { A, B, C, deployment, throwsCode } from './helpers.ts';

const key = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const caller = '0x4444444444444444444444444444444444444444';
const now = 1_000_000n;
const base = { deployment, poolKey: key, caller, deadline: now + 600n, now } as const;

function decodeRouter(data: Hex) {
  const call = decodeFunctionData({ abi: universalRouterAbi, data });
  assert.equal(call.functionName, 'execute');
  const [commands, inputs, deadline] = call.args;
  assert.equal(commands, '0x10');
  assert.equal(inputs.length, 1);
  const [actions, params] = decodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], inputs[0] as Hex);
  return { actions, params, deadline };
}

test('exact-in: router target, V4_SWAP, actions 06/0b/0f, params round-trip', () => {
  const plan = buildExactInputSingle({ ...base, tokenIn: A, amountIn: 10n ** 18n, minAmountOut: 2_900_000_000n });
  assert.equal(plan.to, deployment.universalRouter);
  assert.equal(plan.from, getAddress(caller));
  assert.equal(plan.value, 0n);
  assert.equal(plan.risk, 'LOW');
  const { actions, params, deadline } = decodeRouter(plan.data);
  assert.equal(actions, '0x060b0f');
  assert.equal(deadline, now + 600n);
  const [swap] = decodeAbiParameters(
    [{ type: 'tuple', components: [
      { name: 'poolKey', type: 'tuple', components: [
        { name: 'currency0', type: 'address' }, { name: 'currency1', type: 'address' }, { name: 'fee', type: 'uint24' },
        { name: 'tickSpacing', type: 'int24' }, { name: 'hooks', type: 'address' }] },
      { name: 'zeroForOne', type: 'bool' }, { name: 'amountIn', type: 'uint128' }, { name: 'amountOutMinimum', type: 'uint128' },
      { name: 'minHopPriceX36', type: 'uint256' }, { name: 'hookData', type: 'bytes' }] }],
    params[0] as Hex,
  );
  assert.equal(swap.zeroForOne, true);
  assert.equal(swap.amountIn, 10n ** 18n);
  assert.equal(swap.amountOutMinimum, 2_900_000_000n);
  assert.equal(swap.poolKey.fee, 3000);
  const [cur, amt, payerIsUser] = decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }, { type: 'bool' }], params[1] as Hex);
  assert.deepEqual([cur, amt, payerIsUser], [key.currency0, 10n ** 18n, true]);
  const [out, min] = decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], params[2] as Hex);
  assert.deepEqual([out, min], [key.currency1, 2_900_000_000n]);
});

test('exact-in refuses minAmountOut = 0 unless explicitly allowed (then HIGH risk)', () => {
  throwsCode(() => buildExactInputSingle({ ...base, tokenIn: A, amountIn: 1n, minAmountOut: 0n }), 'SLIPPAGE_CONSTRAINT');
  const p = buildExactInputSingle({ ...base, tokenIn: A, amountIn: 1n, minAmountOut: 0n, allowZeroMinAmountOut: true });
  assert.equal(p.risk, 'HIGH');
  assert.ok(p.warnings.some((w) => w.includes('no price protection')));
});

test('exact-out: actions 08/0c/0f, bounded input', () => {
  const plan = buildExactOutputSingle({ ...base, tokenIn: B, amountOut: 10n ** 18n, maxAmountIn: 3_100_000_000n });
  const { actions, params } = decodeRouter(plan.data);
  assert.equal(actions, '0x080c0f');
  const [cur, max] = decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], params[1] as Hex);
  assert.deepEqual([cur, max], [key.currency1, 3_100_000_000n]);
  throwsCode(() => buildExactOutputSingle({ ...base, tokenIn: B, amountOut: 0n, maxAmountIn: 1n }), 'INVALID_INPUT');
});

test('input validation: amounts, deadline, foreign token', () => {
  throwsCode(() => buildExactInputSingle({ ...base, tokenIn: A, amountIn: 0n, minAmountOut: 1n }), 'INVALID_INPUT');
  throwsCode(() => buildExactInputSingle({ ...base, tokenIn: A, amountIn: 1n << 128n, minAmountOut: 1n }), 'INVALID_INPUT');
  throwsCode(() => buildExactInputSingle({ ...base, deadline: now, tokenIn: A, amountIn: 1n, minAmountOut: 1n }), 'EXPIRED_DEADLINE');
  throwsCode(() => buildExactInputSingle({ ...base, tokenIn: C, amountIn: 1n, minAmountOut: 1n }), 'INVALID_POOL');
});

test('recipient policy: sentinels, protocol/token contracts, foreign needs ack + fresh check', () => {
  const ok = { ...base, tokenIn: A, amountIn: 1n, minAmountOut: 1n } as const;
  for (const bad of ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', deployment.positionManager, deployment.universalRouter, key.currency1]) {
    throwsCode(() => buildExactInputSingle({ ...ok, recipient: bad, acknowledgeForeignRecipient: true }), 'UNSAFE_RECIPIENT');
  }
  throwsCode(() => buildExactInputSingle({ ...ok, recipient: C }), 'UNSAFE_RECIPIENT');
  throwsCode(() => buildExactInputSingle({ ...ok, recipient: C, acknowledgeForeignRecipient: true }), 'MISSING_REQUIRED_DATA');
  const contract = { address: getAddress(C), isContract: true } as const;
  throwsCode(() => buildExactInputSingle({ ...ok, recipient: C, acknowledgeForeignRecipient: true, recipientCheck: contract }), 'UNSAFE_RECIPIENT');
  const eoa = { address: getAddress(C), isContract: false } as const;
  const p = buildExactInputSingle({ ...ok, recipient: C, acknowledgeForeignRecipient: true, recipientCheck: eoa });
  assert.equal(p.risk, 'HIGH');
  const { actions, params } = decodeRouter(p.data);
  assert.equal(actions, '0x060b0e'); // TAKE(output, recipient, OPEN_DELTA)
  const [cur, to, amt] = decodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'uint256' }], params[2] as Hex);
  assert.deepEqual([cur, to, amt], [key.currency1, getAddress(C), 0n]);
  // Same as default: no ack needed, TAKE_ALL kept.
  assert.equal(decodeRouter(buildExactInputSingle({ ...ok, recipient: caller }).data).actions, '0x060b0f');
});

// ------------------------------------------------------------------ approvals

const state = (o: Partial<Permit2State>): Permit2State => ({
  token: getAddress(A),
  owner: getAddress(caller),
  spender: deployment.universalRouter,
  balance: 10n ** 20n,
  erc20AllowanceToPermit2: 0n,
  permit2Amount: 0n,
  permit2Expiration: 0n,
  permit2Nonce: 0n,
  ...o,
});

test('approval plan: exact two layers, nothing when sufficient, expired L2 renewed', () => {
  const both = planPermit2Approvals({ deployment, state: state({}), required: 5n, now });
  assert.equal(both.steps.length, 2);
  const l1 = decodeFunctionData({ abi: erc20Abi, data: both.steps[0]!.data });
  assert.deepEqual(l1.args, [deployment.permit2, 5n]);
  assert.equal(both.steps[0]!.to, getAddress(A));
  const l2 = decodeFunctionData({ abi: permit2Abi, data: both.steps[1]!.data });
  assert.deepEqual(l2.args, [getAddress(A), deployment.universalRouter, 5n, Number(now + 600n)]);
  assert.equal(both.risk, 'LOW');
  const none = planPermit2Approvals({ deployment, state: state({ erc20AllowanceToPermit2: 5n, permit2Amount: 5n, permit2Expiration: now + 600n }), required: 5n, now });
  assert.equal(none.steps.length, 0);
  const expired = planPermit2Approvals({ deployment, state: state({ erc20AllowanceToPermit2: 5n, permit2Amount: 5n, permit2Expiration: now }), required: 5n, now });
  assert.equal(expired.steps.length, 1);
  assert.equal(expired.steps[0]!.kind, 'permit2Approve');
});

test('approval plan: enough amount but 10 s left is renewed, not reused (P7-FIX AUD-03)', () => {
  const nearExpiry = planPermit2Approvals({ deployment, state: state({ erc20AllowanceToPermit2: 5n, permit2Amount: 5n, permit2Expiration: now + 10n }), required: 5n, now });
  assert.equal(nearExpiry.steps.length, 1);
  assert.equal(nearExpiry.steps[0]!.kind, 'permit2Approve');
  const l2 = decodeFunctionData({ abi: permit2Abi, data: nearExpiry.steps[0]!.data });
  assert.deepEqual(l2.args, [getAddress(A), deployment.universalRouter, 5n, Number(now + 600n)]);
});

test('approval plan: balance shortfall reported, unlimited needs a reason', () => {
  throwsCode(() => planPermit2Approvals({ deployment, state: state({ balance: 4n }), required: 5n, now }), 'INSUFFICIENT_BALANCE');
  throwsCode(() => planPermit2Approvals({ deployment, state: state({}), required: 5n, now, unlimited: { reason: 'x' } }), 'INVALID_INPUT');
  const u = planPermit2Approvals({ deployment, state: state({}), required: 5n, now, unlimited: { reason: 'market maker hot path' } });
  assert.equal(u.risk, 'HIGH');
  assert.equal(decodeFunctionData({ abi: erc20Abi, data: u.steps[0]!.data }).args[1], maxUint256);
});

test('NFT approvals: single-token is HIGH-risk but allowed; ApprovalForAll needs opt-in', () => {
  const a = planNftApprove(deployment, caller, 7n, C);
  assert.equal(a.risk, 'HIGH');
  assert.deepEqual(decodeFunctionData({ abi: positionManagerAbi, data: a.data }).args, [getAddress(C), 7n]);
  throwsCode(() => planNftOperator(deployment, caller, C, true), 'UNSUPPORTED_OPERATION');
  const revoke = planNftOperator(deployment, caller, C, false);
  assert.equal(revoke.risk, 'LOW');
  const grant = planNftOperator(deployment, caller, C, true, { reason: 'vault strategy contract' });
  assert.ok(grant.warnings[0]?.includes('future'));
  void Actions;
});
