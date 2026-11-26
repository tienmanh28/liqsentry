import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeErrorResult, encodeFunctionResult, getAddress, zeroAddress, type Hex } from 'viem';
import {
  LiqSentryError,
  PositionEventIndex,
  assessPositionRisk,
  buildExactInputSingle,
  createPoolKey,
  planRiskFlags,
  quoteAge,
  quoteExactInputSingle,
  quoteExactOutputSingle,
  quoteRiskFlags,
  v4QuoterAbi,
  type IndexClient,
  type PositionView,
  type QuoteResult,
} from '../src/index.ts';
import { A, B, C, deployment, throwsCode } from './helpers.ts';

const key = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const quoter = getAddress('0x00000000000000000000000000000000000000b7');

function quoterClient(result: { amount: bigint } | { revert: Hex }, chainId = deployment.chainId): IndexClient {
  return {
    getChainId: async () => chainId,
    getBlock: async () => ({ number: 100n, timestamp: 5_000n, hash: '0x01' }),
    // A genuine quoter: code present and bound to this deployment's PoolManager (default check, A2-03).
    getCode: async ({ address }: { address: string }) => (address === quoter ? '0x60' : '0x'),
    readContract: async ({ address, functionName }: { address: string; functionName: string }) => {
      assert.deepEqual([address, functionName], [quoter, 'poolManager']);
      return deployment.poolManager;
    },
    call: async ({ to }: { to: string }) => {
      assert.equal(to, quoter);
      if ('revert' in result) {
        const e = new Error('execution reverted') as Error & { data: Hex };
        e.data = result.revert;
        throw e;
      }
      return { data: encodeFunctionResult({ abi: v4QuoterAbi, functionName: 'quoteExactInputSingle', result: [result.amount, 90_000n] }) };
    },
  } as unknown as IndexClient;
}

test('quote result: min-out floored, max-in ceiled, context recorded, no default tolerance', async () => {
  const q = await quoteExactInputSingle(quoterClient({ amount: 9_999n }), deployment, { quoter, poolKey: key, tokenIn: A, amountIn: 10n ** 18n, slippageBps: 50n });
  assert.deepEqual(q.limit, { minAmountOut: 9_949n });
  assert.equal(q.mode, 'EXACT_INPUT');
  assert.equal(q.zeroForOne, true);
  assert.deepEqual([q.blockNumber, q.blockTimestamp, q.gasEstimate, q.quoter], [100n, 5_000n, 90_000n, quoter]);
  const o = await quoteExactOutputSingle(quoterClient({ amount: 9_999n }), deployment, { quoter, poolKey: key, tokenIn: B, amountOut: 10n ** 6n, slippageBps: 50n });
  assert.deepEqual(o.limit, { maxAmountIn: 10_049n });
  assert.equal(o.zeroForOne, false);
  const zero = await quoteExactInputSingle(quoterClient({ amount: 10n }), deployment, { quoter, poolKey: key, tokenIn: A, amountIn: 1n, slippageBps: 0n });
  assert.ok(zero.warnings.some((w) => w.includes('slippage 0')));
  await assert.rejects(
    quoteExactInputSingle(quoterClient({ amount: 1n }), deployment, { quoter, poolKey: key, tokenIn: A, amountIn: 1n, slippageBps: 5_000n }),
    (e) => e instanceof LiqSentryError && e.code === 'SLIPPAGE_CONSTRAINT',
  );
  await assert.rejects(
    quoteExactInputSingle(quoterClient({ amount: 1n }, 1), deployment, { quoter, poolKey: key, tokenIn: A, amountIn: 1n, slippageBps: 5n }),
    (e) => e instanceof LiqSentryError && e.code === 'WRONG_CHAIN',
  );
});

test('quoter failure is decoded through UnexpectedRevertBytes and never called slippage', async () => {
  const inner = encodeErrorResult({ abi: v4QuoterAbi, errorName: 'NotEnoughLiquidity', args: [`0x${'11'.repeat(32)}`] });
  const wrapped = encodeErrorResult({ abi: v4QuoterAbi, errorName: 'UnexpectedRevertBytes', args: [inner] });
  await assert.rejects(
    quoteExactOutputSingle(quoterClient({ revert: wrapped }), deployment, { quoter, poolKey: key, tokenIn: A, amountOut: 10n ** 30n, slippageBps: 50n }),
    (e) =>
      e instanceof LiqSentryError &&
      e.code === 'SIMULATION_REVERTED' &&
      (e.details['revert'] as { inner?: { name?: string } }).inner?.name === 'NotEnoughLiquidity',
  );
});

test('quote freshness: block and time limits', () => {
  const q = { blockNumber: 100n, blockTimestamp: 5_000n } as QuoteResult;
  const limits = { maxBlocks: 2n, maxSeconds: 30n } as const;
  assert.equal(quoteAge(q, { number: 101n, timestamp: 5_012n }, limits).stale, false);
  assert.equal(quoteAge(q, { number: 103n, timestamp: 5_012n }, limits).stale, true);
  assert.equal(quoteAge(q, { number: 101n, timestamp: 5_031n }, limits).stale, true);
  throwsCode(() => quoteAge(q, { number: 99n, timestamp: 5_000n }, limits), 'INVALID_INPUT');
  assert.equal(quoteRiskFlags({ ...q } as QuoteResult, { number: 110n, timestamp: 5_100n }, limits)[0]?.code, 'QUOTE_STALE');
  assert.deepEqual(quoteRiskFlags({ ...q } as QuoteResult, { number: 100n, timestamp: 5_000n }, limits), []);
});

const owner = getAddress('0x00000000000000000000000000000000000a11ce');
const operator = getAddress(C);

function position(o: Partial<PositionView> = {}): PositionView {
  return {
    chainId: deployment.chainId,
    blockNumber: 50n,
    tokenId: 1n,
    positionManager: deployment.positionManager,
    owner,
    approved: zeroAddress,
    poolId: '0x00',
    poolKey: key,
    tickLower: -60,
    tickUpper: 60,
    liquidity: 10n,
    pool: { chainId: deployment.chainId, blockNumber: 50n, poolId: '0x00', poolKey: key, initialized: true, sqrtPriceX96: 1n << 96n, tick: 0, protocolFee: 0, lpFee: 3000, liquidity: 10n },
    rangeStatus: 'IN_RANGE',
    corePosition: { owner: deployment.positionManager, salt: '0x01', liquidity: 10n, feeGrowthInside0LastX128: 0n, feeGrowthInside1LastX128: 0n },
    principal: { amount0: 1n, amount1: 1n, provenance: 'derived' },
    uncollectedFees: { amount0: 0n, amount1: 0n, provenance: 'derived' },
    collectedFeeHistory: { provenance: 'unavailable', note: '' },
    hasSubscriber: false,
    subscriber: zeroAddress,
    ...o,
  } as PositionView;
}

function riskClient(activeOperator: boolean): IndexClient {
  return {
    getChainId: async () => deployment.chainId,
    getBlockNumber: async () => 50n,
    readContract: async ({ functionName }: { functionName: string }) => {
      assert.equal(functionName, 'isApprovedForAll');
      return activeOperator;
    },
  } as unknown as IndexClient;
}

function indexWith(fromDeployment: boolean): PositionEventIndex {
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment });
  const h = (n: number): Hex => `0x${n.toString(16).padStart(64, '0')}` as Hex;
  idx.apply([
    { kind: 'Transfer', from: zeroAddress, to: owner, tokenId: 1n, blockNumber: 1n, blockHash: h(1), logIndex: 0, transactionHash: h(101) },
    { kind: 'Transfer', from: owner, to: getAddress(B), tokenId: 1n, blockNumber: 2n, blockHash: h(2), logIndex: 0, transactionHash: h(102) },
    { kind: 'Transfer', from: getAddress(B), to: owner, tokenId: 1n, blockNumber: 3n, blockHash: h(3), logIndex: 0, transactionHash: h(103) },
    { kind: 'ApprovalForAll', owner, operator, approved: true, blockNumber: 4n, blockHash: h(4), logIndex: 0, transactionHash: h(104) },
  ]);
  return idx;
}

test('risk flags: exact facts, partial coverage and the re-acquired NFT warning', async () => {
  const none = await assessPositionRisk({ client: riskClient(false), deployment, position: position(), currentBlock: 50n });
  assert.deepEqual(none.flags.map((f) => f.code).sort(), ['FEE_ESTIMATE_ONLY', 'UNKNOWN_OPERATOR_HISTORY']);
  const many = await assessPositionRisk({
    client: riskClient(true),
    deployment,
    position: position({ approved: operator, rangeStatus: 'ABOVE_RANGE', hasSubscriber: true, subscriber: operator }),
    index: indexWith(false),
    currentBlock: 60n,
  });
  const codes = many.flags.map((f) => f.code);
  for (const c of ['OUT_OF_RANGE', 'TOKEN_APPROVAL_ACTIVE', 'SUBSCRIBER_PRESENT', 'POSITION_CONTEXT_STALE', 'BROAD_OPERATOR_APPROVAL', 'INCOMPLETE_INDEXING', 'UNKNOWN_OPERATOR_HISTORY', 'NFT_RETURNED_TO_PREVIOUS_OWNER']) {
    assert.ok(codes.includes(c as never), `missing ${c}`);
  }
  assert.deepEqual(many.activeKnownOperators, [operator]);
  const broad = many.flags.find((f) => f.code === 'BROAD_OPERATOR_APPROVAL');
  assert.equal(broad?.confidence, 'exact');
  assert.equal(many.flags.find((f) => f.code === 'NFT_RETURNED_TO_PREVIOUS_OWNER')?.confidence, 'partial');
  const revoked = await assessPositionRisk({ client: riskClient(false), deployment, position: position({ liquidity: 0n, rangeStatus: 'CLOSED' }), index: indexWith(true), currentBlock: 50n });
  assert.ok(!revoked.flags.some((f) => f.code === 'BROAD_OPERATOR_APPROVAL'), 'revoked operator not flagged');
  assert.ok(!revoked.flags.some((f) => f.code === 'FEE_ESTIMATE_ONLY' || f.code === 'OUT_OF_RANGE'));
});

test('plan flags: foreign recipient requires confirmation', () => {
  const base = { deployment, poolKey: key, tokenIn: A, amountIn: 1n, minAmountOut: 1n, caller: owner, deadline: 2_000n, now: 1_000n } as const;
  assert.deepEqual(planRiskFlags(buildExactInputSingle(base), 1n), []);
  const foreign = buildExactInputSingle({ ...base, recipient: C, acknowledgeForeignRecipient: true, recipientCheck: { address: getAddress(C), isContract: false } });
  assert.equal(planRiskFlags(foreign, 1n)[0]?.code, 'RECIPIENT_REQUIRES_CONFIRMATION');
});
