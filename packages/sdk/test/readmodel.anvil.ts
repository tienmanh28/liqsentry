/**
 * WP-2 integration on a FRESH local Anvil node with the OFFICIAL stack + official V4Quoter, in
 * BOTH currency orders (pool A: WETH is currency0, pool B: WETH is currency1).
 * read pool -> read position -> index ownership -> quote -> build (WP-1) -> simulate -> wallet sends
 * -> compare quote vs actual -> fees -> transfer/approvals/operators -> risk flags -> burn.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAddress, parseAbi, type Address } from 'viem';
import { foundry } from 'viem/chains';
import {
  LiqSentryError,
  PositionEventIndex,
  amountsForLiquidity,
  assessPositionRisk,
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildMintPosition,
  chainNow,
  createPoolKey,
  formatRatio,
  getPositionsByOwner,
  knownOperators,
  planPermit2Approvals,
  prepareExactInputSwap,
  prepareExactOutputSwap,
  priceOf,
  quoteExactInputSingle,
  readPermit2State,
  readPoolState,
  readPosition,
  readPositionContext,
  verifyQuoter,
  type PoolKey,
  type PositionView,
} from '../src/index.ts';
import { deployQuoterAddOn, deployStack, execute, receiptsSummary, startNode, walletCall, type Node } from './anvil-harness.ts';

const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)']);
const nft = parseAbi([
  'function transferFrom(address from, address to, uint256 id)',
  'function approve(address spender, uint256 id)',
  'function setApprovalForAll(address operator, bool approved)',
]);
const Q96 = 1n << 96n;
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
/** Independent single-step exact-in reference (P2 Python golden formula), for a cross-check. */
function refExactIn(sp: bigint, liq: bigint, amount: bigint, zfo: boolean): bigint {
  const less = (amount * 997_000n) / 1_000_000n;
  if (zfo) return (liq * (sp - ceilDiv(liq * Q96 * sp, liq * Q96 + less * sp))) / Q96;
  const sq = sp + (less * Q96) / liq;
  return (liq * Q96 * (sq - sp)) / (sq * sp);
}
const aligned = (t: number) => Math.floor(t / 60) * 60;

test('WP-2 read model + official V4Quoter + risk flags on a fresh Anvil node (both orders)', { timeout: 300_000 }, async () => {
  const node: Node = await startNode(8845);
  try {
    const { client, wallet } = node;
    const { alice, bob, trader, mallory } = node.accounts;
    const stack = deployStack(node);
    const d = stack.deployment;
    const { quoter, usdcB } = deployQuoterAddOn(node, stack);
    assert.equal(await verifyQuoter(client, d, quoter), quoter);
    const bal = (t: Address, w: Address) => client.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [w] });
    const timing = async () => {
      const now = await chainNow(client);
      return { now, deadline: now + 300n };
    };
    const ensureApprovals = async (owner: Address, token: Address, spender: Address, required: bigint, label: string) => {
      const state = await readPermit2State(client, d, { token, owner, spender });
      const plan = planPermit2Approvals({ deployment: d, state, required, now: await chainNow(client) });
      for (const s of plan.steps) await execute(node, s, `${label}: ${s.kind}`);
    };

    const pools: { name: string; key: PoolKey; usdc: Address; wethIs0: boolean }[] = [stack.usdc, usdcB].map((usdc, i) => {
      const key = createPoolKey({ tokenA: stack.weth, tokenB: usdc, fee: 3000, tickSpacing: 60 });
      return { name: i === 0 ? 'A' : 'B', key, usdc, wethIs0: key.currency0 === stack.weth };
    });
    assert.deepEqual(pools.map((p) => p.wethIs0), [true, false], 'both currency orders covered');

    const ids: Record<string, bigint> = {};
    const L = 10n ** 16n;
    for (const p of pools) {
      // --- pool reader
      const st = await readPoolState(client, d, p.key);
      assert.equal(st.initialized, true);
      assert.equal(st.liquidity, 0n);
      const px = formatRatio(priceOf(st, stack.weth, { [stack.weth]: 18, [p.usdc]: 6 }), 2);
      assert.ok(px === '2999.99' || px === '3000.00', `WETH price ~3000 MockUSDC in pool ${p.name}: ${px}`);
      // --- mint a wide in-range position (WP-1 builder) + approvals planned by the SDK
      const lower = aligned(st.tick) - 6000;
      const upper = aligned(st.tick) + 6000;
      const need = amountsForLiquidity({ liquidity: L, sqrtPriceX96: st.sqrtPriceX96, tickLower: lower, tickUpper: upper, roundUp: true });
      await ensureApprovals(alice, p.key.currency0, d.positionManager, need.amount0, `alice ${p.name} c0`);
      await ensureApprovals(alice, p.key.currency1, d.positionManager, need.amount1, `alice ${p.name} c1`);
      const before = await client.readContract({ address: d.positionManager, abi: parseAbi(['function nextTokenId() view returns (uint256)']), functionName: 'nextTokenId' });
      await execute(node, buildMintPosition({ deployment: d, poolKey: p.key, tickLower: lower, tickUpper: upper, liquidity: L, amount0Max: need.amount0, amount1Max: need.amount1, caller: alice, ...(await timing()) }), `mint ${p.name}`);
      ids[p.name] = before;
      // --- position reader
      const pos = await readPosition(client, d, before);
      assert.equal(pos.owner, alice);
      assert.equal(pos.liquidity, L);
      assert.equal(pos.rangeStatus, 'IN_RANGE');
      assert.deepEqual([pos.tickLower, pos.tickUpper], [lower, upper]);
      assert.equal(pos.corePosition.owner, d.positionManager);
      assert.equal(pos.corePosition.liquidity, L, 'raw core position (owner PosM, salt tokenId) = NFT liquidity');
      assert.deepEqual([pos.uncollectedFees.amount0, pos.uncollectedFees.amount1], [0n, 0n]);
      assert.ok(need.amount0 - pos.principal.amount0 <= 1n && need.amount1 - pos.principal.amount1 <= 1n, 'floor principal vs ceil deposit');
      assert.equal((await readPoolState(client, d, p.key)).liquidity, L, 'active liquidity = the in-range position');
    }

    // --- out-of-range positions in pool A (one-sided), reconciled with active liquidity
    const pa = pools[0] as (typeof pools)[number];
    const stA = await readPoolState(client, d, pa.key);
    const small = 10n ** 14n;
    const oor: Record<string, bigint> = {};
    for (const [label, lo, up] of [
      ['above', aligned(stA.tick) + 600, aligned(stA.tick) + 1200],
      ['below', aligned(stA.tick) - 1200, aligned(stA.tick) - 600],
    ] as const) {
      const need = amountsForLiquidity({ liquidity: small, sqrtPriceX96: stA.sqrtPriceX96, tickLower: lo, tickUpper: up, roundUp: true });
      const id = await client.readContract({ address: d.positionManager, abi: parseAbi(['function nextTokenId() view returns (uint256)']), functionName: 'nextTokenId' });
      await execute(node, buildMintPosition({ deployment: d, poolKey: pa.key, tickLower: lo, tickUpper: up, liquidity: small, amount0Max: need.amount0, amount1Max: need.amount1, caller: alice, ...(await timing()) }), `mint ${label} range`);
      oor[label] = id;
    }
    const above = await readPosition(client, d, oor['above'] as bigint);
    const below = await readPosition(client, d, oor['below'] as bigint);
    // Range ABOVE the price => price is BELOW the range => holds only currency0.
    assert.equal(above.rangeStatus, 'BELOW_RANGE');
    assert.ok(above.principal.amount0 > 0n && above.principal.amount1 === 0n);
    assert.equal(below.rangeStatus, 'ABOVE_RANGE');
    assert.ok(below.principal.amount0 === 0n && below.principal.amount1 > 0n);
    assert.equal((await readPoolState(client, d, pa.key)).liquidity, L, 'out-of-range positions add no active liquidity');

    // --- event index: discovery from block 0 (fresh node = PositionManager deployment covered)
    const index = new PositionEventIndex({ deployment: d, startBlock: 0n, fromDeployment: true, maxBlockRange: 7n });
    await index.sync(client);
    const aliceOwns = await getPositionsByOwner(client, d, index, alice);
    assert.deepEqual(aliceOwns.tokenIds, [ids['A'], ids['B'], oor['above'], oor['below']].sort((a, b) => (a! < b! ? -1 : 1)));
    assert.equal(aliceOwns.complete, true);

    // --- quotes (official V4Quoter via eth_call) -> WP-1 builder -> simulation -> wallet
    const quoteEvidence: unknown[] = [];
    for (const p of pools) {
      await ensureApprovals(trader, stack.weth, d.universalRouter, 10n ** 18n, `trader ${p.name} weth`);
      const head = await client.getBlockNumber({ cacheTime: 0 });
      const st = await readPoolState(client, d, p.key);
      const prepIn = await prepareExactInputSwap({ client, deployment: d, quoter, poolKey: p.key, tokenIn: stack.weth, amountIn: 10n ** 18n, caller: trader, slippageBps: 50n, ttlSeconds: 300n });
      assert.equal(prepIn.quote.blockNumber, head, 'quote pinned to the current head');
      assert.ok(prepIn.simulation.ok, `simulation of quoted exact-in swap (${p.name})`);
      const indep = refExactIn(st.sqrtPriceX96, st.liquidity, 10n ** 18n, p.wethIs0);
      assert.equal(prepIn.quote.quotedAmount, indep, 'official quote = independent single-step reference');
      const u0 = await bal(p.usdc, trader);
      await execute(node, prepIn.plan, `swap exact-in quoted ${p.name}`);
      const gotOut = (await bal(p.usdc, trader)) - u0;
      assert.equal(gotOut, prepIn.quote.quotedAmount, 'actual output = quote (no state change in between)');
      assert.ok('minAmountOut' in prepIn.quote.limit && gotOut >= prepIn.quote.limit.minAmountOut);

      const wantOut = 10n ** 17n; // buy 0.1 WETH with MockUSDC
      const q = await quoteExactInputSingle(client, d, { quoter, poolKey: p.key, tokenIn: p.usdc, amountIn: 400_000_000n, slippageBps: 50n });
      assert.ok(q.quotedAmount > wantOut, 'enough input budget');
      await ensureApprovals(trader, p.usdc, d.universalRouter, 400_000_000n, `trader ${p.name} usdc`);
      const prepOut = await prepareExactOutputSwap({ client, deployment: d, quoter, poolKey: p.key, tokenIn: p.usdc, amountOut: wantOut, caller: trader, slippageBps: 50n, ttlSeconds: 300n });
      assert.ok(prepOut.simulation.ok, `simulation of quoted exact-out swap (${p.name})`);
      const w0 = await bal(stack.weth, trader);
      const v0 = await bal(p.usdc, trader);
      await execute(node, prepOut.plan, `swap exact-out quoted ${p.name}`);
      assert.equal((await bal(stack.weth, trader)) - w0, wantOut);
      const paid = v0 - (await bal(p.usdc, trader));
      assert.equal(paid, prepOut.quote.quotedAmount, 'actual input = quote');
      assert.ok('maxAmountIn' in prepOut.quote.limit && paid <= prepOut.quote.limit.maxAmountIn);
      quoteEvidence.push({ pool: p.name, exactInQuote: prepIn.quote.quotedAmount.toString(), exactInActual: gotOut.toString(), exactOutQuote: prepOut.quote.quotedAmount.toString(), exactOutActual: paid.toString(), minOut: (prepIn.quote.limit as { minAmountOut: bigint }).minAmountOut.toString(), maxIn: (prepOut.quote.limit as { maxAmountIn: bigint }).maxAmountIn.toString() });
    }
    // A quote that cannot be filled is reported, not hidden.
    await assert.rejects(
      quoteExactInputSingle(client, d, { quoter, poolKey: pa.key, tokenIn: stack.weth, amountIn: 10n ** 30n, slippageBps: 50n }),
      (e) => e instanceof LiqSentryError,
    );

    // --- fees: read model prediction = what a collect pays
    let posA: PositionView = await readPosition(client, d, ids['A'] as bigint);
    assert.ok(posA.uncollectedFees.amount0 > 0n && posA.uncollectedFees.amount1 > 0n, 'swaps both ways accrued fees');

    // --- transfer A -> Bob, approvals, operators, risk flags
    await walletCall(node, 'transfer #A Alice -> Bob', () => wallet.writeContract({ account: alice, address: d.positionManager, abi: nft, functionName: 'transferFrom', args: [alice, bob, ids['A'] as bigint], chain: foundry }));
    await walletCall(node, 'Bob approve(trader, #A)', () => wallet.writeContract({ account: bob, address: d.positionManager, abi: nft, functionName: 'approve', args: [trader, ids['A'] as bigint], chain: foundry }));
    await walletCall(node, 'Bob setApprovalForAll(mallory)', () => wallet.writeContract({ account: bob, address: d.positionManager, abi: nft, functionName: 'setApprovalForAll', args: [mallory, true], chain: foundry }));
    await index.sync(client);
    assert.deepEqual((await getPositionsByOwner(client, d, index, bob)).tokenIds, [ids['A']]);
    assert.ok(!(await getPositionsByOwner(client, d, index, alice)).tokenIds.includes(ids['A'] as bigint), 'old owner no longer reported');
    posA = await readPosition(client, d, ids['A'] as bigint);
    assert.equal(posA.approved, trader);
    const riskBob = await assessPositionRisk({ client, deployment: d, position: posA, index, currentBlock: await client.getBlockNumber({ cacheTime: 0 }) });
    const codesBob = riskBob.flags.map((f) => f.code);
    assert.ok(codesBob.includes('TOKEN_APPROVAL_ACTIVE') && codesBob.includes('BROAD_OPERATOR_APPROVAL') && codesBob.includes('FEE_ESTIMATE_ONLY'));
    assert.deepEqual(riskBob.activeKnownOperators, [mallory]);
    assert.ok(!codesBob.includes('INCOMPLETE_INDEXING'), 'full coverage from block 0');

    // --- Bob collects: paid exactly the read-model prediction
    const predicted = await readPosition(client, d, ids['A'] as bigint);
    const bobCtx = await readPositionContext(client, d, ids['A'] as bigint, bob);
    const b0 = [await bal(pa.key.currency0, bob), await bal(pa.key.currency1, bob)];
    await execute(node, buildCollectFees({ deployment: d, context: bobCtx, ...(await timing()) }), 'Bob collect #A');
    const b1 = [await bal(pa.key.currency0, bob), await bal(pa.key.currency1, bob)];
    assert.deepEqual([b1[0]! - b0[0]!, b1[1]! - b0[1]!], [predicted.uncollectedFees.amount0, predicted.uncollectedFees.amount1], 'collect paid exactly the derived fees');

    // --- back to Alice: token approval cleared, re-acquired warning, Bob's operator stays Bob's
    await walletCall(node, 'transfer #A Bob -> Alice', () => wallet.writeContract({ account: bob, address: d.positionManager, abi: nft, functionName: 'transferFrom', args: [bob, alice, ids['A'] as bigint], chain: foundry }));
    await index.sync(client);
    posA = await readPosition(client, d, ids['A'] as bigint);
    assert.equal(posA.approved, '0x0000000000000000000000000000000000000000', 'transfer cleared the token approval (no Approval event)');
    const riskAlice = await assessPositionRisk({ client, deployment: d, position: posA, index, currentBlock: await client.getBlockNumber({ cacheTime: 0 }) });
    const codesAlice = riskAlice.flags.map((f) => f.code);
    assert.ok(codesAlice.includes('NFT_RETURNED_TO_PREVIOUS_OWNER'));
    assert.ok(!codesAlice.includes('TOKEN_APPROVAL_ACTIVE') && !codesAlice.includes('BROAD_OPERATOR_APPROVAL'));
    await walletCall(node, 'Bob revokes mallory', () => wallet.writeContract({ account: bob, address: d.positionManager, abi: nft, functionName: 'setApprovalForAll', args: [mallory, false], chain: foundry }));
    await index.sync(client);
    const opsBob = await knownOperators(client, d, index, bob, await client.getBlockNumber({ cacheTime: 0 }));
    assert.deepEqual([opsBob.activeKnownOperators, opsBob.revokedKnownOperators], [[], [mallory]]);

    // --- close: decrease #B fully (CLOSED), then burn everything; index + reads agree
    const ctxB = await readPositionContext(client, d, ids['B'] as bigint, alice);
    const stB = await readPoolState(client, d, ctxB.poolKey);
    const outB = amountsForLiquidity({ liquidity: ctxB.liquidity, sqrtPriceX96: stB.sqrtPriceX96, tickLower: ctxB.tickLower, tickUpper: ctxB.tickUpper, roundUp: false });
    await execute(node, buildDecreaseLiquidity({ deployment: d, context: ctxB, liquidity: ctxB.liquidity, amount0Min: outB.amount0, amount1Min: outB.amount1, ...(await timing()) }), 'decrease #B to 0');
    assert.equal((await readPosition(client, d, ids['B'] as bigint)).rangeStatus, 'CLOSED');
    for (const id of [ids['A'], ids['B'], oor['above'], oor['below']] as bigint[]) {
      const ctx = await readPositionContext(client, d, id, alice);
      const st = await readPoolState(client, d, ctx.poolKey);
      const out = amountsForLiquidity({ liquidity: ctx.liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: false });
      await execute(node, buildBurnPosition({ deployment: d, context: ctx, amount0Min: out.amount0, amount1Min: out.amount1, allowZeroMinimums: ctx.liquidity === 0n, ...(await timing()) }), `burn #${id}`);
      await assert.rejects(readPosition(client, d, id), (e) => e instanceof LiqSentryError && e.code === 'POSITION_NOT_FOUND');
    }
    await index.sync(client);
    assert.deepEqual((await getPositionsByOwner(client, d, index, alice)).tokenIds, []);
    for (const p of pools) assert.equal((await readPoolState(client, d, p.key)).liquidity, 0n);
    assert.equal(index.resets, 0);

    console.log(JSON.stringify({ WP2_ANVIL: 'PASS', ...receiptsSummary(node), quotes: quoteEvidence, indexCoverage: { from: '0', to: String(index.coverage().toBlock) } }));
    void getAddress;
  } finally {
    node.anvil.kill();
  }
});
