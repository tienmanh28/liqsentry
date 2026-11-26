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

/**
 * Copies the caller's params ONCE (Review A2-01, same rule as B-I1). The quote is awaited between
 * quoting and building, so a getter or a params object the caller mutates meanwhile must not change
 * what is built. The plan is then built from the QUOTE's validated pool key, input currency and
 * amount, so its min/max always belongs to the amount and pool that were actually quoted.
 */
function snapshot(p: Common) {
  return {
    client: p.client,
    deployment: p.deployment,
    quoter: p.quoter,
    poolKey: p.poolKey,
    tokenIn: p.tokenIn,
    caller: p.caller,
    slippageBps: p.slippageBps,
    ttlSeconds: p.ttlSeconds,
    hooked: hookedPoolOptions(p),
  };
}

export async function prepareExactInputSwap(p: Common & { readonly amountIn: bigint }): Promise<PreparedSwap> {
  const amountIn = p.amountIn;
  const s = snapshot(p);
  const quote = await quoteExactInputSingle(s.client, s.deployment, {
    quoter: s.quoter,
    poolKey: s.poolKey,
    tokenIn: s.tokenIn,
    amountIn,
    slippageBps: s.slippageBps,
    ...s.hooked,
  });
  const now = quote.blockTimestamp;
  const deadline = now + s.ttlSeconds;
  assertDeadline(deadline, now);
  const minAmountOut = 'minAmountOut' in quote.limit ? quote.limit.minAmountOut : 0n;
  const plan = buildExactInputSingle({
    deployment: s.deployment,
    poolKey: quote.poolKey,
    tokenIn: quote.currencyIn,
    amountIn: quote.specifiedAmount,
    minAmountOut,
    caller: s.caller,
    deadline,
    now,
    ...s.hooked,
  });
  return { quote, plan, simulation: await simulatePlan(s.client, plan) };
}

export async function prepareExactOutputSwap(p: Common & { readonly amountOut: bigint }): Promise<PreparedSwap> {
  const amountOut = p.amountOut;
  const s = snapshot(p);
  const quote = await quoteExactOutputSingle(s.client, s.deployment, {
    quoter: s.quoter,
    poolKey: s.poolKey,
    tokenIn: s.tokenIn,
    amountOut,
    slippageBps: s.slippageBps,
    ...s.hooked,
  });
  const now = quote.blockTimestamp;
  const deadline = now + s.ttlSeconds;
  assertDeadline(deadline, now);
  const maxAmountIn = 'maxAmountIn' in quote.limit ? quote.limit.maxAmountIn : 0n;
  const plan = buildExactOutputSingle({
    deployment: s.deployment,
    poolKey: quote.poolKey,
    tokenIn: quote.currencyIn,
    amountOut: quote.specifiedAmount,
    maxAmountIn,
    caller: s.caller,
    deadline,
    now,
    ...s.hooked,
  });
  return { quote, plan, simulation: await simulatePlan(s.client, plan) };
}
