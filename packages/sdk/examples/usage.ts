/**
 * Typechecked usage examples (part of `npm run typecheck`). They mirror test/lifecycle.anvil.ts,
 * which executes the same calls against a local Anvil deployment of the official contracts.
 * Signing/sending is done by the wallet, never by the SDK.
 */
import { createPublicClient, http, type Address } from 'viem';
import { foundry } from 'viem/chains';
import {
  LiqSentryError,
  amountsForLiquidity,
  buildCollectFees,
  buildExactInputSingle,
  buildMintPosition,
  chainNow,
  createPoolKey,
  defineDeployment,
  minWithSlippage,
  planPermit2Approvals,
  readPermit2State,
  readPositionContext,
  simulatePlan,
  verifyDeployment,
  type TransactionPlan,
} from '../src/index.ts';

// 1. Initialization: addresses come from YOUR deployment manifest; the SDK hard-codes none.
const deployment = defineDeployment({
  chainId: 31337,
  poolManager: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
  positionManager: '0xa513E6E4b8f2a923D98304ec87F64353C4D5C853',
  permit2: '0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9',
  universalRouter: '0x8A791620dd6260079BF849Dc5567aDC3F2FdC318',
  stateView: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
});
const client = createPublicClient({ chain: foundry, transport: http('http://127.0.0.1:8545') });

export async function example(user: Address, weth: Address, usdc: Address, quotedOut: bigint): Promise<TransactionPlan[]> {
  // 2. Chain configuration: refuses a wrong chain, missing code or mis-linked contracts.
  await verifyDeployment(client, deployment);

  // 3. Pool configuration: sorted currencies, static fee, no hooks.
  const poolKey = createPoolKey({ tokenA: weth, tokenB: usdc, fee: 3000, tickSpacing: 60 });
  const now = await chainNow(client);

  // 4. Approval plan: exact amounts, short Permit2 expiry; empty when allowances already suffice.
  const amountIn = 10n ** 18n;
  const state = await readPermit2State(client, deployment, { token: weth, owner: user, spender: deployment.universalRouter });
  const approvals = planPermit2Approvals({ deployment, state, required: amountIn, now });

  // 5. Swap: the minimum comes from a trusted quote (e.g. a quoter call), never from a guessed price.
  const swap = buildExactInputSingle({
    deployment,
    poolKey,
    tokenIn: weth,
    amountIn,
    minAmountOut: minWithSlippage(quotedOut, 50n),
    caller: user,
    deadline: now + 300n,
    now,
  });

  // 6. Liquidity: amounts from the current price; the NFT goes to the caller unless acknowledged.
  const liquidity = 10n ** 16n;
  const sqrtPriceX96 = 4339505179874779489431521n; // read it from StateView.getSlot0 in real code
  const max = amountsForLiquidity({ liquidity, sqrtPriceX96, tickLower: -202260, tickUpper: -190260, roundUp: true });
  const mint = buildMintPosition({
    deployment,
    poolKey,
    tickLower: -202260,
    tickUpper: -190260,
    liquidity,
    amount0Max: max.amount0,
    amount1Max: max.amount1,
    caller: user,
    deadline: now + 300n,
    now,
  });

  // 7. Existing position: read authorization first; builders refuse callers with role 'none'.
  const context = await readPositionContext(client, deployment, 1n, user);
  const collect = buildCollectFees({ deployment, context, deadline: now + 300n, now });

  // 8. Simulation as the signer, with typed errors that keep the raw revert data.
  for (const plan of [...approvals.steps, swap, mint, collect]) {
    const sim = await simulatePlan(client, plan);
    if (!sim.ok) console.warn(plan.kind, sim.code, sim.revert?.name, sim.revert?.data);
  }
  return [...approvals.steps, swap, mint, collect];
}

// 9. Error handling: every SDK refusal is a LiqSentryError with a stable code.
export function describe(e: unknown): string {
  if (e instanceof LiqSentryError) return `${e.code}: ${e.message}`;
  return 'unexpected error';
}
