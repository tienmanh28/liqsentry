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
  readPositionContext,
  readPositions,
  type IndexClient,
  type PoolKey,
  type PositionRisk,
  type PositionView,
  type SkippedPosition,
  type TransactionPlan,
} from '../../../../packages/sdk/src/index.ts';
import type { PoolConfig, RuntimeConfig } from '../config/runtime.ts';
import { planTiming } from '../lib/chainTime.ts';

export type PositionCard = { readonly position: PositionView; readonly risk: PositionRisk };

export type PortfolioView = {
  readonly owner: Address;
  readonly cards: readonly PositionCard[];
  readonly coverage: { readonly from: bigint; readonly to: bigint | null; readonly complete: boolean };
  readonly stale: readonly bigint[];
  /** LP NFTs of this owner left out because their pool is not supported (LIM-15); the rest of the list is still shown. */
  readonly skipped: readonly SkippedPosition[];
  readonly blockNumber: bigint;
};

/** One index per deployment (event discovery starts at the recorded deployment block). */
export function createIndex(cfg: RuntimeConfig): PositionEventIndex {
  return new PositionEventIndex({ deployment: cfg.deployment, startBlock: cfg.deploymentBlock, fromDeployment: true, maxBlockRange: 2_000n });
}

/**
 * `logsClient` serves the index scan only (eth_getLogs from the deployment block + the index's own block-hash checks, one node for both); the head,
 * ownership and position reads stay on `client` (P7-6c-1: the main public RPC prunes old history). The coverage flag says when the scan is behind the head.
 */
export async function loadPortfolio(client: IndexClient, logsClient: IndexClient, cfg: RuntimeConfig, index: PositionEventIndex, owner: Address): Promise<PortfolioView> {
  await index.sync(logsClient);
  const head = await client.getBlockNumber({ cacheTime: 0 });
  const owned = await getPositionsByOwner(client, cfg.deployment, index, owner, { blockNumber: head });
  const scan = await readPositions(client, cfg.deployment, owned.tokenIds, { blockNumber: head, allowedHookedPools: cfg.allowedHookedPools });
  const cards: PositionCard[] = [];
  for (const position of scan.positions) {
    const risk = await assessPositionRisk({ client, deployment: cfg.deployment, position, index, currentBlock: head });
    cards.push({ position, risk });
  }
  return {
    owner,
    cards,
    coverage: { from: owned.coverage.fromBlock, to: owned.coverage.toBlock, complete: owned.complete },
    stale: owned.stale,
    skipped: scan.skipped,
    blockNumber: head,
  };
}

/** Explicit ticks chosen by the user; validated by the SDK (validateTickRange) when the plan is built. */
export type CustomTicks = { readonly tickLower: number; readonly tickUpper: number };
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
  p: { pool: PoolConfig; preset: RangePreset | CustomTicks; budget0: bigint; budget1: bigint; slippageBps: bigint },
) {
  const st = await readPoolState(client, cfg.deployment, p.pool.key, { allowedHookedPools: cfg.allowedHookedPools });
  const head = await client.getBlock({ blockTag: 'latest' });
  const { tickLower, tickUpper } = typeof p.preset === 'string' ? presetTicks(st.tick, p.pool.key.tickSpacing, p.preset) : p.preset;
  const liquidity = liquidityForAmounts({ sqrtPriceX96: st.sqrtPriceX96, tickLower, tickUpper, amount0: p.budget0, amount1: p.budget1 });
  if (liquidity === 0n) throw new LiqSentryError('INVALID_INPUT', 'budget too small for this range');
  const need = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower, tickUpper, roundUp: true });
  const max0 = need.amount0 === 0n ? 0n : maxWithSlippage(need.amount0, p.slippageBps);
  const max1 = need.amount1 === 0n ? 0n : maxWithSlippage(need.amount1, p.slippageBps);
  const { now, deadline } = planTiming(head.timestamp, cfg.chainId);
  const approvals = await posmApprovals(client, cfg, owner, p.pool.key, max0, max1, now);
  const main = buildMintPosition({
    deployment: cfg.deployment,
    poolKey: p.pool.key,
    tickLower,
    tickUpper,
    liquidity,
    amount0Max: max0,
    amount1Max: max1,
    caller: owner,
    deadline,
    now,
    allowedHookedPools: cfg.allowedHookedPools,
  });
  // `preview` is display-only (same values the plan was built from); it never feeds back into a plan.
  return {
    approvals,
    main,
    preview: { tickLower, tickUpper, tick: st.tick, liquidity, deposit: need, max0, max1, blockNumber: head.number, deadline },
  };
}

/** Context is re-read right before building (authorization from chain, not from the card). */
async function context(client: IndexClient, cfg: RuntimeConfig, tokenId: bigint, caller: Address) {
  const ctx = await readPositionContext(client, cfg.deployment, tokenId, caller);
  const st = await readPoolState(client, cfg.deployment, ctx.poolKey, { allowedHookedPools: cfg.allowedHookedPools });
  const head = await client.getBlock({ blockTag: 'latest' });
  const { now, deadline } = planTiming(head.timestamp, cfg.chainId);
  return { ctx, st, now, deadline, blockNumber: head.number, allowedHookedPools: cfg.allowedHookedPools };
}

/** Display-only facts about an LP plan (same values it was built from); never feeds back into a plan. */
export type LpPreview = {
  readonly bound: 'max' | 'min' | 'none';
  readonly amount0: bigint;
  readonly amount1: bigint;
  readonly liquidity: bigint;
  readonly deadline: bigint;
  readonly blockNumber: bigint;
};

const minOrZero = (v: bigint, bps: bigint) => (v === 0n ? 0n : minWithSlippage(v, bps));

export async function planIncrease(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint, budget0: bigint, budget1: bigint, slippageBps: bigint) {
  const { ctx, st, now, deadline, blockNumber, allowedHookedPools } = await context(client, cfg, tokenId, caller);
  const liquidity = liquidityForAmounts({ sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, amount0: budget0, amount1: budget1 });
  if (liquidity === 0n) throw new LiqSentryError('INVALID_INPUT', 'budget too small for this range');
  const need = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: true });
  const max0 = need.amount0 === 0n ? 0n : maxWithSlippage(need.amount0, slippageBps);
  const max1 = need.amount1 === 0n ? 0n : maxWithSlippage(need.amount1, slippageBps);
  const approvals = await posmApprovals(client, cfg, caller, ctx.poolKey, max0, max1, now);
  const main = buildIncreaseLiquidity({ deployment: cfg.deployment, context: ctx, liquidity, amount0Max: max0, amount1Max: max1, deadline, now, allowedHookedPools });
  const preview: LpPreview = { bound: 'max', amount0: max0, amount1: max1, liquidity, deadline, blockNumber };
  return { approvals, main, preview };
}

export async function planDecrease(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint, percent: number, slippageBps: bigint) {
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new LiqSentryError('INVALID_INPUT', 'percent must be 1..100');
  const { ctx, st, now, deadline, blockNumber, allowedHookedPools } = await context(client, cfg, tokenId, caller);
  const liquidity = (ctx.liquidity * BigInt(percent)) / 100n;
  if (liquidity === 0n) throw new LiqSentryError('INVALID_INPUT', 'nothing to remove');
  const out = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: false });
  const min0 = minOrZero(out.amount0, slippageBps);
  const min1 = minOrZero(out.amount1, slippageBps);
  const main = buildDecreaseLiquidity({
    deployment: cfg.deployment,
    context: ctx,
    liquidity,
    amount0Min: min0,
    amount1Min: min1,
    deadline,
    now,
    allowedHookedPools,
  });
  const preview: LpPreview = { bound: 'min', amount0: min0, amount1: min1, liquidity, deadline, blockNumber };
  return { approvals: [] as TransactionPlan[], main, preview };
}

export async function planCollect(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint) {
  const { ctx, now, deadline, blockNumber, allowedHookedPools } = await context(client, cfg, tokenId, caller);
  const preview: LpPreview = { bound: 'none', amount0: 0n, amount1: 0n, liquidity: 0n, deadline, blockNumber };
  return { approvals: [] as TransactionPlan[], main: buildCollectFees({ deployment: cfg.deployment, context: ctx, deadline, now, allowedHookedPools }), preview };
}

export async function planBurn(client: IndexClient, cfg: RuntimeConfig, caller: Address, tokenId: bigint, slippageBps: bigint) {
  const { ctx, st, now, deadline, blockNumber, allowedHookedPools } = await context(client, cfg, tokenId, caller);
  const out = amountsForLiquidity({ liquidity: ctx.liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower: ctx.tickLower, tickUpper: ctx.tickUpper, roundUp: false });
  const min0 = minOrZero(out.amount0, slippageBps);
  const min1 = minOrZero(out.amount1, slippageBps);
  const main = buildBurnPosition({
    deployment: cfg.deployment,
    context: ctx,
    amount0Min: min0,
    amount1Min: min1,
    allowZeroMinimums: ctx.liquidity === 0n || (out.amount0 === 0n && out.amount1 === 0n),
    deadline,
    now,
    allowedHookedPools,
  });
  const preview: LpPreview = { bound: 'min', amount0: min0, amount1: min1, liquidity: ctx.liquidity, deadline, blockNumber };
  return { approvals: [] as TransactionPlan[], main, preview };
}
