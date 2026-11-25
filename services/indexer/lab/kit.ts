/**
 * P6 G6 Security Lab: what a scenario is made of. A scenario gets the world and a recorder; every claim it makes is a
 * check with an EXPECTED value written by the scenario author and the ACTUAL value read from the chain.
 */
import { parseAbi, type Address } from 'viem';
import {
  amountsForLiquidity, buildBurnPosition, buildCollectFees, buildDecreaseLiquidity, buildMintPosition, readPoolState, readPositionContext,
} from '../../../packages/sdk/src/index.ts';
import type { Json } from './evidence.ts';
import type { World, Who } from './world.ts';

export type Rec = { check(name: string, expected: unknown, actual: unknown): void; measure(key: string, value: unknown): void };
export type Scenario = { id: string; title: string; refs: string[]; description: string; limits: string[]; run(w: World, r: Rec): Promise<void> };

/** bigint -> decimal string, recursively, so evidence is JSON and expected/actual compare by value. */
export function J(x: unknown): Json {
  if (typeof x === 'bigint') return x.toString();
  if (Array.isArray(x)) return x.map(J);
  if (x !== null && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, J(v)]));
  return (x === undefined ? null : x) as Json;
}

/** Runs fn, then puts the chain back exactly as it was (evm_snapshot / evm_revert). */
export async function branch<T>(w: World, fn: () => Promise<T>): Promise<T> {
  const id = await w.snapshot();
  try {
    return await fn();
  } finally {
    await w.revertTo(id);
  }
}

// ---- the contract's integer price maths, written again here (DeviationMath / FeePolicy), checked against the chain ----
export const BPS = 10_000n;
const absDiff = (a: bigint, b: bigint): bigint => (a > b ? a - b : b - a);
export const ceilDev = (p: bigint, o: bigint): bigint => {
  const n = absDiff(p, o) * BPS;
  return n / o + (n % o === 0n ? 0n : 1n);
};
export const within = (p: bigint, o: bigint, m: bigint): boolean => absDiff(p, o) * BPS <= m * o;
/** Largest oracle price ABOVE the pool price that is still within m bps. One more is outside. */
export const oracleAboveMax = (p: bigint, m: bigint): bigint => (p * BPS) / (BPS - m);
/** Smallest oracle price BELOW the pool price that is still within m bps. One less is outside. */
export const oracleBelowMin = (p: bigint, m: bigint): bigint => (p * BPS + (BPS + m) - 1n) / (BPS + m);
export const feeModel = (dev: bigint, improving: boolean): number => (improving || dev <= 50n ? 1000 : dev <= 200n ? 3000 : 6000);

/** Value of a (WETH, mUSDC-A) balance change at an oracle price, in raw mUSDC-A (6 decimals). price18 = mUSDC-A per WETH x 1e18 (human units). */
export const valueAt = (dWeth: bigint, dUsdc: bigint, price18: bigint): bigint => (dWeth * price18) / 10n ** 30n + dUsdc;

// ---- liquidity helpers (real PositionManager transactions, through the SDK builders) ----
const posmAbi = parseAbi(['function nextTokenId() view returns (uint256)']);
export async function mintLp(w: World, who: Who, liquidity: bigint): Promise<bigint> {
  const st = await readPoolState(w.client, w.dep, w.key, { allowedHookedPools: [w.key] });
  const spacing = w.key.tickSpacing;
  const base = Math.floor(st.tick / spacing) * spacing;
  const tickLower = base - 10 * spacing;
  const tickUpper = base + 11 * spacing;
  const need = amountsForLiquidity({ liquidity, sqrtPriceX96: st.sqrtPriceX96, tickLower, tickUpper, roundUp: true });
  const margin = (x: bigint): bigint => (x * 102n) / 100n + 1n;
  const tokenId = (await w.client.readContract({ address: w.dep.positionManager, abi: posmAbi, functionName: 'nextTokenId' })) as bigint;
  const now = await w.now();
  const plan = buildMintPosition({
    deployment: w.dep, poolKey: w.key, tickLower, tickUpper, liquidity, amount0Max: margin(need.amount0), amount1Max: margin(need.amount1),
    caller: w.addr(who), deadline: now + 600n, now, allowedHookedPools: [w.key],
  });
  await w.must(`${who} mints LP #${tokenId}`, { from: plan.from as Address, to: plan.to as Address, data: plan.data, value: plan.value });
  return tokenId;
}

export type LpStep = 'decrease' | 'collect' | 'burn';
/** One LP exit transaction by the NFT owner. Returns the on-chain status. `liquidity` is only used by 'decrease'. */
export async function lpExit(w: World, who: Who, tokenId: bigint, step: LpStep, liquidity = 0n): Promise<'success' | 'reverted'> {
  const context = await readPositionContext(w.client, w.dep, tokenId, w.addr(who));
  const now = await w.now();
  const t = { deployment: w.dep, context, deadline: now + 600n, now, allowedHookedPools: [w.key] };
  const plan =
    step === 'decrease' ? buildDecreaseLiquidity({ ...t, liquidity, amount0Min: 0n, amount1Min: 0n, allowZeroMinimums: true })
      : step === 'collect' ? buildCollectFees(t)
        : buildBurnPosition({ ...t, amount0Min: 0n, amount1Min: 0n, allowZeroMinimums: true });
  return (await w.sendPlan(`${who} LP #${tokenId} ${step}`, plan)).status;
}
export const lpLiquidity = async (w: World, who: Who, tokenId: bigint): Promise<bigint> => (await readPositionContext(w.client, w.dep, tokenId, w.addr(who))).liquidity;
