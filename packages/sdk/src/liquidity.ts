import { encodeAbiParameters, encodeFunctionData, getAddress, zeroAddress, type Address, type Hex } from 'viem';
import { poolKeyComponents, positionManagerAbi } from './abis.ts';
import { assertChain, checksum, type Deployment, type ReadClient } from './config.ts';
import { Actions } from './constants.ts';
import { classifyRevert, decodeRevert, extractRevertData, fail, LiqSentryError } from './errors.ts';
import { assertDeadline, assertUint128 } from './math.ts';
import type { TransactionPlan } from './plan.ts';
import { hookedPoolOptions, poolKeyTuple, validatePoolKey, validateTickRange, type PoolKey } from './pool.ts';
import { resolveRecipient, type RecipientCheck } from './recipient.ts';
import { actionBytes } from './swap.ts';

/**
 * On-chain facts about one LP NFT as seen by `caller`, read immediately before building. NFT
 * ownership (ERC-721) is what matters for authorization; the raw PoolManager position is always
 * owned by the PositionManager with salt = tokenId and is never used for authorization.
 */
export type PositionContext = {
  readonly chainId: number;
  readonly tokenId: bigint;
  readonly caller: Address;
  readonly owner: Address;
  readonly approved: Address;
  readonly callerIsOperator: boolean;
  readonly role: 'owner' | 'approved' | 'operator' | 'none';
  readonly poolKey: PoolKey;
  readonly tickLower: number;
  readonly tickUpper: number;
  readonly liquidity: bigint;
  readonly hasSubscriber: boolean;
  readonly subscriber: Address;
  readonly readAtBlock: bigint;
};

const int24 = (x: bigint): number => {
  const v = Number(x & 0xffffffn);
  return v >= 0x800000 ? v - 0x1000000 : v;
};

/** PositionInfoLibrary layout: poolId(200) | tickUpper(24) | tickLower(24) | hasSubscriber(8). */
export function decodePositionInfo(info: bigint): { tickLower: number; tickUpper: number; hasSubscriber: boolean } {
  return { tickLower: int24(info >> 8n), tickUpper: int24(info >> 32n), hasSubscriber: (info & 0xffn) !== 0n };
}

export async function readPositionContext(
  client: ReadClient,
  d: Deployment,
  tokenId: bigint,
  callerInput: string,
): Promise<PositionContext> {
  assertChain(d.chainId, await client.getChainId());
  const caller = checksum(callerInput, 'caller');
  const block = await client.getBlock({ blockTag: 'latest' });
  const read = { address: d.positionManager, abi: positionManagerAbi, blockNumber: block.number } as const;
  let owner: Address;
  try {
    owner = getAddress(await client.readContract({ ...read, functionName: 'ownerOf', args: [tokenId] }));
  } catch (cause) {
    const data = extractRevertData(cause);
    const code = data === undefined ? 'SIMULATION_REVERTED' : classifyRevert(decodeRevert(data));
    throw new LiqSentryError(
      code === 'POSITION_NOT_FOUND' ? code : 'MISSING_REQUIRED_DATA',
      `cannot read owner of LP NFT #${tokenId}`,
      { tokenId },
      cause,
    );
  }
  const [approvedRaw, callerIsOperator, poolAndInfo, liquidity] = await Promise.all([
    client.readContract({ ...read, functionName: 'getApproved', args: [tokenId] }),
    client.readContract({ ...read, functionName: 'isApprovedForAll', args: [owner, caller] }),
    client.readContract({ ...read, functionName: 'getPoolAndPositionInfo', args: [tokenId] }),
    client.readContract({ ...read, functionName: 'getPositionLiquidity', args: [tokenId] }),
  ]);
  const [key, info] = poolAndInfo;
  const decoded = decodePositionInfo(info);
  const subscriber = decoded.hasSubscriber
    ? getAddress(await client.readContract({ ...read, functionName: 'subscriber', args: [tokenId] }))
    : zeroAddress;
  const approved = getAddress(approvedRaw);
  const role =
    caller === owner ? 'owner' : approved === caller ? 'approved' : callerIsOperator ? 'operator' : 'none';
  return {
    chainId: d.chainId,
    tokenId,
    caller,
    owner,
    approved,
    callerIsOperator,
    role,
    poolKey: {
      currency0: getAddress(key.currency0),
      currency1: getAddress(key.currency1),
      fee: key.fee,
      tickSpacing: key.tickSpacing,
      hooks: getAddress(key.hooks),
    },
    tickLower: decoded.tickLower,
    tickUpper: decoded.tickUpper,
    liquidity,
    hasSubscriber: decoded.hasSubscriber,
    subscriber,
    readAtBlock: block.number,
  };
}

function modifyCall(actions: readonly number[], params: readonly Hex[], deadline: bigint): Hex {
  const unlockData = encodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], [actionBytes(actions), [...params]]);
  return encodeFunctionData({ abi: positionManagerAbi, functionName: 'modifyLiquidities', args: [unlockData, deadline] });
}

const pair = (k: PoolKey) => encodeAbiParameters([{ type: 'address' }, { type: 'address' }], [k.currency0, k.currency1]);
const takePair = (k: PoolKey, to: Address) =>
  encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'address' }], [k.currency0, k.currency1, to]);
const changeParams = (id: bigint, l: bigint, a0: bigint, a1: bigint) =>
  encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint128' }, { type: 'uint128' }, { type: 'bytes' }],
    [id, l, a0, a1, '0x'],
  );

type RecipientOptions = {
  readonly recipient?: string | undefined;
  readonly acknowledgeForeignRecipient?: boolean | undefined;
  readonly recipientCheck?: RecipientCheck | undefined;
  readonly acknowledgeContractRecipient?: boolean | undefined;
};

type Timing = { readonly deadline: bigint; readonly now: bigint };

/** Optional verified TradeGuard PoolKeys (5 fields); absent => hooked keys rejected as before. */
type HookedPools = { readonly allowedHookedPools?: readonly PoolKey[] };

/**
 * Common guard for every builder that acts on an existing position. Returns the PoolKey that passed
 * validatePoolKey (a normalized snapshot): builders must encode this key, never re-read `ctx.poolKey`.
 */
function authorize(d: Deployment, ctx: PositionContext, t: Timing & HookedPools): { warnings: string[]; poolKey: PoolKey } {
  assertChain(d.chainId, ctx.chainId);
  assertDeadline(t.deadline, t.now);
  const poolKey = validatePoolKey(ctx.poolKey, hookedPoolOptions(t));
  if (ctx.role === 'none') {
    fail('UNAUTHORIZED_POSITION', `${ctx.caller} is not owner, approved or operator of #${ctx.tokenId}`, {
      tokenId: ctx.tokenId,
      owner: ctx.owner,
    });
  }
  const warnings: string[] = [];
  if (ctx.role !== 'owner') warnings.push(`acting as ${ctx.role} of #${ctx.tokenId} owned by ${ctx.owner}`);
  if (ctx.hasSubscriber) {
    warnings.push(
      `position has subscriber ${ctx.subscriber}: a reverting subscriber blocks this action until the owner unsubscribes`,
    );
  }
  return { warnings, poolKey };
}

function plan(
  kind: TransactionPlan['kind'],
  d: Deployment,
  from: Address,
  data: Hex,
  summary: string,
  warnings: string[],
  risk: TransactionPlan['risk'],
): TransactionPlan {
  return { kind, chainId: d.chainId, from, to: d.positionManager, data, value: 0n, summary, risk, warnings };
}

function minimums(a0: bigint, a1: bigint, allowZero: boolean | undefined, needed: boolean): string[] {
  assertUint128(a0, 'amount0Min', true);
  assertUint128(a1, 'amount1Min', true);
  if (needed && a0 === 0n && a1 === 0n && allowZero !== true) {
    fail('SLIPPAGE_CONSTRAINT', 'both minimums are 0: no protection on the withdrawn principal');
  }
  return needed && a0 === 0n && a1 === 0n ? ['minimums are 0: no slippage protection'] : [];
}

/**
 * MINT_POSITION + SETTLE_PAIR. The caller pays (via Permit2 -> PositionManager); the NFT goes to
 * the caller unless a foreign recipient is acknowledged. A contract recipient may be unable to
 * manage or return the NFT (minting uses _mint, not _safeMint; P301-F3).
 */
export function buildMintPosition(
  p: {
    readonly deployment: Deployment;
    readonly poolKey: PoolKey;
    readonly tickLower: number;
    readonly tickUpper: number;
    readonly liquidity: bigint;
    readonly amount0Max: bigint;
    readonly amount1Max: bigint;
    readonly caller: string;
  } & Timing &
    HookedPools &
    RecipientOptions,
): TransactionPlan {
  const key = validatePoolKey(p.poolKey, hookedPoolOptions(p));
  validateTickRange(p.tickLower, p.tickUpper, key.tickSpacing);
  assertDeadline(p.deadline, p.now);
  assertUint128(p.liquidity, 'liquidity');
  assertUint128(p.amount0Max, 'amount0Max', true);
  assertUint128(p.amount1Max, 'amount1Max', true);
  const caller = checksum(p.caller, 'caller');
  const { recipient, warnings } = resolveRecipient({
    defaultRecipient: caller,
    requested: p.recipient,
    acknowledgeForeignRecipient: p.acknowledgeForeignRecipient,
    recipientCheck: p.recipientCheck,
    acknowledgeContractRecipient: p.acknowledgeContractRecipient,
    deployment: p.deployment,
    // The pool's hook is never a recipient (A2-05): it has no path to return funds it is sent.
    forbidden: [key.currency0, key.currency1, ...(key.hooks === zeroAddress ? [] : [key.hooks])],
  });
  const mint = encodeAbiParameters(
    [
      { type: 'tuple', components: poolKeyComponents },
      { type: 'int24' },
      { type: 'int24' },
      { type: 'uint256' },
      { type: 'uint128' },
      { type: 'uint128' },
      { type: 'address' },
      { type: 'bytes' },
    ],
    [poolKeyTuple(key), p.tickLower, p.tickUpper, p.liquidity, p.amount0Max, p.amount1Max, recipient, '0x'],
  );
  return plan(
    'mintPosition',
    p.deployment,
    caller,
    modifyCall([Actions.MINT_POSITION, Actions.SETTLE_PAIR], [mint, pair(key)], p.deadline),
    `mint LP NFT [${p.tickLower}, ${p.tickUpper}) L=${p.liquidity}, pay <= ${p.amount0Max}/${p.amount1Max}, owner ${recipient}`,
    warnings,
    recipient === caller ? 'LOW' : 'HIGH',
  );
}

/**
 * INCREASE_LIQUIDITY + CLOSE_CURRENCY x2: principal is paid by the CALLER and any accrued fee
 * credit is paid to the CALLER (net settlement). A non-owner caller would therefore receive the
 * owner's fees, so that requires an explicit acknowledgement.
 */
export function buildIncreaseLiquidity(
  p: {
    readonly deployment: Deployment;
    readonly context: PositionContext;
    readonly liquidity: bigint;
    readonly amount0Max: bigint;
    readonly amount1Max: bigint;
    readonly acknowledgeFeesToCaller?: boolean | undefined;
  } & Timing &
    HookedPools,
): TransactionPlan {
  const ctx = p.context;
  const { warnings, poolKey } = authorize(p.deployment, ctx, p);
  assertUint128(p.liquidity, 'liquidity');
  assertUint128(p.amount0Max, 'amount0Max', true);
  assertUint128(p.amount1Max, 'amount1Max', true);
  if (ctx.role !== 'owner') {
    if (p.acknowledgeFeesToCaller !== true) {
      fail('UNSAFE_RECIPIENT', 'a non-owner increase pays the position fees to the caller; acknowledge explicitly', {
        tokenId: ctx.tokenId,
      });
    }
    warnings.push('accrued fees of this position are paid to you (the caller), not to the owner');
  }
  return plan(
    'increaseLiquidity',
    p.deployment,
    ctx.caller,
    modifyCall(
      [Actions.INCREASE_LIQUIDITY, Actions.CLOSE_CURRENCY, Actions.CLOSE_CURRENCY],
      [
        changeParams(ctx.tokenId, p.liquidity, p.amount0Max, p.amount1Max),
        encodeAbiParameters([{ type: 'address' }], [poolKey.currency0]),
        encodeAbiParameters([{ type: 'address' }], [poolKey.currency1]),
      ],
      p.deadline,
    ),
    `increase #${ctx.tokenId} by L=${p.liquidity}, principal <= ${p.amount0Max}/${p.amount1Max}`,
    warnings,
    ctx.role === 'owner' ? 'LOW' : 'HIGH',
  );
}

function withdrawalRecipient(d: Deployment, ctx: PositionContext, poolKey: PoolKey, r: RecipientOptions) {
  return resolveRecipient({
    defaultRecipient: ctx.owner, // value belongs to the NFT owner, even when an operator acts
    requested: r.recipient,
    acknowledgeForeignRecipient: r.acknowledgeForeignRecipient,
    recipientCheck: r.recipientCheck,
    acknowledgeContractRecipient: r.acknowledgeContractRecipient,
    deployment: d,
    // The pool's hook is never a recipient (A2-05): it has no path to return funds it is sent.
    forbidden: [poolKey.currency0, poolKey.currency1, ...(poolKey.hooks === zeroAddress ? [] : [poolKey.hooks])],
  });
}

/** DECREASE_LIQUIDITY + TAKE_PAIR(recipient). Default recipient = NFT owner (SDK-B2). */
export function buildDecreaseLiquidity(
  p: {
    readonly deployment: Deployment;
    readonly context: PositionContext;
    readonly liquidity: bigint;
    readonly amount0Min: bigint;
    readonly amount1Min: bigint;
    readonly allowZeroMinimums?: boolean | undefined;
  } & Timing &
    HookedPools &
    RecipientOptions,
): TransactionPlan {
  const ctx = p.context;
  const { warnings, poolKey } = authorize(p.deployment, ctx, p);
  assertUint128(p.liquidity, 'liquidity');
  if (p.liquidity > ctx.liquidity) {
    fail('INVALID_INPUT', 'cannot remove more liquidity than the position holds', {
      requested: p.liquidity,
      available: ctx.liquidity,
    });
  }
  warnings.push(...minimums(p.amount0Min, p.amount1Min, p.allowZeroMinimums, true));
  const r = withdrawalRecipient(p.deployment, ctx, poolKey, p);
  warnings.push(...r.warnings);
  return plan(
    'decreaseLiquidity',
    p.deployment,
    ctx.caller,
    modifyCall(
      [Actions.DECREASE_LIQUIDITY, Actions.TAKE_PAIR],
      [changeParams(ctx.tokenId, p.liquidity, p.amount0Min, p.amount1Min), takePair(poolKey, r.recipient)],
      p.deadline,
    ),
    `decrease #${ctx.tokenId} by L=${p.liquidity}, principal >= ${p.amount0Min}/${p.amount1Min} + fees to ${r.recipient}`,
    warnings,
    r.recipient === ctx.owner ? 'LOW' : 'HIGH',
  );
}

/**
 * Collect = DECREASE_LIQUIDITY(0) + TAKE_PAIR(recipient). An L=0 position cannot be poked
 * (CannotUpdateEmptyPosition upstream; its fees were already paid by the full decrease).
 */
export function buildCollectFees(
  p: { readonly deployment: Deployment; readonly context: PositionContext } & Timing & HookedPools & RecipientOptions,
): TransactionPlan {
  const ctx = p.context;
  const { warnings, poolKey } = authorize(p.deployment, ctx, p);
  if (ctx.liquidity === 0n) {
    fail('UNSUPPORTED_OPERATION', 'collect on an L=0 position reverts upstream; burn it instead', {
      tokenId: ctx.tokenId,
    });
  }
  const r = withdrawalRecipient(p.deployment, ctx, poolKey, p);
  warnings.push(...r.warnings);
  return plan(
    'collectFees',
    p.deployment,
    ctx.caller,
    modifyCall(
      [Actions.DECREASE_LIQUIDITY, Actions.TAKE_PAIR],
      [changeParams(ctx.tokenId, 0n, 0n, 0n), takePair(poolKey, r.recipient)],
      p.deadline,
    ),
    `collect fees of #${ctx.tokenId} to ${r.recipient}`,
    warnings,
    r.recipient === ctx.owner ? 'LOW' : 'HIGH',
  );
}

/** BURN_POSITION + TAKE_PAIR(recipient): removes all liquidity, pays principal + fees, burns the NFT. */
export function buildBurnPosition(
  p: {
    readonly deployment: Deployment;
    readonly context: PositionContext;
    readonly amount0Min: bigint;
    readonly amount1Min: bigint;
    readonly allowZeroMinimums?: boolean | undefined;
  } & Timing &
    HookedPools &
    RecipientOptions,
): TransactionPlan {
  const ctx = p.context;
  const { warnings, poolKey } = authorize(p.deployment, ctx, p);
  warnings.push(...minimums(p.amount0Min, p.amount1Min, p.allowZeroMinimums, ctx.liquidity > 0n));
  const r = withdrawalRecipient(p.deployment, ctx, poolKey, p);
  warnings.push(...r.warnings, `LP NFT #${ctx.tokenId} is destroyed; this cannot be undone`);
  const burn = encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'uint128' }, { type: 'uint128' }, { type: 'bytes' }],
    [ctx.tokenId, p.amount0Min, p.amount1Min, '0x'],
  );
  return plan(
    'burnPosition',
    p.deployment,
    ctx.caller,
    modifyCall([Actions.BURN_POSITION, Actions.TAKE_PAIR], [burn, takePair(poolKey, r.recipient)], p.deadline),
    `burn #${ctx.tokenId}: principal >= ${p.amount0Min}/${p.amount1Min} + fees to ${r.recipient}`,
    warnings,
    r.recipient === ctx.owner ? 'MEDIUM' : 'HIGH',
  );
}
