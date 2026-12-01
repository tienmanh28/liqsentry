/**
 * Adds known activity on top of the web devstack: wraps WETH, one swap on pool A (unhooked) and one on the
 * TradeGuard pool, two position-NFT transfers (pool A's and pool B's token), one oracle round.
 */
import { parseAbi, type Address } from 'viem';
import { foundry } from 'viem/chains';
import { oracleAdminAbi, price18FromSqrt } from '../../../../apps/web/scripts/devstack-guard.ts';
import type { DevStack } from '../../../../apps/web/scripts/devstack.ts';
import { execute, walletCall } from '../../../../packages/sdk/test/anvil-harness.ts';
import {
  buildExactInputSingle, chainNow, createPoolKey, defineDeployment, planPermit2Approvals, readPermit2State, readPoolState, type PoolKey,
} from '../../../../packages/sdk/src/index.ts';

export type DevManifest = {
  version: number; chainId: number; rpcUrl: string; deploymentBlock: string; deploymentBlockHash: string;
  deployment: { poolManager: Address; positionManager: Address; permit2: Address; universalRouter: Address; stateView: Address };
  tokens: { address: Address }[];
  pools: { name: string; tokenA: Address; tokenB: Address; fee: number; tickSpacing: number }[];
  hookedPools: { poolKey: PoolKey; hook: Address; oracle: Address; maxDeviationBps: number; maxAgeSeconds: number }[];
};

export async function generateActivity(stack: DevStack): Promise<void> {
  const { node } = stack;
  const cfg = stack.config as unknown as DevManifest;
  const d = defineDeployment({ chainId: 31337, ...cfg.deployment });
  const hooked = cfg.hookedPools[0] as DevManifest['hookedPools'][number];
  const allowed = { allowedHookedPools: [hooked.poolKey] };
  const keyA = createPoolKey(cfg.pools[0] as never);
  const weth = (cfg.tokens[0] as { address: Address }).address;
  const trader = node.accounts.trader;
  await walletCall(node, 'trader wraps WETH', () =>
    node.wallet.writeContract({ address: weth, abi: parseAbi(['function deposit() payable']), functionName: 'deposit', value: 10n ** 17n, account: trader, chain: foundry }),
  );
  const state = await readPermit2State(node.client, d, { token: weth, owner: trader, spender: d.universalRouter });
  for (const s of planPermit2Approvals({ deployment: d, state, required: 10n ** 16n, now: await chainNow(node.client) }).steps) await execute(node, s, 'trader permit2');
  for (const [k, label] of [[keyA, 'swap pool A'], [hooked.poolKey, 'swap TradeGuard pool']] as const) {
    const now = await chainNow(node.client);
    const plan = buildExactInputSingle({ deployment: d, poolKey: k, tokenIn: weth, amountIn: 10n ** 15n, minAmountOut: 0n, allowZeroMinAmountOut: true, caller: trader, deadline: now + 300n, now, ...allowed });
    await execute(node, plan, label);
  }
  // Bob (seeder of pool A = token 1 and pool B = token 2) hands both NFTs to Alice, long after their mint blocks.
  for (const id of [1n, 2n]) {
    await walletCall(node, `transfer position NFT ${id}`, () =>
      node.wallet.writeContract({ address: d.positionManager, abi: parseAbi(['function transferFrom(address,address,uint256)']), functionName: 'transferFrom', args: [node.accounts.bob, node.accounts.alice, id], account: node.accounts.bob, chain: foundry }),
    );
  }
  const st = await readPoolState(node.client, d, hooked.poolKey, allowed);
  const answer = price18FromSqrt(st.sqrtPriceX96, hooked.poolKey.currency0.toLowerCase() === weth.toLowerCase());
  await walletCall(node, 'oracle setRound', async () =>
    node.wallet.writeContract({ address: hooked.oracle, abi: oracleAdminAbi, functionName: 'setRound', args: [answer, 18, await chainNow(node.client)], account: node.accounts.deployer, chain: foundry }),
  );
}
