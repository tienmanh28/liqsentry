import type { Address } from 'viem';
import {
  LiqSentryError,
  PositionEventIndex,
  amountsForLiquidity,
  assessPositionRisk,
  buildBurnPosition,
  buildCollectFees,
  buildDecreaseLiquidity,
  buildIncreaseLiquidity,
  buildMintPosition,
  getPositionsByOwner,
  liquidityForAmounts,
  maxWithSlippage,
  minWithSlippage,
  planPermit2Approvals,
  readPermit2State,
  readPoolState,
  readPosition,
  readPositionContext,
  type IndexClient,
  type PoolKey,
  type PositionRisk,
  type PositionView,
  type RangeStatus,
  type TransactionPlan,
} from '../../../../packages/sdk/src/index.ts';
import type { PoolConfig, RuntimeConfig } from '../config/runtime.ts';
import { DEFAULT_TTL_SECONDS } from './swap.ts';

/** Plain-language range explanations (never "loss"). */
export const RANGE_TEXT: Readonly<Record<RangeStatus, { title: string; body: string }>> = {
  IN_RANGE: { title: 'In range', body: 'The current price is inside your range: the position is active and earns swap fees.' },
  BELOW_RANGE: {
    title: 'Below range',
    body: 'The price is under your range: the position currently holds only the first token and earns no fees until the price returns. This is not a loss by itself.',
  },
  ABOVE_RANGE: {
    title: 'Above range',
    body: 'The price is over your range: the position currently holds only the second token and earns no fees until the price returns. This is not a loss by itself.',
  },
  CLOSED: { title: 'Closed', body: 'No liquidity is left in this NFT. It can be burned to close it completely.' },
  UNKNOWN: { title: 'Unknown', body: 'The pool state could not be determined (pool not initialized).' },
};

export type PositionCard = { readonly position: PositionView; readonly risk: PositionRisk };

export type PortfolioView = {
  readonly owner: Address;
  readonly cards: readonly PositionCard[];
  readonly coverage: { readonly from: bigint; readonly to: bigint | null; readonly complete: boolean };
  readonly stale: readonly bigint[];
  readonly blockNumber: bigint;
};

/** One index per deployment (event discovery starts at the recorded deployment block). */
export function createIndex(cfg: RuntimeConfig): PositionEventIndex {
  return new PositionEventIndex({ deployment: cfg.deployment, startBlock: cfg.deploymentBlock, fromDeployment: true, maxBlockRange: 2_000n });
}

export async function loadPortfolio(client: IndexClient, cfg: RuntimeConfig, index: PositionEventIndex, owner: Address): Promise<PortfolioView> {
  await index.sync(client);
  const head = await client.getBlockNumber({ cacheTime: 0 });
  const owned = await getPositionsByOwner(client, cfg.deployment, index, owner, { blockNumber: head });
  const cards: PositionCard[] = [];
  for (const id of owned.tokenIds) {
    const position = await readPosition(client, cfg.deployment, id, { blockNumber: head });
    const risk = await assessPositionRisk({ client, deployment: cfg.deployment, position, index, currentBlock: head });
    cards.push({ position, risk });
  }
  return {
    owner,
    cards,
    coverage: { from: owned.coverage.fromBlock, to: owned.coverage.toBlock, complete: owned.complete },
    stale: owned.stale,
    blockNumber: head,
  };
}

export type RangePreset = 'NARROW' | 'MEDIUM' | 'WIDE';
/** Price width each side: ±1 %, ±5 %, ±20 %. Tick math only (not money). */
const PRESET_PCT: Readonly<Record<RangePreset, number>> = { NARROW: 0.01, MEDIUM: 0.05, WIDE: 0.2 };

export function presetTicks(tick: number, spacing: number, preset: RangePreset): { tickLower: number; tickUpper: number } {
  const offset = Math.max(spacing, Math.round(Math.log(1 + PRESET_PCT[preset]) / Math.log(1.0001)));
  const lower = Math.floor((tick - offset) / spacing) * spacing;
  const upper = Math.ceil((tick + offset) / spacing) * spacing;
  return { tickLower: lower, tickUpper: upper === lower ? upper + spacing : upper };
}

async function posmApprovals(client: IndexClient, cfg: RuntimeConfig, owner: Address, key: PoolKey, need0: bigint, need1: bigint, now: bigint) {
  const steps: TransactionPlan[] = [];
  for (const [token, need] of [
    [key.currency0, need0],
    [key.currency1, need1],
  ] as const) {
    if (need === 0n) continue;
    const state = await readPermit2State(client, cfg.deployment, { token, owner, spender: cfg.deployment.positionManager });
    steps.push(...planPermit2Approvals({ deployment: cfg.deployment, state, required: need, now }).steps);
  }
  return steps;
}

/** Mint plan from token budgets: L = liquidityForAmounts(budgets), max = ceil(deposit) + slippage. */
export async function planMint(
  client: IndexClient,
  cfg: RuntimeConfig,
  owner: Address,
  p: { pool: PoolConfig; preset: RangePreset; budget0: bigint; budget1: bigint; slippageBps: bigint },
) {
  const st = await readPoolState(client, cfg.deployment, p.pool.key);
  const head = await client.getBlock({ blockTag: 'latest' });
  const { tickLower, tickUpper } = presetTicks(st.tick, p.pool.key.tickSpacing, p.preset);
  const liquidity = liquidityForAmounts({ sqrtPriceX96: st.sqrtPriceX96, tickLower, tickUpper, amount0: p.budget0, amount1: p.budget1 });
  if (liquidity === 0n) throw new LiqSentryError('INVALID_INPUT', 'budget too small for this range');
  const need = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower, tickUpper, roundUp: true });
  const max0 = need.amount0 === 0n ? 0n : maxWithSlippage(need.amount0, p.slippageBps);
  const max1 = need.amount1 === 0n ? 0n : maxWithSlippage(need.amount1, p.slippageBps);
  const approvals = await posmApprovals(client, cfg, owner, p.pool.key, max0, max1, head.timestamp);
  const main = buildMintPosition({
    deployment: cfg.deployment,
    poolKey: p.pool.key,
    tickLower,
    tickUpper,
    liquidity,
    amount0Max: max0,
    amount1Max: max1,
    caller: owner,
    deadline: head.timestamp + DEFAULT_TTL_SECONDS,
    now: head.timestamp,
  });
  return { approvals, main, preview: { tickLower, tickUpper, liquidity, deposit: need, max0, max1 } };
}

/** Context is re-read right before building (authorization from chain, not from the card). */
async function context(client: IndexClient, cfg: RuntimeConfig, tokenId: bigint, caller: Address) {
  const ctx = await readPositionContext(client, cfg.deployment, tokenId, caller);
  const st = await readPoolState(client, cfg.deployment, ctx.poolKey);
  const head = await client.getBlock({ blockTag: 'latest' });
  return { ctx, st, now: head.timestamp, deadline: head.timestamp + DEFAULT_TTL_SECONDS };
}

const minOrZero = (v: bigint, bps: bigint) => (v === 0n ? 0n : minWithSlippage(v, bps));

export async function planIncrease(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint, budget0: bigint, budget1: bigint, slippageBps: bigint) {
  const { ctx, st, now, deadline } = await context(client, cfg, tokenId, caller);
  const liquidity = liquidityForAmounts({ sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, amount0: budget0, amount1: budget1 });
  if (liquidity === 0n) throw new LiqSentryError('INVALID_INPUT', 'budget too small for this range');
  const need = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: true });
  const max0 = need.amount0 === 0n ? 0n : maxWithSlippage(need.amount0, slippageBps);
  const max1 = need.amount1 === 0n ? 0n : maxWithSlippage(need.amount1, slippageBps);
  const approvals = await posmApprovals(client, cfg, caller, ctx.poolKey, max0, max1, now);
  const main = buildIncreaseLiquidity({ deployment: cfg.deployment, context: ctx, liquidity, amount0Max: max0, amount1Max: max1, deadline, now });
  return { approvals, main };
}

export async function planDecrease(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint, percent: number, slippageBps: bigint) {
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new LiqSentryError('INVALID_INPUT', 'percent must be 1..100');
  const { ctx, st, now, deadline } = await context(client, cfg, tokenId, caller);
  const liquidity = (ctx.liquidity * BigInt(percent)) / 100n;
  if (liquidity === 0n) throw new LiqSentryError('INVALID_INPUT', 'nothing to remove');
  const out = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: false });
  const main = buildDecreaseLiquidity({
    deployment: cfg.deployment,
    context: ctx,
    liquidity,
    amount0Min: minOrZero(out.amount0, slippageBps),
    amount1Min: minOrZero(out.amount1, slippageBps),
    deadline,
    now,
  });
  return { approvals: [] as TransactionPlan[], main };
}

export async function planCollect(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint) {
  const { ctx, now, deadline } = await context(client, cfg, tokenId, caller);
  return { approvals: [] as TransactionPlan[], main: buildCollectFees({ deployment: cfg.deployment, context: ctx, deadline, now }) };
}

export async function planBurn(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint, slippageBps: bigint) {
  const { ctx, st, now, deadline } = await context(client, cfg, tokenId, caller);
  const out = amountsForLiquidity({ liquidity: ctx.liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: false });
  const main = buildBurnPosition({
    deployment: cfg.deployment,
    context: ctx,
    amount0Min: minOrZero(out.amount0, slippageBps),
    amount1Min: minOrZero(out.amount1, slippageBps),
    allowZeroMinimums: ctx.liquidity === 0n || (out.amount0 === 0n && out.amount1 === 0n),
    deadline,
    now,
  });
  return { approvals: [] as TransactionPlan[], main };
}
