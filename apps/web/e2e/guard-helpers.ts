import { expect, type Page } from '@playwright/test';
import { getAddress, type Address } from 'viem';
import { foundry } from 'viem/chains';
import type { DevStack } from '../scripts/devstack.ts';
import { oracleAdminAbi, price18FromSqrt } from '../scripts/devstack-guard.ts';
import { chainNow, readPoolState, type Deployment, type PoolKey } from '../../../packages/sdk/src/index.ts';

/**
 * Anvil-only harness of the TradeGuard specs (P5 Phase 2). The mock oracle's updater is the devstack
 * deployer (a node-unlocked dev account): moving the reference price is a fixture step, never
 * something the app can do.
 */
export type GuardEntry = { name: string; poolKey: PoolKey; hook: Address; oracle: Address; maxDeviationBps: number; maxAgeSeconds: number };
export const guardEntry = (stack: DevStack) => (stack.config['hookedPools'] as GuardEntry[])[0] as GuardEntry;
const deployment = (stack: DevStack) => ({ ...(stack.config['deployment'] as object), chainId: stack.config['chainId'] }) as Deployment;
const weth = (stack: DevStack) => getAddress((stack.config['tokens'] as { address: string; symbol: string }[]).find((t) => t.symbol === 'WETH')?.address as string);
export const guardWethIs0 = (stack: DevStack) => getAddress(guardEntry(stack).poolKey.currency0) === weth(stack);

/** Current canonical pool price (mUSDC-A per WETH × 1e18) of the TradeGuard pool. */
export async function guardSpot18(stack: DevStack): Promise<bigint> {
  const key = guardEntry(stack).poolKey;
  const st = await readPoolState(stack.node.client, deployment(stack), key, { allowedHookedPools: [key] });
  return price18FromSqrt(st.sqrtPriceX96, guardWethIs0(stack));
}

/**
 * Writes one oracle round: `offsetBps` away from the current pool price (positive: oracle above the
 * pool), `ageSeconds` old; or a raw `answer`/`decimals` for out-of-domain cases.
 */
export async function setOracle(stack: DevStack, p: { offsetBps?: bigint; ageSeconds?: bigint; answer?: bigint; decimals?: number; updatedAt?: bigint }) {
  const now = await chainNow(stack.node.client);
  const answer = p.answer ?? ((await guardSpot18(stack)) * (10_000n + (p.offsetBps ?? 0n))) / 10_000n;
  const hash = await stack.node.wallet.writeContract({
    address: guardEntry(stack).oracle,
    abi: oracleAdminAbi,
    functionName: 'setRound',
    args: [answer, p.decimals ?? 18, p.updatedAt ?? now - (p.ageSeconds ?? 0n)],
    account: stack.node.accounts.deployer,
    chain: foundry,
  });
  const r = await stack.node.client.waitForTransactionReceipt({ hash });
  expect(r.status).toBe('success');
  return r.blockNumber;
}

/** Selects the TradeGuard pool on the Swap page and puts `symbol` on the input side. */
export async function pickGuardPool(page: Page, tokenIn: 'WETH' | 'mUSDC-A') {
  const opts = await page.getByTestId('pool-select').locator('option').allTextContents();
  const idx = opts.findIndex((o) => o.includes('TradeGuard'));
  expect(idx).toBeGreaterThanOrEqual(0);
  await page.getByTestId('pool-select').selectOption(String(idx));
  if ((await page.getByTestId('token-in').textContent()) !== tokenIn) await page.getByTestId('flip').click();
  await expect(page.getByTestId('token-in')).toHaveText(tokenIn);
}

/** Waits until the preview has been read at or after `minBlock` and returns its verdict. */
export async function verdictAfter(page: Page, minBlock: bigint): Promise<string> {
  const prev = page.getByTestId('guard-preview');
  await expect.poll(async () => BigInt((await prev.getAttribute('data-block')) ?? '0') >= minBlock, { timeout: 30_000 }).toBe(true);
  return (await prev.getAttribute('data-verdict')) ?? '';
}
