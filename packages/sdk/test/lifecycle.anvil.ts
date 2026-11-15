/**
 * WP1-B integration: SDK-built plans executed on a FRESH local Anvil node against the OFFICIAL
 * contracts deployed by script/local/P302LocalLp.s.sol (P3-02 infrastructure). The test plays the
 * wallet: every plan is first simulated by the SDK as its signer, then sent with
 * eth_sendTransaction from a node-unlocked dev account (no private key anywhere).
 * Requires: forge/anvil 1.7.1, `forge build` + the Permit2 artifact (verify.sh does both).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  parseAbi,
  type Address,
  type Hex,
} from 'viem';
import { foundry } from 'viem/chains';
import {
  LiqSentryError,
  amountsForLiquidity,
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildExactInputSingle,
  buildExactOutputSingle,
  buildIncreaseLiquidity,
  buildMintPosition,
  chainNow,
  createPoolKey,
  defineDeployment,
  maxWithSlippage,
  minWithSlippage,
  planPermit2Approvals,
  poolId,
  readPermit2State,
  readPositionContext,
  simulatePlan,
  verifyDeployment,
  type Deployment,
  type TransactionPlan,
} from '../src/index.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const Q96 = 1n << 96n;
const LOWER = { true: -202260, false: 190200 } as const;
const UPPER = { true: -190260, false: 202200 } as const;
const L = 20_000_000_000_000_000n;
const GOLDEN_SQRT = { true: 4339505179874779489431521n, false: 1446501726624926496477173928747177n } as const;

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
/** Independent single-step references (same formulas as the P2 Python golden vectors). */
function refExactIn(sp: bigint, liq: bigint, amount: bigint, zfo: boolean): { out: bigint } {
  const less = (amount * 997_000n) / 1_000_000n;
  if (zfo) {
    const sq = ceilDiv(liq * Q96 * sp, liq * Q96 + less * sp);
    return { out: (liq * (sp - sq)) / Q96 };
  }
  const sq = sp + (less * Q96) / liq;
  return { out: (liq * Q96 * (sq - sp)) / (sq * sp) };
}
function refExactOut(sp: bigint, liq: bigint, out: bigint, zfo: boolean): { consumed: bigint } {
  let amt: bigint;
  if (zfo) {
    const sq = sp - ceilDiv(out * Q96, liq);
    amt = ceilDiv(liq * Q96 * (sp - sq), sp * sq);
  } else {
    const sq = ceilDiv(liq * Q96 * sp, liq * Q96 - out * sp);
    amt = ceilDiv(liq * (sq - sp), Q96);
  }
  return { consumed: amt + ceilDiv(amt * 3000n, 997_000n) };
}

async function freePort(from: number): Promise<number> {
  for (let p = from; p < from + 100; p++) {
    const ok = await new Promise<boolean>((res) => {
      const s = createServer();
      s.once('error', () => res(false));
      s.listen(p, '127.0.0.1', () => s.close(() => res(true)));
    });
    if (ok) return p;
  }
  throw new Error('no free loopback port');
}

const erc20 = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function transferFrom(address from, address to, uint256 id)',
]);
const stateView = parseAbi([
  'function getSlot0(bytes32) view returns (uint160, int24, uint24, uint24)',
  'function getLiquidity(bytes32) view returns (uint128)',
  'function getPositionInfo(bytes32,address,int24,int24,bytes32) view returns (uint128, uint256, uint256)',
  'function getFeeGrowthInside(bytes32,int24,int24) view returns (uint256, uint256)',
]);
const posmRead = parseAbi([
  'function nextTokenId() view returns (uint256)',
  'function getPositionLiquidity(uint256) view returns (uint128)',
  'function ownerOf(uint256) view returns (address)',
  'function transferFrom(address from, address to, uint256 id)',
]);

test('SDK plans execute on a fresh Anvil node against the official stack', { timeout: 300_000 }, async () => {
  const port = await freePort(8745);
  const rpc = `http://127.0.0.1:${port}`;
  const anvil = spawn('anvil', ['--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--silent'], {
    stdio: 'ignore',
  });
  const receipts: { label: string; hash: Hex; block: bigint; status: string; gasUsed: bigint }[] = [];
  try {
    const client = createPublicClient({ chain: foundry, transport: http(rpc) });
    for (let i = 0; i < 100; i++) {
      try {
        await client.getChainId();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    const wallet = createWalletClient({ chain: foundry, transport: http(rpc) });
    const [deployer, alice, bob, trader, mallory] = (await wallet.getAddresses()).map((a) => getAddress(a)) as [
      Address, Address, Address, Address, Address,
    ];

    // --- official deployment via the existing P3-02 setup script (broadcast with unlocked accounts)
    execFileSync(
      'forge',
      ['script', 'script/local/P302LocalLp.s.sol:P302LocalLp', '--rpc-url', rpc, '--broadcast', '--unlocked', '--sender', deployer, '--slow'],
      {
        cwd: ROOT,
        stdio: 'pipe',
        env: { ...process.env, P302_DEPLOYER: deployer, P302_ALICE: alice, P302_BOB: bob, P302_TRADER: trader, P302_MALLORY: mallory },
      },
    );
    const bc = JSON.parse(readFileSync(join(ROOT, 'broadcast/P302LocalLp.s.sol/31337/run-latest.json'), 'utf8')) as {
      transactions: { contractAddress: string | null }[];
    };
    const created = bc.transactions.slice(0, 9).map((t) => getAddress(t.contractAddress as string));
    const [manager, sv, weth, usdc, permit2, , posm, , router] = created as [
      Address, Address, Address, Address, Address, Address, Address, Address, Address,
    ];
    const d: Deployment = defineDeployment({ chainId: 31337, poolManager: manager, positionManager: posm, permit2, universalRouter: router, stateView: sv });
    await verifyDeployment(client, d);
    await assert.rejects(verifyDeployment(client, { ...d, chainId: 1 }), (e) => e instanceof LiqSentryError && e.code === 'WRONG_CHAIN');

    const key = createPoolKey({ tokenA: weth, tokenB: usdc, fee: 3000, tickSpacing: 60 });
    const wethIs0 = key.currency0 === weth;
    const id = poolId(key);
    const [sqrt0] = await client.readContract({ address: sv, abi: stateView, functionName: 'getSlot0', args: [id] });
    assert.equal(sqrt0, GOLDEN_SQRT[`${wethIs0}`], 'SDK PoolId addresses the initialized pool at the golden price');
    const lower = LOWER[`${wethIs0}`];
    const upper = UPPER[`${wethIs0}`];

    const bal = (t: Address, w: Address) => client.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [w] });
    const balances = async (w: Address) => [await bal(key.currency0, w), await bal(key.currency1, w)] as const;

    /** Wallet role: simulate (must pass) then send and require status 1. */
    async function execute(plan: TransactionPlan, label: string) {
      const sim = await simulatePlan(client, plan, { estimateGas: true });
      assert.ok(sim.ok, `${label}: simulation failed ${sim.ok ? '' : `${sim.code} ${sim.revert?.name}`}`);
      const hash = await wallet.sendTransaction({ account: plan.from, to: plan.to, data: plan.data, value: plan.value, chain: foundry });
      const r = await client.waitForTransactionReceipt({ hash });
      receipts.push({ label, hash, block: r.blockNumber, status: r.status, gasUsed: r.gasUsed });
      assert.equal(r.status, 'success', label);
      assert.equal(getAddress(r.to as string), plan.to, `${label}: receipt target`);
      return r;
    }
    async function expectSim(plan: TransactionPlan, code: string, name: string, label: string) {
      const sim = await simulatePlan(client, plan);
      assert.ok(!sim.ok, `${label}: should fail`);
      assert.equal(sim.code, code, `${label}: code`);
      assert.equal(sim.revert?.name ?? sim.revert?.inner?.name, name, `${label}: decoded revert`);
      assert.ok(sim.revert?.data.startsWith('0x'), `${label}: raw data kept`);
    }
    async function approve(owner: Address, token: Address, spender: Address, required: bigint, label: string) {
      const state = await readPermit2State(client, d, { token, owner, spender });
      const plan = planPermit2Approvals({ deployment: d, state, required, now: await chainNow(client) });
      for (const step of plan.steps) await execute(step, `${label}: ${step.kind}`);
      return plan.steps.length;
    }
    const timing = async () => {
      const now = await chainNow(client);
      return { now, deadline: now + 300n };
    };

    // --- mint (Alice): setup already granted finite Permit2 -> PosM allowances
    const sp = (await client.readContract({ address: sv, abi: stateView, functionName: 'getSlot0', args: [id] }))[0];
    const need = amountsForLiquidity({ liquidity: L, sqrtPriceX96: sp, tickLower: lower, tickUpper: upper, roundUp: true });
    assert.equal(await approve(alice, key.currency0, posm, need.amount0, 'alice'), 0, 'existing allowance reused, no new approval');
    const tokenId = await client.readContract({ address: posm, abi: posmRead, functionName: 'nextTokenId' });
    const a0 = await balances(alice);
    await execute(
      buildMintPosition({ deployment: d, poolKey: key, tickLower: lower, tickUpper: upper, liquidity: L, amount0Max: need.amount0, amount1Max: need.amount1, caller: alice, ...(await timing()) }),
      'mint',
    );
    const a1 = await balances(alice);
    assert.deepEqual([a0[0] - a1[0], a0[1] - a1[1]], [need.amount0, need.amount1], 'mint paid exactly the ceil principal');
    if (wethIs0) assert.deepEqual([need.amount0, need.amount1], [94586344862601315430n, 284055422128n], 'P3 golden mint');
    let ctx = await readPositionContext(client, d, tokenId, alice);
    assert.equal(ctx.role, 'owner');
    assert.deepEqual([ctx.tickLower, ctx.tickUpper, ctx.liquidity], [lower, upper, L]);
    const [core] = await client.readContract({ address: sv, abi: stateView, functionName: 'getPositionInfo', args: [id, posm, lower, upper, `0x${tokenId.toString(16).padStart(64, '0')}`] });
    assert.equal(core, L, 'raw core position owned by PositionManager with salt = tokenId');

    // --- increase (Alice, no fees yet: pure principal)
    const inc = amountsForLiquidity({ liquidity: L / 2n, sqrtPriceX96: sp, tickLower: lower, tickUpper: upper, roundUp: true });
    const b0 = await balances(alice);
    await execute(buildIncreaseLiquidity({ deployment: d, context: ctx, liquidity: L / 2n, amount0Max: inc.amount0, amount1Max: inc.amount1, ...(await timing()) }), 'increase');
    const b1 = await balances(alice);
    assert.deepEqual([b0[0] - b1[0], b0[1] - b1[1]], [inc.amount0, inc.amount1]);
    const active = await client.readContract({ address: sv, abi: stateView, functionName: 'getLiquidity', args: [id] });
    assert.equal(active, L + L / 2n);

    // --- exact-in swap (trader): approvals planned by the SDK, quote from the reference
    const wethIn = 10n ** 18n;
    const zfo = wethIs0;
    const spBefore = (await client.readContract({ address: sv, abi: stateView, functionName: 'getSlot0', args: [id] }))[0];
    const quote = refExactIn(spBefore, active, wethIn, zfo).out;
    assert.equal(await approve(trader, weth, router, wethIn, 'trader weth'), 2, 'trader needed both approval layers');
    const tooTight = buildExactInputSingle({ deployment: d, poolKey: key, tokenIn: weth, amountIn: wethIn, minAmountOut: quote + 1n, caller: trader, ...(await timing()) });
    await expectSim(tooTight, 'SLIPPAGE_CONSTRAINT', 'V4TooLittleReceived', 'minOut = quote + 1');
    const t0 = await bal(usdc, trader);
    await execute(
      buildExactInputSingle({ deployment: d, poolKey: key, tokenIn: weth, amountIn: wethIn, minAmountOut: minWithSlippage(quote, 50n), caller: trader, ...(await timing()) }),
      'swap exact-in WETH',
    );
    assert.equal((await bal(usdc, trader)) - t0, quote, 'received exactly the single-step reference output');

    // --- exact-out swap (trader buys 0.1 WETH with USDC)
    const wantOut = 10n ** 17n;
    const sp2 = (await client.readContract({ address: sv, abi: stateView, functionName: 'getSlot0', args: [id] }))[0];
    const inQuote = refExactOut(sp2, active, wantOut, !zfo).consumed;
    const maxIn = maxWithSlippage(inQuote, 50n);
    await approve(trader, usdc, router, maxIn, 'trader usdc');
    const u0 = await bal(usdc, trader);
    const w0 = await bal(weth, trader);
    await execute(buildExactOutputSingle({ deployment: d, poolKey: key, tokenIn: usdc, amountOut: wantOut, maxAmountIn: maxIn, caller: trader, ...(await timing()) }), 'swap exact-out');
    assert.equal((await bal(weth, trader)) - w0, wantOut);
    assert.equal(u0 - (await bal(usdc, trader)), inQuote, 'paid exactly the reference input (<= maxIn)');

    // --- collect (Alice) == official owed fees read-back
    const owed = async () => {
      const [l, f0, f1] = await client.readContract({ address: sv, abi: stateView, functionName: 'getPositionInfo', args: [id, posm, lower, upper, `0x${tokenId.toString(16).padStart(64, '0')}`] });
      const [g0, g1] = await client.readContract({ address: sv, abi: stateView, functionName: 'getFeeGrowthInside', args: [id, lower, upper] });
      const M = 1n << 256n;
      return [(((g0 - f0) % M + M) % M * l) >> 128n, (((g1 - f1) % M + M) % M * l) >> 128n] as const;
    };
    const fees = await owed();
    assert.ok(fees[0] > 0n && fees[1] > 0n, 'both swaps accrued fees');
    ctx = await readPositionContext(client, d, tokenId, alice);
    const c0 = await balances(alice);
    await execute(buildCollectFees({ deployment: d, context: ctx, ...(await timing()) }), 'collect');
    const c1 = await balances(alice);
    assert.deepEqual([c1[0] - c0[0], c1[1] - c0[1]], [fees[0], fees[1]], 'collected exactly the owed fees');

    // --- NFT transfer (wallet action, not an SDK builder) then authorization checks
    const hash = await wallet.writeContract({ account: alice, address: posm, abi: posmRead, functionName: 'transferFrom', args: [alice, bob, tokenId], chain: foundry });
    const tx = await client.waitForTransactionReceipt({ hash });
    receipts.push({ label: 'transfer NFT Alice -> Bob (wallet)', hash, block: tx.blockNumber, status: tx.status, gasUsed: tx.gasUsed });
    const aliceCtx = await readPositionContext(client, d, tokenId, alice);
    assert.equal(aliceCtx.role, 'none');
    assert.throws(() => buildCollectFees({ deployment: d, context: aliceCtx, deadline: aliceCtx.readAtBlock, now: 0n }), (e) => e instanceof LiqSentryError && e.code === 'UNAUTHORIZED_POSITION');
    // A plan forced past the SDK guard is still rejected on-chain (NotApproved), proving the guard
    // mirrors real authorization rather than replacing it.
    const forged = buildCollectFees({ deployment: d, context: { ...aliceCtx, role: 'owner', owner: alice }, ...(await timing()) });
    await expectSim(forged, 'UNAUTHORIZED_POSITION', 'NotApproved', 'old owner collect');
    const mal = await readPositionContext(client, d, tokenId, mallory);
    await expectSim(
      buildDecreaseLiquidity({ deployment: d, context: { ...mal, role: 'owner', owner: mallory }, liquidity: 1n, amount0Min: 0n, amount1Min: 0n, allowZeroMinimums: true, ...(await timing()) }),
      'UNAUTHORIZED_POSITION',
      'NotApproved',
      'mallory decrease',
    );
    // Mined revert of the forged plan: status 0 and nothing changed.
    const lBefore = await client.readContract({ address: posm, abi: posmRead, functionName: 'getPositionLiquidity', args: [tokenId] });
    const bobBefore = await balances(bob);
    const revHash = await wallet.sendTransaction({ account: alice, to: forged.to, data: forged.data, gas: 1_000_000n, chain: foundry });
    const rev = await client.waitForTransactionReceipt({ hash: revHash });
    receipts.push({ label: 'old owner collect (mined revert)', hash: revHash, block: rev.blockNumber, status: rev.status, gasUsed: rev.gasUsed });
    assert.equal(rev.status, 'reverted');
    assert.equal(await client.readContract({ address: posm, abi: posmRead, functionName: 'getPositionLiquidity', args: [tokenId] }), lBefore);
    assert.deepEqual(await balances(bob), bobBefore);

    // --- Bob decrease half (exact floor minimums; no fees accrued since the collect)
    const bobCtx = await readPositionContext(client, d, tokenId, bob);
    assert.equal(bobCtx.role, 'owner');
    const sp3 = (await client.readContract({ address: sv, abi: stateView, functionName: 'getSlot0', args: [id] }))[0];
    const half = bobCtx.liquidity / 2n;
    const out = amountsForLiquidity({ liquidity: half, sqrtPriceX96: sp3, tickLower: lower, tickUpper: upper, roundUp: false });
    const decPlan = buildDecreaseLiquidity({ deployment: d, context: bobCtx, liquidity: half, amount0Min: out.amount0, amount1Min: out.amount1, ...(await timing()) });
    // Slippage evidence: one unit above the exact principal is rejected on-chain.
    await expectSim(
      buildDecreaseLiquidity({ deployment: d, context: bobCtx, liquidity: half, amount0Min: out.amount0 + 1n, amount1Min: out.amount1, ...(await timing()) }),
      'SLIPPAGE_CONSTRAINT',
      'MinimumAmountInsufficient',
      'decrease min + 1',
    );
    const d0 = await balances(bob);
    await execute(decPlan, 'decrease (Bob)');
    const d1 = await balances(bob);
    assert.deepEqual([d1[0] - d0[0], d1[1] - d0[1]], [out.amount0, out.amount1]);

    // --- deadline evidence: a plan valid when built expires on-chain after time passes
    const t = await timing();
    const late = buildCollectFees({ deployment: d, context: await readPositionContext(client, d, tokenId, bob), deadline: t.now + 60n, now: t.now });
    await client.request({ method: 'evm_increaseTime' as never, params: [120] as never });
    await client.request({ method: 'evm_mine' as never, params: [] as never });
    await expectSim(late, 'EXPIRED_DEADLINE', 'DeadlinePassed', 'expired plan');

    // --- allowance evidence: Mallory has no Permit2 allowance for the PositionManager
    const m = await timing();
    await expectSim(
      buildMintPosition({ deployment: d, poolKey: key, tickLower: lower, tickUpper: upper, liquidity: 10n ** 12n, amount0Max: 10n ** 18n, amount1Max: 10n ** 12n, caller: mallory, ...m }),
      'INSUFFICIENT_ALLOWANCE',
      'AllowanceExpired',
      'mint without Permit2 allowance',
    );

    // --- Bob burns the rest
    const burnCtx = await readPositionContext(client, d, tokenId, bob);
    const sp4 = (await client.readContract({ address: sv, abi: stateView, functionName: 'getSlot0', args: [id] }))[0];
    const rest = amountsForLiquidity({ liquidity: burnCtx.liquidity, sqrtPriceX96: sp4, tickLower: lower, tickUpper: upper, roundUp: false });
    const e0 = await balances(bob);
    await execute(buildBurnPosition({ deployment: d, context: burnCtx, amount0Min: rest.amount0, amount1Min: rest.amount1, ...(await timing()) }), 'burn (Bob)');
    const e1 = await balances(bob);
    assert.deepEqual([e1[0] - e0[0], e1[1] - e0[1]], [rest.amount0, rest.amount1]);
    await assert.rejects(readPositionContext(client, d, tokenId, bob), (e) => e instanceof LiqSentryError && e.code === 'POSITION_NOT_FOUND');
    for (const holder of [posm, router]) {
      assert.deepEqual(await balances(holder), [0n, 0n], 'nothing stranded in PositionManager/router');
    }

    const mined = receipts.length;
    const ok = receipts.filter((r) => r.status === 'success').length;
    console.log(JSON.stringify({ WP1_ANVIL: 'PASS', minedBySdkTest: mined, success: ok, reverted: mined - ok, tokenId: tokenId.toString(), receipts: receipts.map((r) => ({ ...r, block: r.block.toString(), gasUsed: r.gasUsed.toString() })) }));
  } finally {
    anvil.kill();
  }
});
