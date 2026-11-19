import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, type Address, type Hex } from 'viem';
import { v4QuoterAbi } from './abis.ts';
import { assertChain, checksum, type Deployment, type ReadClient } from './config.ts';
import { classifyRevert, decodeRevert, extractRevertData, fail, LiqSentryError, type DecodedRevert } from './errors.ts';
import { assertSlippageBps, assertUint128, maxWithSlippage, minWithSlippage } from './math.ts';
import { directionFor, hookedPoolOptions, poolId, poolKeyTuple, validatePoolKey, type PoolKey } from './pool.ts';

export type QuoteMode = 'EXACT_INPUT' | 'EXACT_OUTPUT';

/**
 * A quote reflects the pool state of ONE block as simulated by the official V4Quoter. It does not
 * guarantee the execution result: price, liquidity and ordering can change before mining.
 */
export type QuoteResult = {
  readonly chainId: number;
  readonly poolId: Hex;
  readonly poolKey: PoolKey;
  readonly mode: QuoteMode;
  readonly currencyIn: Address;
  readonly currencyOut: Address;
  readonly zeroForOne: boolean;
  /** amountIn for EXACT_INPUT, amountOut for EXACT_OUTPUT. */
  readonly specifiedAmount: bigint;
  /** amountOut for EXACT_INPUT, amountIn for EXACT_OUTPUT. */
  readonly quotedAmount: bigint;
  readonly gasEstimate: bigint;
  readonly blockNumber: bigint;
  /** Timestamp of the quoted block (chain time). */
  readonly blockTimestamp: bigint;
  readonly quoter: Address;
  readonly slippageBps: bigint;
  /** EXACT_INPUT: floor(quote*(1-bps)). EXACT_OUTPUT: ceil(quote*(1+bps)). */
  readonly limit: { readonly minAmountOut: bigint } | { readonly maxAmountIn: bigint };
  readonly warnings: readonly string[];
};

/** Quoter identity check: code present and bound to this deployment's PoolManager. */
export async function verifyQuoter(client: ReadClient, d: Deployment, quoterInput: string): Promise<Address> {
  assertChain(d.chainId, await client.getChainId());
  const quoter = checksum(quoterInput, 'quoter');
  const code = await client.getCode({ address: quoter });
  if (code === undefined || code === '0x') fail('MISSING_REQUIRED_DATA', 'no contract code at quoter', { quoter });
  const pm = await client.readContract({ address: quoter, abi: v4QuoterAbi, functionName: 'poolManager' });
  if (getAddress(pm) !== d.poolManager) fail('INVALID_INPUT', 'quoter is bound to a different PoolManager', { pm });
  return quoter;
}

function decodeQuoterRevert(data: Hex): DecodedRevert {
  try {
    const r = decodeErrorResult({ abi: v4QuoterAbi, data });
    const args = r.args ?? [];
    const inner =
      r.errorName === 'UnexpectedRevertBytes' && typeof args[0] === 'string' ? decodeQuoterRevert(args[0] as Hex) : undefined;
    return { data, name: r.errorName, args, inner };
  } catch {
    return decodeRevert(data);
  }
}

async function quote(
  client: ReadClient,
  d: Deployment,
  p: {
    quoter: Address;
    poolKey: PoolKey;
    tokenIn: string;
    amount: bigint;
    slippageBps: bigint;
    mode: QuoteMode;
    blockNumber?: bigint | undefined;
    allowedHookedPools?: readonly PoolKey[];
  },
): Promise<QuoteResult> {
  assertChain(d.chainId, await client.getChainId());
  const hooked = hookedPoolOptions(p);
  const key = validatePoolKey(p.poolKey, hooked);
  const dir = directionFor(key, p.tokenIn);
  assertUint128(p.amount, 'amount');
  assertSlippageBps(p.slippageBps);
  const block = p.blockNumber === undefined ? await client.getBlock({ blockTag: 'latest' }) : await client.getBlock({ blockNumber: p.blockNumber });
  const functionName = p.mode === 'EXACT_INPUT' ? 'quoteExactInputSingle' : 'quoteExactOutputSingle';
  const data = encodeFunctionData({
    abi: v4QuoterAbi,
    functionName,
    args: [{ poolKey: poolKeyTuple(key), zeroForOne: dir.zeroForOne, exactAmount: p.amount, hookData: '0x' }],
  });
  let raw: Hex | undefined;
  try {
    raw = (await client.call({ to: p.quoter, data, blockNumber: block.number })).data;
  } catch (cause) {
    const revertData = extractRevertData(cause);
    const revert = revertData === undefined ? undefined : decodeQuoterRevert(revertData);
    const name = revert?.inner?.name ?? revert?.name;
    // NotEnoughLiquidity is a fill problem, not slippage: keep it generic with its name.
    const code = revert === undefined ? 'SIMULATION_REVERTED' : classifyRevert(revert);
    throw new LiqSentryError(
      code,
      name === 'NotEnoughLiquidity' ? 'pool cannot fill the requested amount' : `quote failed${name === undefined ? '' : `: ${name}`}`,
      { revert },
      cause,
    );
  }
  if (raw === undefined || raw === '0x') fail('SIMULATION_REVERTED', 'empty quoter response');
  const [quoted, gasEstimate] = decodeFunctionResult({ abi: v4QuoterAbi, functionName, data: raw });
  const warnings: string[] = [];
  if (p.slippageBps === 0n) warnings.push('slippage 0: any price movement before mining makes the swap revert');
  if (quoted === 0n) warnings.push('quoted amount is 0');
  const limit =
    p.mode === 'EXACT_INPUT'
      ? { minAmountOut: quoted === 0n ? 0n : minWithSlippage(quoted, p.slippageBps) }
      : { maxAmountIn: maxWithSlippage(quoted, p.slippageBps) };
  return {
    chainId: d.chainId,
    poolId: poolId(key, hooked),
    poolKey: key,
    mode: p.mode,
    currencyIn: dir.currencyIn,
    currencyOut: dir.currencyOut,
    zeroForOne: dir.zeroForOne,
    specifiedAmount: p.amount,
    quotedAmount: quoted,
    gasEstimate,
    blockNumber: block.number,
    blockTimestamp: block.timestamp,
    quoter: p.quoter,
    slippageBps: p.slippageBps,
    limit,
    warnings,
  };
}

/** Exact-input single-pool quote via eth_call to the official V4Quoter (never broadcast). */
export function quoteExactInputSingle(
  client: ReadClient,
  d: Deployment,
  p: {
    quoter: Address;
    poolKey: PoolKey;
    tokenIn: string;
    amountIn: bigint;
    slippageBps: bigint;
    blockNumber?: bigint;
    allowedHookedPools?: readonly PoolKey[];
  },
): Promise<QuoteResult> {
  return quote(client, d, { ...p, amount: p.amountIn, mode: 'EXACT_INPUT' });
}

/** Exact-output single-pool quote via eth_call to the official V4Quoter (never broadcast). */
export function quoteExactOutputSingle(
  client: ReadClient,
  d: Deployment,
  p: {
    quoter: Address;
    poolKey: PoolKey;
    tokenIn: string;
    amountOut: bigint;
    slippageBps: bigint;
    blockNumber?: bigint;
    allowedHookedPools?: readonly PoolKey[];
  },
): Promise<QuoteResult> {
  return quote(client, d, { ...p, amount: p.amountOut, mode: 'EXACT_OUTPUT' });
}

/** Quote age in blocks and seconds relative to the current chain head; stale beyond the limits. */
export function quoteAge(
  q: Pick<QuoteResult, 'blockNumber' | 'blockTimestamp'>,
  head: { readonly number: bigint; readonly timestamp: bigint },
  limits: { readonly maxBlocks: bigint; readonly maxSeconds: bigint },
): { blocks: bigint; seconds: bigint; stale: boolean } {
  const blocks = head.number - q.blockNumber;
  const seconds = head.timestamp - q.blockTimestamp;
  if (blocks < 0n) fail('INVALID_INPUT', 'quote is from a block after the provided head');
  return { blocks, seconds, stale: blocks > limits.maxBlocks || seconds > limits.maxSeconds };
}
