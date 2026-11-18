import { decodeFunctionResult, encodeFunctionData, type Address } from 'viem';
import { LiqSentryError, quoteExactInputSingle, quoteExactOutputSingle, readPoolState, type ReadClient } from '../../../../packages/sdk/src/index.ts';
import type { PoolConfig, RuntimeConfig } from '../config/runtime.ts';
import { tokenOf } from '../config/runtime.ts';
import { hookBeforeSwapAbi, priceOracleAbi } from '../lib/tradeguardAbi.ts';
import { findHookRevert, guardVerdictOf, type HookRevert } from '../lib/tradeguardErrors.ts';

/**
 * Read-only TradeGuard preview (P5 Phase 2, Gate 2). Every value is read at ONE block. The verdict
 * comes ONLY from the V4Quoter simulation (eth_call) of the entered swap at that block. Oracle price,
 * spot price, deviation and direction are display facts: the deviation is a simple BigInt
 * ESTIMATE ("ước tính hiển thị"), never used to decide anything. The fee is read by an eth_call of
 * hook.beforeSwap with from = PoolManager (the hook's own pre-swap fee rule); unreadable -> shown so.
 */
export type GuardVerdict = 'ALLOWED' | 'BLOCKED' | 'ORACLE_FAIL_CLOSED' | 'OTHER_REVERT' | 'NO_AMOUNT';
export type GuardPreview = {
  readonly block: bigint;
  readonly oracle: { readonly ok: true; readonly price18: bigint; readonly updatedAt: bigint } | { readonly ok: false; readonly revert: HookRevert };
  readonly spot: { readonly sqrtPriceX96: bigint; readonly price18: bigint };
  /** Display estimate only (ceil |P-O|*1e4/O), undefined when the oracle is unreadable. */
  readonly deviationBpsEstimate: bigint | undefined;
  readonly maxDeviationBps: bigint;
  /** true when the swap sells WETH (pushes the canonical quote-per-WETH price down). */
  readonly sellsWeth: boolean;
  /** Display estimate of the first wei's direction; undefined without an oracle price. */
  readonly improving: boolean | undefined;
  readonly feePips: number | undefined;
  readonly verdict: GuardVerdict;
  readonly revert: HookRevert | undefined;
};

const OVERRIDE_FEE_FLAG = 0x400000;

/** Canonical quote-per-WETH price × 1e18 of a pool price (display only; same formula as PriceMath). */
export function spotPrice18(sqrtPriceX96: bigint, wethIs0: boolean, wethDecimals: number, quoteDecimals: number): bigint {
  const exp = 18 + wethDecimals - quoteDecimals;
  const s2 = sqrtPriceX96 * sqrtPriceX96;
  const q192 = 1n << 192n;
  if (s2 === 0n) return 0n;
  const scaleUp = exp >= 0 ? 10n ** BigInt(exp) : 1n;
  const scaleDown = exp >= 0 ? 1n : 10n ** BigInt(-exp);
  return wethIs0 ? (s2 * scaleUp) / (q192 * scaleDown) : (q192 * scaleUp) / (s2 * scaleDown);
}

/** ceil(|p - o| * 10_000 / o): the display estimate (o > 0). */
export function deviationBpsEstimate(p: bigint, o: bigint): bigint {
  const n = (p > o ? p - o : o - p) * 10_000n;
  return n / o + (n % o === 0n ? 0n : 1n);
}

export async function readGuardPreview(
  client: ReadClient,
  cfg: RuntimeConfig,
  pool: PoolConfig,
  p: { tokenIn: Address; mode: 'EXACT_INPUT' | 'EXACT_OUTPUT'; amount: bigint | undefined; blockNumber: bigint },
): Promise<GuardPreview> {
  const g = pool.guard;
  if (g === undefined) throw new LiqSentryError('UNSUPPORTED_OPERATION', 'pool has no TradeGuard');
  const opts = { allowedHookedPools: cfg.allowedHookedPools };
  const { blockNumber } = p;
  const weth = cfg.tokens.find((t) => t.symbol === 'WETH');
  const wethIs0 = weth !== undefined && pool.key.currency0 === weth.address;
  const base = tokenOf(cfg, wethIs0 ? pool.key.currency0 : pool.key.currency1);
  const quote = tokenOf(cfg, wethIs0 ? pool.key.currency1 : pool.key.currency0);
  const zeroForOne = p.tokenIn === pool.key.currency0;
  const sellsWeth = zeroForOne === wethIs0;

  const state = await readPoolState(client, cfg.deployment, pool.key, { ...opts, blockNumber });
  const spot = { sqrtPriceX96: state.sqrtPriceX96, price18: spotPrice18(state.sqrtPriceX96, wethIs0, base.decimals, quote.decimals) };

  let oracle: GuardPreview['oracle'];
  try {
    // Raw eth_call (not readContract) so the revert bytes stay reachable for decoding.
    const data = encodeFunctionData({ abi: priceOracleAbi, functionName: 'latestPrice18', args: [g.maxAgeSeconds] });
    const r = await client.call({ to: g.oracle, data, blockNumber });
    const [price18, updatedAt] = decodeFunctionResult({ abi: priceOracleAbi, functionName: 'latestPrice18', data: r.data ?? '0x' });
    oracle = { ok: true, price18, updatedAt };
  } catch (e) {
    const revert = findHookRevert(e);
    if (revert === undefined) throw e; // RPC / network failure: not an oracle verdict
    oracle = { ok: false, revert };
  }

  let feePips: number | undefined;
  try {
    const data = encodeFunctionData({
      abi: hookBeforeSwapAbi,
      functionName: 'beforeSwap',
      args: [cfg.deployment.universalRouter, pool.key, { zeroForOne, amountSpecified: -1n, sqrtPriceLimitX96: 0n }, '0x'],
    });
    const r = await client.call({ account: cfg.deployment.poolManager, to: g.hook, data, blockNumber });
    const [, , fee] = decodeFunctionResult({ abi: hookBeforeSwapAbi, functionName: 'beforeSwap', data: r.data ?? '0x' });
    feePips = (fee & OVERRIDE_FEE_FLAG) !== 0 ? fee & ~OVERRIDE_FEE_FLAG : undefined;
  } catch {
    feePips = undefined;
  }

  let verdict: GuardVerdict = 'NO_AMOUNT';
  let revert: HookRevert | undefined;
  if (p.amount !== undefined) {
    const q = { quoter: cfg.quoter, poolKey: pool.key, tokenIn: p.tokenIn, slippageBps: 0n, blockNumber, ...opts };
    try {
      await (p.mode === 'EXACT_INPUT'
        ? quoteExactInputSingle(client, cfg.deployment, { ...q, amountIn: p.amount })
        : quoteExactOutputSingle(client, cfg.deployment, { ...q, amountOut: p.amount }));
      verdict = 'ALLOWED';
    } catch (e) {
      revert = findHookRevert(e);
      if (revert === undefined) throw e; // no revert data: a read failure, never shown as a verdict
      verdict = guardVerdictOf(revert);
    }
  }

  const o18 = oracle.ok ? oracle.price18 : undefined;
  return {
    block: blockNumber,
    oracle,
    spot,
    deviationBpsEstimate: o18 === undefined || o18 === 0n ? undefined : deviationBpsEstimate(spot.price18, o18),
    maxDeviationBps: g.maxDeviationBps,
    sellsWeth,
    improving: o18 === undefined ? undefined : sellsWeth ? spot.price18 > o18 : spot.price18 < o18,
    feePips,
    verdict,
    revert,
  };
}
