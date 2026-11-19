import { parseUnits, type Address } from 'viem';
import {
  LiqSentryError,
  buildExactInputSingle,
  buildExactOutputSingle,
  erc20Abi,
  planPermit2Approvals,
  quoteAge,
  quoteExactInputSingle,
  quoteExactOutputSingle,
  readPermit2State,
  type QuoteResult,
  type ReadClient,
  type TransactionPlan,
} from '../../../../packages/sdk/src/index.ts';
import type { PoolConfig, RuntimeConfig } from '../config/runtime.ts';
import { DEFAULT_TTL_SECONDS, planTiming } from '../lib/chainTime.ts';

export { DEFAULT_TTL_SECONDS };

/** Quote freshness policy (PROPOSED, MVP): re-quote after 3 blocks or 60 s of chain time. */
export const QUOTE_LIMITS = { maxBlocks: 3n, maxSeconds: 60n } as const;

export type AmountParse = { readonly ok: true; readonly value: bigint } | { readonly ok: false; readonly error: string };

/** Decimal string -> base units with the token's decimals; rejects zero, negatives, junk, excess precision. */
export function parseTokenAmount(text: string, decimals: number): AmountParse {
  const t = text.trim();
  if (t === '') return { ok: false, error: 'enter an amount' };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: 'not a valid number' };
  const frac = t.split('.')[1] ?? '';
  if (frac.length > decimals) return { ok: false, error: `at most ${decimals} decimals` };
  const v = parseUnits(t, decimals);
  if (v <= 0n) return { ok: false, error: 'amount must be greater than 0' };
  if (v >= 1n << 128n) return { ok: false, error: 'amount too large' };
  return { ok: true, value: v };
}

/** Slippage text in percent -> basis points (0.01 % steps, 0..10 %). */
export function parseSlippage(text: string): AmountParse {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false, error: 'slippage like 0.5 (percent)' };
  const bps = parseUnits(t, 2);
  if (bps > 1_000n) return { ok: false, error: 'slippage above 10% is refused' };
  return { ok: true, value: bps };
}

export async function balanceOf(client: ReadClient, token: Address, owner: Address): Promise<bigint> {
  return client.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [owner] });
}

export async function getQuote(
  client: ReadClient,
  cfg: RuntimeConfig,
  p: { pool: PoolConfig; tokenIn: Address; mode: 'EXACT_INPUT' | 'EXACT_OUTPUT'; amount: bigint; slippageBps: bigint },
): Promise<QuoteResult> {
  const base = { quoter: cfg.quoter, poolKey: p.pool.key, tokenIn: p.tokenIn, slippageBps: p.slippageBps, allowedHookedPools: cfg.allowedHookedPools };
  return p.mode === 'EXACT_INPUT'
    ? quoteExactInputSingle(client, cfg.deployment, { ...base, amountIn: p.amount })
    : quoteExactOutputSingle(client, cfg.deployment, { ...base, amountOut: p.amount });
}

export function isQuoteStale(q: QuoteResult, head: { number: bigint; timestamp: bigint }): boolean {
  return quoteAge(q, head, QUOTE_LIMITS).stale;
}

/**
 * Turns a FRESH quote into: approvals still needed (exact amounts, short expiry) + the WP-1 swap
 * plan whose min-out / max-in come from the quote. Throws INSUFFICIENT_BALANCE before any prompt.
 */
export async function planSwap(
  client: ReadClient,
  cfg: RuntimeConfig,
  account: Address,
  q: QuoteResult,
  head: { number: bigint; timestamp: bigint },
): Promise<{ approvals: TransactionPlan[]; main: TransactionPlan; deadline: bigint }> {
  if (isQuoteStale(q, head)) throw new LiqSentryError('SLIPPAGE_CONSTRAINT', 'quote is stale: refresh it before swapping');
  const required = q.mode === 'EXACT_INPUT' ? q.specifiedAmount : 'maxAmountIn' in q.limit ? q.limit.maxAmountIn : 0n;
  const state = await readPermit2State(client, cfg.deployment, { token: q.currencyIn, owner: account, spender: cfg.deployment.universalRouter });
  const { now, deadline } = planTiming(head.timestamp, cfg.chainId);
  const approvals = planPermit2Approvals({ deployment: cfg.deployment, state, required, now });
  const common = {
    deployment: cfg.deployment,
    poolKey: q.poolKey,
    tokenIn: q.currencyIn,
    caller: account,
    deadline,
    now,
    allowedHookedPools: cfg.allowedHookedPools,
  };
  const main =
    q.mode === 'EXACT_INPUT'
      ? buildExactInputSingle({ ...common, amountIn: q.specifiedAmount, minAmountOut: 'minAmountOut' in q.limit ? q.limit.minAmountOut : 0n })
      : buildExactOutputSingle({ ...common, amountOut: q.specifiedAmount, maxAmountIn: required });
  return { approvals: [...approvals.steps], main, deadline };
}
