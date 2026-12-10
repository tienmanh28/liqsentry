import { getAddress, numberToHex, type Address, type Hex } from 'viem';
import { positionManagerAbi, stateViewAbi } from './abis.ts';
import { assertChain, type Deployment, type ReadClient } from './config.ts';
import { classifyRevert, decodeRevert, extractRevertData, LiqSentryError, type LiqSentryErrorCode } from './errors.ts';
import { decodePositionInfo } from './liquidity.ts';
import { amountsForLiquidity } from './math.ts';
import { hookedPoolOptions, poolId as computePoolId, validatePoolKey, type PoolKey } from './pool.ts';

/**
 * Provenance of a read-model value:
 * - exact-onchain: returned verbatim by an official contract at `blockNumber`;
 * - derived: computed exactly from exact-onchain inputs at `blockNumber` (what an immediate
 *   transaction would see in that state, not what a later one will get);
 * - unavailable: needs data this model does not index (e.g. collected-fee history).
 */
export type Provenance = 'exact-onchain' | 'derived' | 'unavailable';

export type PoolState = {
  readonly chainId: number;
  readonly blockNumber: bigint;
  readonly poolId: Hex;
  readonly poolKey: PoolKey;
  readonly initialized: boolean;
  readonly sqrtPriceX96: bigint;
  /** The STORED tick (slot0). After a downward swap that stops exactly on a boundary it is
   * boundary-1 while the price equals the boundary price; never recompute it from the price. */
  readonly tick: number;
  readonly protocolFee: number;
  readonly lpFee: number;
  /** Active liquidity of the pool (exact-onchain). */
  readonly liquidity: bigint;
};

async function pinBlock(client: ReadClient, blockNumber: bigint | undefined): Promise<bigint> {
  return blockNumber ?? (await client.getBlock({ blockTag: 'latest' })).number;
}

function rpcFailure(what: string, cause: unknown): never {
  const data = extractRevertData(cause);
  const code = data === undefined ? 'MISSING_REQUIRED_DATA' : classifyRevert(decodeRevert(data));
  throw new LiqSentryError(code === 'SIMULATION_REVERTED' ? 'MISSING_REQUIRED_DATA' : code, what, {}, cause);
}

/** Pool state from StateView at one block. Pools have no address of their own in v4. */
export async function readPoolState(
  client: ReadClient,
  d: Deployment,
  key: PoolKey,
  options: { blockNumber?: bigint; allowedHookedPools?: readonly PoolKey[] } = {},
): Promise<PoolState> {
  assertChain(d.chainId, await client.getChainId());
  const hooked = hookedPoolOptions(options);
  const poolKey = validatePoolKey(key, hooked);
  const id = computePoolId(poolKey, hooked);
  const blockNumber = await pinBlock(client, options.blockNumber);
  const at = { address: d.stateView, abi: stateViewAbi, blockNumber } as const;
  try {
    const [slot0, liquidity] = await Promise.all([
      client.readContract({ ...at, functionName: 'getSlot0', args: [id] }),
      client.readContract({ ...at, functionName: 'getLiquidity', args: [id] }),
    ]);
    const [sqrtPriceX96, tick, protocolFee, lpFee] = slot0;
    return {
      chainId: d.chainId,
      blockNumber,
      poolId: id,
      poolKey,
      initialized: sqrtPriceX96 !== 0n,
      sqrtPriceX96,
      tick,
      protocolFee,
      lpFee,
      liquidity,
    };
  } catch (cause) {
    return rpcFailure('cannot read pool state', cause);
  }
}

// ------------------------------------------------------------------ prices (exact rationals)

/** price = numerator / denominator, in human units of quote per 1 base. */
export type Ratio = { readonly numerator: bigint; readonly denominator: bigint };

/**
 * Price of currency0 in currency1 human units: (sqrtP / 2^96)^2 * 10^dec0 / 10^dec1, kept as an
 * exact ratio (no floating point).
 */
export function price0In1(sqrtPriceX96: bigint, decimals0: number, decimals1: number): Ratio {
  if (sqrtPriceX96 <= 0n) throw new LiqSentryError('INVALID_POOL', 'pool is not initialized (sqrtPrice 0)');
  for (const dcm of [decimals0, decimals1]) {
    if (!Number.isInteger(dcm) || dcm < 0 || dcm > 77) throw new LiqSentryError('INVALID_INPUT', 'bad decimals');
  }
  return { numerator: sqrtPriceX96 * sqrtPriceX96 * 10n ** BigInt(decimals0), denominator: (1n << 192n) * 10n ** BigInt(decimals1) };
}

export function invert(r: Ratio): Ratio {
  if (r.numerator === 0n) throw new LiqSentryError('INVALID_INPUT', 'cannot invert a zero price');
  return { numerator: r.denominator, denominator: r.numerator };
}

/** Price of `base` in units of `quote` for the pool's two currencies (handles ordering). */
export function priceOf(
  state: Pick<PoolState, 'sqrtPriceX96' | 'poolKey'>,
  base: Address,
  decimals: { readonly [token: Address]: number },
): Ratio {
  const { currency0, currency1 } = state.poolKey;
  const d0 = decimals[currency0];
  const d1 = decimals[currency1];
  if (d0 === undefined || d1 === undefined) throw new LiqSentryError('MISSING_REQUIRED_DATA', 'decimals of both currencies required');
  const p = price0In1(state.sqrtPriceX96, d0, d1);
  const b = getAddress(base);
  if (b === currency0) return p;
  if (b === currency1) return invert(p);
  throw new LiqSentryError('INVALID_POOL', 'base is not a currency of this pool', { base: b });
}

/** Decimal string of a ratio, rounded DOWN to `fractionDigits` (display only). */
export function formatRatio(r: Ratio, fractionDigits: number): string {
  if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > 36) {
    throw new LiqSentryError('INVALID_INPUT', 'fractionDigits out of range');
  }
  const scaled = (r.numerator * 10n ** BigInt(fractionDigits)) / r.denominator;
  const s = scaled.toString().padStart(fractionDigits + 1, '0');
  return fractionDigits === 0 ? s : `${s.slice(0, -fractionDigits)}.${s.slice(-fractionDigits)}`;
}

// ------------------------------------------------------------------ positions

export type RangeStatus = 'IN_RANGE' | 'BELOW_RANGE' | 'ABOVE_RANGE' | 'CLOSED' | 'UNKNOWN';

/**
 * v4 activity convention: a position is active iff tickLower <= tick < tickUpper (stored tick).
 * BELOW: price under the range, the position holds only currency0. ABOVE: only currency1.
 * Out of range is not a loss by itself; it means the position earns no fees right now.
 */
export function rangeStatus(p: {
  tick: number;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
  initialized: boolean;
}): RangeStatus {
  if (p.liquidity === 0n) return 'CLOSED';
  if (!p.initialized) return 'UNKNOWN';
  if (p.tick < p.tickLower) return 'BELOW_RANGE';
  if (p.tick >= p.tickUpper) return 'ABOVE_RANGE';
  return 'IN_RANGE';
}

export type PositionView = {
  readonly chainId: number;
  readonly blockNumber: bigint;
  readonly tokenId: bigint;
  readonly positionManager: Address;
  /** ERC-721 owner: the party authorized to manage and entitled to the value. */
  readonly owner: Address;
  /** Token-specific approved spender (zero address = none). */
  readonly approved: Address;
  readonly poolId: Hex;
  readonly poolKey: PoolKey;
  readonly tickLower: number;
  readonly tickUpper: number;
  /** PositionManager.getPositionLiquidity (exact-onchain). */
  readonly liquidity: bigint;
  readonly pool: PoolState;
  readonly rangeStatus: RangeStatus;
  /** Raw PoolManager position: owner is ALWAYS the PositionManager, salt = bytes32(tokenId). */
  readonly corePosition: {
    readonly owner: Address;
    readonly salt: Hex;
    readonly liquidity: bigint;
    readonly feeGrowthInside0LastX128: bigint;
    readonly feeGrowthInside1LastX128: bigint;
  };
  /** Floor principal at this block's price; a withdrawal mined later uses the price at that time. */
  readonly principal: { readonly amount0: bigint; readonly amount1: bigint; readonly provenance: 'derived' };
  /** floor((growthInside - last) * L / 2^128): what an immediate collect in this state pays. */
  readonly uncollectedFees: { readonly amount0: bigint; readonly amount1: bigint; readonly provenance: 'derived' };
  readonly collectedFeeHistory: { readonly provenance: 'unavailable'; readonly note: string };
  readonly hasSubscriber: boolean;
  readonly subscriber: Address;
};

/** Errors thrown by readPosition's pool-key check: the position's pool is outside the SDK's scope (LIM-15). */
const unsupportedPoolErrors = new WeakSet<LiqSentryError>();

const Q128 = 1n << 128n;
const MOD = 1n << 256n;

/** Full position view at one block. Throws POSITION_NOT_FOUND for unminted/burned ids. */
export async function readPosition(
  client: ReadClient,
  d: Deployment,
  tokenId: bigint,
  options: { blockNumber?: bigint; allowedHookedPools?: readonly PoolKey[] } = {},
): Promise<PositionView> {
  const hooked = hookedPoolOptions(options);
  assertChain(d.chainId, await client.getChainId());
  const blockNumber = await pinBlock(client, options.blockNumber);
  const posm = { address: d.positionManager, abi: positionManagerAbi, blockNumber } as const;
  let owner: Address;
  try {
    owner = getAddress(await client.readContract({ ...posm, functionName: 'ownerOf', args: [tokenId] }));
  } catch (cause) {
    return rpcFailure(`cannot read owner of LP NFT #${tokenId}`, cause);
  }
  try {
    const [approved, poolAndInfo, liquidity] = await Promise.all([
      client.readContract({ ...posm, functionName: 'getApproved', args: [tokenId] }),
      client.readContract({ ...posm, functionName: 'getPoolAndPositionInfo', args: [tokenId] }),
      client.readContract({ ...posm, functionName: 'getPositionLiquidity', args: [tokenId] }),
    ]);
    const [k, info] = poolAndInfo;
    let poolKey: PoolKey;
    try {
      poolKey = validatePoolKey({
        currency0: getAddress(k.currency0),
        currency1: getAddress(k.currency1),
        fee: k.fee,
        tickSpacing: k.tickSpacing,
        hooks: getAddress(k.hooks),
      }, hooked);
    } catch (e) {
      // Same error object as before (callers see no change); only remembered so readPositions can skip it (LIM-15).
      if (e instanceof LiqSentryError) unsupportedPoolErrors.add(e);
      throw e;
    }
    const { tickLower, tickUpper, hasSubscriber } = decodePositionInfo(info);
    const pool = await readPoolState(client, d, poolKey, { blockNumber, ...hooked });
    const salt = numberToHex(tokenId, { size: 32 });
    const sv = { address: d.stateView, abi: stateViewAbi, blockNumber } as const;
    const [core, inside] = await Promise.all([
      client.readContract({ ...sv, functionName: 'getPositionInfo', args: [pool.poolId, d.positionManager, tickLower, tickUpper, salt] }),
      client.readContract({ ...sv, functionName: 'getFeeGrowthInside', args: [pool.poolId, tickLower, tickUpper] }),
    ]);
    const [coreL, last0, last1] = core;
    const owed = (g: bigint, last: bigint) => ((((g - last) % MOD) + MOD) % MOD * coreL) / Q128;
    const principal = amountsForLiquidity({ liquidity, sqrtPriceX96: pool.sqrtPriceX96, tickLower, tickUpper, roundUp: false });
    const subscriber = hasSubscriber
      ? getAddress(await client.readContract({ ...posm, functionName: 'subscriber', args: [tokenId] }))
      : ('0x0000000000000000000000000000000000000000' as Address);
    return {
      chainId: d.chainId,
      blockNumber,
      tokenId,
      positionManager: d.positionManager,
      owner,
      approved: getAddress(approved),
      poolId: pool.poolId,
      poolKey,
      tickLower,
      tickUpper,
      liquidity,
      pool,
      rangeStatus: rangeStatus({ tick: pool.tick, tickLower, tickUpper, liquidity, initialized: pool.initialized }),
      corePosition: { owner: d.positionManager, salt, liquidity: coreL, feeGrowthInside0LastX128: last0, feeGrowthInside1LastX128: last1 },
      principal: { ...principal, provenance: 'derived' },
      uncollectedFees: { amount0: owed(inside[0], last0), amount1: owed(inside[1], last1), provenance: 'derived' },
      collectedFeeHistory: { provenance: 'unavailable', note: 'needs ModifyLiquidity/ERC-20 transfer indexing (not in WP-2)' },
      hasSubscriber,
      subscriber,
    };
  } catch (cause) {
    if (cause instanceof LiqSentryError) throw cause;
    return rpcFailure(`cannot read LP NFT #${tokenId}`, cause);
  }
}

/** A position left out of a scan because its pool is outside the SDK's scope (LIM-15). */
export type SkippedPosition = { readonly tokenId: bigint; readonly code: LiqSentryErrorCode; readonly reason: string };
export type PositionScan = { readonly positions: readonly PositionView[]; readonly skipped: readonly SkippedPosition[] };

/**
 * Reads a list of LP NFTs (e.g. a wallet's inventory) at one block. A position whose pool the SDK does not support
 * (validatePoolKey rejects it: native ETH currency0 = address(0), a hooked pool not in `allowedHookedPools`, ...)
 * is skipped and reported in `skipped` with its code and reason instead of failing the whole list (LIM-15, Owner
 * approved 10/12/2026). Only that class is skipped: any other error (RPC, missing data) still throws, and acting on
 * the unsupported pool directly (readPosition, readPoolState, the builders) is still rejected as before.
 */
export async function readPositions(
  client: ReadClient,
  d: Deployment,
  tokenIds: readonly bigint[],
  options: { blockNumber?: bigint; allowedHookedPools?: readonly PoolKey[] } = {},
): Promise<PositionScan> {
  const at = { ...hookedPoolOptions(options), blockNumber: await pinBlock(client, options.blockNumber) }; // one block for the whole list
  const positions: PositionView[] = [];
  const skipped: SkippedPosition[] = [];
  for (const tokenId of tokenIds) {
    try {
      positions.push(await readPosition(client, d, tokenId, at));
    } catch (e) {
      if (!(e instanceof LiqSentryError) || !unsupportedPoolErrors.has(e)) throw e;
      const prefix = `[${e.code}] `;
      skipped.push({ tokenId, code: e.code, reason: e.message.startsWith(prefix) ? e.message.slice(prefix.length) : e.message });
    }
  }
  return { positions, skipped };
}
