import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeAbiParameters, decodeFunctionData, getAddress, zeroAddress, type Hex } from 'viem';
import {
  DEPRECATED_ACTIONS,
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildIncreaseLiquidity,
  buildMintPosition,
  createPoolKey,
  decodePositionInfo,
  positionManagerAbi,
  type PositionContext,
} from '../src/index.ts';
import { A, B, C, deployment, throwsCode } from './helpers.ts';

const key = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const owner = getAddress('0x5555555555555555555555555555555555555555');
const operator = getAddress('0x6666666666666666666666666666666666666666');
const now = 1_000_000n;
const timing = { deadline: now + 300n, now } as const;

const ctx = (o: Partial<PositionContext> = {}): PositionContext => ({
  chainId: deployment.chainId,
  tokenId: 7n,
  caller: owner,
  owner,
  approved: zeroAddress,
  callerIsOperator: false,
  role: 'owner',
  poolKey: key,
  tickLower: -600,
  tickUpper: 600,
  liquidity: 10n ** 16n,
  hasSubscriber: false,
  subscriber: zeroAddress,
  readAtBlock: 1n,
  ...o,
});

function decodePosm(data: Hex) {
  const call = decodeFunctionData({ abi: positionManagerAbi, data });
  assert.equal(call.functionName, 'modifyLiquidities');
  const [unlockData, deadline] = call.args as readonly [Hex, bigint];
  const [actions, params] = decodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], unlockData);
  for (const dep of Object.values(DEPRECATED_ACTIONS)) {
    assert.ok(!actions.slice(2).match(/../g)?.includes(dep.toString(16).padStart(2, '0')), 'deprecated action emitted');
  }
  return { actions, params, deadline };
}

test('mint: MINT_POSITION + SETTLE_PAIR, owner = caller by default, exact params', () => {
  const p = buildMintPosition({ deployment, poolKey: key, tickLower: -600, tickUpper: 600, liquidity: 10n ** 16n, amount0Max: 11n, amount1Max: 22n, caller: owner, ...timing });
  assert.equal(p.to, deployment.positionManager);
  const { actions, params, deadline } = decodePosm(p.data);
  assert.equal(actions, '0x020d');
  assert.equal(deadline, timing.deadline);
  const m = decodeAbiParameters(
    [{ type: 'tuple', components: [{ name: 'c0', type: 'address' }, { name: 'c1', type: 'address' }, { name: 'fee', type: 'uint24' }, { name: 'ts', type: 'int24' }, { name: 'hooks', type: 'address' }] },
      { type: 'int24' }, { type: 'int24' }, { type: 'uint256' }, { type: 'uint128' }, { type: 'uint128' }, { type: 'address' }, { type: 'bytes' }],
    params[0] as Hex,
  );
  assert.deepEqual(m.slice(1), [-600, 600, 10n ** 16n, 11n, 22n, owner, '0x']);
  throwsCode(() => buildMintPosition({ deployment, poolKey: key, tickLower: -601, tickUpper: 600, liquidity: 1n, amount0Max: 1n, amount1Max: 1n, caller: owner, ...timing }), 'INVALID_TICK_RANGE');
  throwsCode(() => buildMintPosition({ deployment, poolKey: key, tickLower: -600, tickUpper: 600, liquidity: 0n, amount0Max: 1n, amount1Max: 1n, caller: owner, ...timing }), 'INVALID_INPUT');
  throwsCode(() => buildMintPosition({ deployment, poolKey: key, tickLower: -600, tickUpper: 600, liquidity: 1n, amount0Max: 1n, amount1Max: 1n, caller: owner, recipient: C, ...timing }), 'UNSAFE_RECIPIENT');
});

test('unauthorized caller is refused before any calldata exists', () => {
  const c = ctx({ caller: getAddress(C), role: 'none' });
  throwsCode(() => buildCollectFees({ deployment, context: c, ...timing }), 'UNAUTHORIZED_POSITION');
  throwsCode(() => buildDecreaseLiquidity({ deployment, context: c, liquidity: 1n, amount0Min: 1n, amount1Min: 1n, ...timing }), 'UNAUTHORIZED_POSITION');
  throwsCode(() => buildBurnPosition({ deployment, context: c, amount0Min: 1n, amount1Min: 1n, ...timing }), 'UNAUTHORIZED_POSITION');
  throwsCode(() => buildIncreaseLiquidity({ deployment, context: c, liquidity: 1n, amount0Max: 1n, amount1Max: 1n, ...timing }), 'UNAUTHORIZED_POSITION');
  throwsCode(() => buildCollectFees({ deployment: { ...deployment, chainId: 1 }, context: ctx(), ...timing }), 'WRONG_CHAIN');
});

test('operator withdrawals pay the NFT OWNER by default; redirect needs acknowledgement', () => {
  const c = ctx({ caller: operator, role: 'operator', callerIsOperator: true });
  const p = buildDecreaseLiquidity({ deployment, context: c, liquidity: 10n ** 15n, amount0Min: 5n, amount1Min: 6n, ...timing });
  assert.equal(p.from, operator);
  const { actions, params } = decodePosm(p.data);
  assert.equal(actions, '0x0111');
  const [c0, c1, to] = decodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'address' }], params[1] as Hex);
  assert.deepEqual([c0, c1, to], [key.currency0, key.currency1, owner]);
  assert.ok(p.warnings.some((w) => w.includes('acting as operator')));
  throwsCode(() => buildCollectFees({ deployment, context: c, recipient: operator, ...timing }), 'UNSAFE_RECIPIENT');
  throwsCode(() => buildDecreaseLiquidity({ deployment, context: c, liquidity: 10n ** 17n, amount0Min: 1n, amount1Min: 1n, ...timing }), 'INVALID_INPUT');
});

test('increase: INCREASE + CLOSE_CURRENCY x2; non-owner must acknowledge receiving fees', () => {
  const p = buildIncreaseLiquidity({ deployment, context: ctx(), liquidity: 5n, amount0Max: 7n, amount1Max: 8n, ...timing });
  const { actions, params } = decodePosm(p.data);
  assert.equal(actions, '0x001212');
  assert.deepEqual(decodeAbiParameters([{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint128' }, { type: 'uint128' }, { type: 'bytes' }], params[0] as Hex), [7n, 5n, 7n, 8n, '0x']);
  const op = ctx({ caller: operator, role: 'operator', callerIsOperator: true });
  throwsCode(() => buildIncreaseLiquidity({ deployment, context: op, liquidity: 5n, amount0Max: 7n, amount1Max: 8n, ...timing }), 'UNSAFE_RECIPIENT');
  const ack = buildIncreaseLiquidity({ deployment, context: op, liquidity: 5n, amount0Max: 7n, amount1Max: 8n, acknowledgeFeesToCaller: true, ...timing });
  assert.equal(ack.risk, 'HIGH');
});

test('collect: DECREASE(0) + TAKE_PAIR; refused on L=0; subscriber warning', () => {
  const p = buildCollectFees({ deployment, context: ctx({ hasSubscriber: true, subscriber: getAddress(C) }), ...timing });
  const { actions, params } = decodePosm(p.data);
  assert.equal(actions, '0x0111');
  assert.deepEqual(decodeAbiParameters([{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint128' }, { type: 'uint128' }, { type: 'bytes' }], params[0] as Hex), [7n, 0n, 0n, 0n, '0x']);
  assert.ok(p.warnings.some((w) => w.includes('subscriber')));
  throwsCode(() => buildCollectFees({ deployment, context: ctx({ liquidity: 0n }), ...timing }), 'UNSUPPORTED_OPERATION');
});

test('burn: BURN + TAKE_PAIR; zero minimums need opt-in while L > 0', () => {
  const p = buildBurnPosition({ deployment, context: ctx(), amount0Min: 1n, amount1Min: 2n, ...timing });
  assert.equal(decodePosm(p.data).actions, '0x0311');
  throwsCode(() => buildBurnPosition({ deployment, context: ctx(), amount0Min: 0n, amount1Min: 0n, ...timing }), 'SLIPPAGE_CONSTRAINT');
  buildBurnPosition({ deployment, context: ctx({ liquidity: 0n }), amount0Min: 0n, amount1Min: 0n, ...timing });
  throwsCode(() => buildBurnPosition({ deployment, context: ctx(), amount0Min: 1n, amount1Min: 1n, deadline: now, now }), 'EXPIRED_DEADLINE');
});

test('PositionInfo decoding (24-bit signed ticks, subscriber flag)', () => {
  const pack = (lower: number, upper: number, sub: number) =>
    (BigInt.asUintN(24, BigInt(upper)) << 32n) | (BigInt.asUintN(24, BigInt(lower)) << 8n) | BigInt(sub);
  assert.deepEqual(decodePositionInfo(pack(-202260, -190260, 0)), { tickLower: -202260, tickUpper: -190260, hasSubscriber: false });
  assert.deepEqual(decodePositionInfo(pack(190200, 202200, 1)), { tickLower: 190200, tickUpper: 202200, hasSubscriber: true });
});
