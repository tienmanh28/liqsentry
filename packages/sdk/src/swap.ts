import { concatHex, encodeAbiParameters, encodeFunctionData, numberToHex, type Hex } from 'viem';
import { poolKeyComponents, universalRouterAbi } from './abis.ts';
import { checksum, type Deployment } from './config.ts';
import { Actions, ActionConstants, Commands } from './constants.ts';
import { fail } from './errors.ts';
import { assertDeadline, assertUint128 } from './math.ts';
import type { TransactionPlan } from './plan.ts';
import { directionFor, hookedPoolOptions, poolKeyTuple, validatePoolKey, type PoolKey } from './pool.ts';
import { resolveRecipient, type RecipientCheck } from './recipient.ts';

const exactInputSingleParams = [
  {
    type: 'tuple',
    components: [
      { name: 'poolKey', type: 'tuple', components: poolKeyComponents },
      { name: 'zeroForOne', type: 'bool' },
      { name: 'amountIn', type: 'uint128' },
      { name: 'amountOutMinimum', type: 'uint128' },
      { name: 'minHopPriceX36', type: 'uint256' },
      { name: 'hookData', type: 'bytes' },
    ],
  },
] as const;

const exactOutputSingleParams = [
  {
    type: 'tuple',
    components: [
      { name: 'poolKey', type: 'tuple', components: poolKeyComponents },
      { name: 'zeroForOne', type: 'bool' },
      { name: 'amountOut', type: 'uint128' },
      { name: 'amountInMaximum', type: 'uint128' },
      { name: 'minHopPriceX36', type: 'uint256' },
      { name: 'hookData', type: 'bytes' },
    ],
  },
] as const;

export function actionBytes(actions: readonly number[]): Hex {
  return concatHex(actions.map((a) => numberToHex(a, { size: 1 })));
}

/** UniversalRouter.execute(V4_SWAP, [abi.encode(actions, params)], deadline). */
function routerCall(actions: readonly number[], params: readonly Hex[], deadline: bigint): Hex {
  const input = encodeAbiParameters(
    [{ type: 'bytes' }, { type: 'bytes[]' }],
    [actionBytes(actions), [...params]],
  );
  return encodeFunctionData({
    abi: universalRouterAbi,
    functionName: 'execute',
    args: [numberToHex(Commands.V4_SWAP, { size: 1 }), [input], deadline],
  });
}

type SwapCommon = {
  readonly deployment: Deployment;
  readonly poolKey: PoolKey;
  readonly tokenIn: string;
  /** Signer that pays the input (Permit2 allowance owner). */
  readonly caller: string;
  readonly deadline: bigint;
  /** Current CHAIN time (latest block timestamp), not the local clock. */
  readonly now: bigint;
  readonly recipient?: string | undefined;
  readonly acknowledgeForeignRecipient?: boolean | undefined;
  readonly recipientCheck?: RecipientCheck | undefined;
  readonly acknowledgeContractRecipient?: boolean | undefined;
  /** Verified TradeGuard PoolKeys (5 fields) a hooked key must equal; absent => hooked keys rejected. */
  readonly allowedHookedPools?: readonly PoolKey[];
};

function prepare(p: SwapCommon) {
  const key = validatePoolKey(p.poolKey, hookedPoolOptions(p));
  const caller = checksum(p.caller, 'caller');
  assertDeadline(p.deadline, p.now);
  const dir = directionFor(key, p.tokenIn);
  const { recipient, warnings } = resolveRecipient({
    defaultRecipient: caller,
    requested: p.recipient,
    acknowledgeForeignRecipient: p.acknowledgeForeignRecipient,
    recipientCheck: p.recipientCheck,
    acknowledgeContractRecipient: p.acknowledgeContractRecipient,
    deployment: p.deployment,
    forbidden: [key.currency0, key.currency1],
  });
  return { key, caller, dir, recipient, warnings };
}

/**
 * Exact-input single-pool swap through the official UniversalRouter.
 * Plan (Lab policy A, ADR-0004 option A, PROPOSED): SWAP_EXACT_IN_SINGLE + SETTLE(input, amountIn,
 * payerIsUser) + TAKE_ALL(output, minAmountOut) to the caller, i.e. the full input is consumed or
 * the transaction reverts. A foreign recipient uses TAKE(output, recipient, OPEN_DELTA); the
 * minimum is then enforced by amountOutMinimum inside the swap action.
 * `minAmountOut` must come from a trusted quote (minWithSlippage); 0 is refused unless opted in.
 */
export function buildExactInputSingle(
  p: SwapCommon & {
    readonly amountIn: bigint;
    readonly minAmountOut: bigint;
    readonly allowZeroMinAmountOut?: boolean | undefined;
  },
): TransactionPlan {
  const { key, caller, dir, recipient, warnings } = prepare(p);
  assertUint128(p.amountIn, 'amountIn');
  assertUint128(p.minAmountOut, 'minAmountOut', true);
  if (p.minAmountOut === 0n && p.allowZeroMinAmountOut !== true) {
    fail('SLIPPAGE_CONSTRAINT', 'minAmountOut = 0 accepts any price; provide a quote-based minimum');
  }
  if (p.minAmountOut === 0n) warnings.push('minAmountOut is 0: no price protection');
  const swap = encodeAbiParameters(exactInputSingleParams, [
    {
      poolKey: poolKeyTuple(key),
      zeroForOne: dir.zeroForOne,
      amountIn: p.amountIn,
      amountOutMinimum: p.minAmountOut,
      minHopPriceX36: 0n,
      hookData: '0x',
    },
  ]);
  const settle = encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint256' }, { type: 'bool' }],
    [dir.currencyIn, p.amountIn, true],
  );
  const foreign = recipient !== caller;
  const take = foreign
    ? encodeAbiParameters(
        [{ type: 'address' }, { type: 'address' }, { type: 'uint256' }],
        [dir.currencyOut, recipient, ActionConstants.OPEN_DELTA],
      )
    : encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [dir.currencyOut, p.minAmountOut]);
  const data = routerCall(
    [Actions.SWAP_EXACT_IN_SINGLE, Actions.SETTLE, foreign ? Actions.TAKE : Actions.TAKE_ALL],
    [swap, settle, take],
    p.deadline,
  );
  return {
    kind: 'swapExactInputSingle',
    chainId: p.deployment.chainId,
    from: caller,
    to: p.deployment.universalRouter,
    data,
    value: 0n,
    summary: `swap exactly ${p.amountIn} of ${dir.currencyIn} for >= ${p.minAmountOut} of ${dir.currencyOut} to ${recipient}`,
    risk: foreign || p.minAmountOut === 0n ? 'HIGH' : 'LOW',
    warnings,
  };
}

/**
 * Exact-output single-pool swap: SWAP_EXACT_OUT_SINGLE + SETTLE_ALL(input, maxAmountIn) +
 * TAKE_ALL(output, amountOut) (foreign recipient: TAKE(output, recipient, amountOut)).
 * Only the actual debt is pulled; amountInMaximum bounds it on-chain.
 */
export function buildExactOutputSingle(
  p: SwapCommon & { readonly amountOut: bigint; readonly maxAmountIn: bigint },
): TransactionPlan {
  const { key, caller, dir, recipient, warnings } = prepare(p);
  assertUint128(p.amountOut, 'amountOut');
  assertUint128(p.maxAmountIn, 'maxAmountIn');
  const swap = encodeAbiParameters(exactOutputSingleParams, [
    {
      poolKey: poolKeyTuple(key),
      zeroForOne: dir.zeroForOne,
      amountOut: p.amountOut,
      amountInMaximum: p.maxAmountIn,
      minHopPriceX36: 0n,
      hookData: '0x',
    },
  ]);
  const settleAll = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [dir.currencyIn, p.maxAmountIn]);
  const foreign = recipient !== caller;
  const take = foreign
    ? encodeAbiParameters(
        [{ type: 'address' }, { type: 'address' }, { type: 'uint256' }],
        [dir.currencyOut, recipient, p.amountOut],
      )
    : encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [dir.currencyOut, p.amountOut]);
  const data = routerCall(
    [Actions.SWAP_EXACT_OUT_SINGLE, Actions.SETTLE_ALL, foreign ? Actions.TAKE : Actions.TAKE_ALL],
    [swap, settleAll, take],
    p.deadline,
  );
  return {
    kind: 'swapExactOutputSingle',
    chainId: p.deployment.chainId,
    from: caller,
    to: p.deployment.universalRouter,
    data,
    value: 0n,
    summary: `buy exactly ${p.amountOut} of ${dir.currencyOut} for <= ${p.maxAmountIn} of ${dir.currencyIn} to ${recipient}`,
    risk: foreign ? 'HIGH' : 'LOW',
    warnings,
  };
}
