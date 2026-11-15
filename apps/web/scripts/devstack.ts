/**
 * LiqSentry local demo stack: fresh Anvil (own process, free loopback port), the OFFICIAL v4 stack
 * + V4Quoter via the existing Foundry scripts, two WETH/MockUSDC pools (both currency orders),
 * seed liquidity minted THROUGH THE SDK by a node-unlocked dev account, and a runtime config
 * (deployment.local.json) that the web app fetches at page load and verifies on-chain.
 * No private key or mnemonic is read, stored or written anywhere.
 *
 *   node scripts/devstack.ts                 # keeps Anvil running until Ctrl+C
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Address } from 'viem';
import {
  amountsForLiquidity,
  buildMintPosition,
  chainNow,
  createPoolKey,
  planPermit2Approvals,
  readPermit2State,
  readPoolState,
} from '../../../packages/sdk/src/index.ts';
import { ROOT, deployQuoterAddOn, deployStack, execute, startNode, type Node } from '../../../packages/sdk/test/anvil-harness.ts';

export type DevStack = { node: Node; config: Record<string, unknown>; stop: () => void };

export async function startDevStack(opts: { fromPort: number; outFiles: readonly string[] }): Promise<DevStack> {
  const node = await startNode(opts.fromPort);
  try {
    const stack = deployStack(node);
    const { quoter, usdcB } = deployQuoterAddOn(node, stack);
    const d = stack.deployment;
    const bc = JSON.parse(readFileSync(join(ROOT, 'broadcast/P302LocalLp.s.sol/31337/run-latest.json'), 'utf8')) as {
      receipts: { blockNumber: string }[];
    };
    const deploymentBlock = BigInt(bc.receipts[0]?.blockNumber ?? '0x0');
    const deploymentBlockHash = (await node.client.getBlock({ blockNumber: deploymentBlock })).hash;
    const tokens = [
      { address: stack.weth, symbol: 'WETH', decimals: 18 },
      { address: stack.usdc, symbol: 'mUSDC-A', decimals: 6 },
      { address: usdcB, symbol: 'mUSDC-B', decimals: 6 },
    ];
    const pools = [
      { name: 'WETH / mUSDC-A', tokenA: stack.weth, tokenB: stack.usdc, fee: 3000, tickSpacing: 60 },
      { name: 'WETH / mUSDC-B', tokenA: stack.weth, tokenB: usdcB, fee: 3000, tickSpacing: 60 },
    ];
    // Seed liquidity (Bob) through the SDK so swaps work immediately: wide range, L = 2e16.
    const seeder: Address = node.accounts.bob;
    for (const p of pools) {
      const key = createPoolKey(p);
      const st = await readPoolState(node.client, d, key);
      const base = Math.floor(st.tick / 60) * 60;
      const r = { tickLower: base - 6000, tickUpper: base + 6000 };
      const need = amountsForLiquidity({ liquidity: 2n * 10n ** 16n, sqrtPriceX96: st.sqrtPriceX96, ...r, roundUp: true });
      for (const [token, amount] of [
        [key.currency0, need.amount0],
        [key.currency1, need.amount1],
      ] as const) {
        const state = await readPermit2State(node.client, d, { token, owner: seeder, spender: d.positionManager });
        for (const s of planPermit2Approvals({ deployment: d, state, required: amount, now: await chainNow(node.client) }).steps) {
          await execute(node, s, `seed approval ${p.name}`);
        }
      }
      const now = await chainNow(node.client);
      await execute(
        node,
        buildMintPosition({ deployment: d, poolKey: key, ...r, liquidity: 2n * 10n ** 16n, amount0Max: need.amount0, amount1Max: need.amount1, caller: seeder, deadline: now + 300n, now }),
        `seed liquidity ${p.name}`,
      );
    }
    const config = {
      version: 1,
      chainId: 31337,
      rpcUrl: node.rpc,
      deployment: {
        poolManager: d.poolManager,
        positionManager: d.positionManager,
        permit2: d.permit2,
        universalRouter: d.universalRouter,
        stateView: d.stateView,
      },
      quoter,
      deploymentBlock: deploymentBlock.toString(),
      deploymentBlockHash,
      tokens,
      pools,
      generatedAt: new Date().toISOString(),
      accounts: node.accounts, // public dev-account ADDRESSES only (roles for the demo)
    };
    for (const f of opts.outFiles) writeFileSync(f, `${JSON.stringify(config, null, 2)}\n`);
    return { node, config, stop: () => node.anvil.kill() };
  } catch (e) {
    node.anvil.kill();
    throw e;
  }
}

if (import.meta.main) {
  const out = join(import.meta.dirname, '..', 'public', 'deployment.local.json');
  const s = await startDevStack({ fromPort: 8545, outFiles: [out] });
  const a = s.node.accounts;
  console.log(`LiqSentry devstack ready
  RPC        ${s.node.rpc}  (chain 31337, local only)
  config     ${out}
  accounts   trader ${a.trader}
             alice  ${a.alice}
             bob    ${a.bob} (seeded liquidity)
Add the RPC to your wallet as chain 31337 and import ONE Anvil dev account that anvil documents
(these are public test keys; never use them on a real network). Ctrl+C stops Anvil.`);
  const stop = () => {
    s.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  setInterval(() => {}, 1 << 30);
}
