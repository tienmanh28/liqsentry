import type { Address } from 'viem';
import type { Deployment, ReadClient } from './config.ts';
import { assertDeadline } from './math.ts';
import type { TransactionPlan } from './plan.ts';
import { hookedPoolOptions, type PoolKey } from './pool.ts';
import { quoteExactInputSingle, quoteExactOutputSingle, type QuoteResult } from './quoter.ts';
import { simulatePlan, type SimulationResult } from './simulation.ts';
import { buildExactInputSingle, buildExactOutputSingle } from './swap.ts';

/**
 * Read -> quote -> apply slippage -> build -> simulate. Each step stays a separate, inspectable
 * result; nothing is signed or broadcast. The wallet/application decides whether to sign `plan`.
 * Simulation may fail (e.g. missing approvals); that is returned, not hidden or "fixed".
 */
export type PreparedSwap = {
  readonly quote: QuoteResult;
  readonly plan: TransactionPlan;
  readonly simulation: SimulationResult;
};

type Common = {
  readonly client: ReadClient;
  readonly deployment: Deployment;
  readonly quoter: Address;
  readonly poolKey: PoolKey;
  readonly tokenIn: string;
  readonly caller: string;
  /** Explicit; there is no default tolerance. */
  readonly slippageBps: bigint;
  readonly ttlSeconds: bigint;
  /** Verified TradeGuard PoolKeys (5 fields) a hooked key must equal; absent => hooked keys rejected. */
  readonly allowedHookedPools?: readonly PoolKey[];
};

export async function prepareExactInputSwap(p: Common & { readonly amountIn: bigint }): Promise<PreparedSwap> {
  const quote = await quoteExactInputSingle(p.client, p.deployment, {
    quoter: p.quoter,
    poolKey: p.poolKey,
    tokenIn: p.tokenIn,
    amountIn: p.amountIn,
    slippageBps: p.slippageBps,
    ...hookedPoolOptions(p),
  });
  const now = quote.blockTimestamp;
  const deadline = now + p.ttlSeconds;
  assertDeadline(deadline, now);
  const minAmountOut = 'minAmountOut' in quote.limit ? quote.limit.minAmountOut : 0n;
  const plan = buildExactInputSingle({
    deployment: p.deployment,
    poolKey: p.poolKey,
    tokenIn: p.tokenIn,
    amountIn: p.amountIn,
    minAmountOut,
    caller: p.caller,
    deadline,
    now,
    ...hookedPoolOptions(p),
  });
  return { quote, plan, simulation: await simulatePlan(p.client, plan) };
}

export async function prepareExactOutputSwap(p: Common & { readonly amountOut: bigint }): Promise<PreparedSwap> {
  const quote = await quoteExactOutputSingle(p.client, p.deployment, {
    quoter: p.quoter,
    poolKey: p.poolKey,
    tokenIn: p.tokenIn,
    amountOut: p.amountOut,
    slippageBps: p.slippageBps,
    ...hookedPoolOptions(p),
  });
  const now = quote.blockTimestamp;
  const deadline = now + p.ttlSeconds;
  assertDeadline(deadline, now);
  const maxAmountIn = 'maxAmountIn' in quote.limit ? quote.limit.maxAmountIn : 0n;
  const plan = buildExactOutputSingle({
    deployment: p.deployment,
    poolKey: p.poolKey,
    tokenIn: p.tokenIn,
    amountOut: p.amountOut,
    maxAmountIn,
    caller: p.caller,
    deadline,
    now,
    ...hookedPoolOptions(p),
  });
  return { quote, plan, simulation: await simulatePlan(p.client, plan) };
}
