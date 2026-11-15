import type { Hex } from 'viem';
import { assertChain, type ReadClient } from './config.ts';
import { classifyRevert, decodeRevert, extractRevertData, fail, type DecodedRevert, type LiqSentryErrorCode } from './errors.ts';
import type { TransactionPlan } from './plan.ts';

export type SimulationResult =
  | { readonly ok: true; readonly gas: bigint | undefined; readonly blockNumber: bigint }
  | {
      readonly ok: false;
      readonly code: LiqSentryErrorCode;
      readonly revert: DecodedRevert | undefined;
      /** Original viem error, kept for debugging. */
      readonly cause: unknown;
      readonly blockNumber: bigint;
    };

/**
 * eth_call of the plan AS its `from` account against the latest block (after a chain-id and
 * contract-presence check). A passing simulation is NOT a guarantee: state, time and ordering can
 * change before the transaction is mined. Never broadcasts, never creates approvals.
 */
export async function simulatePlan(
  client: ReadClient,
  plan: TransactionPlan,
  options: { estimateGas?: boolean } = {},
): Promise<SimulationResult> {
  assertChain(plan.chainId, await client.getChainId());
  const code = await client.getCode({ address: plan.to });
  if (code === undefined || code === '0x') fail('MISSING_REQUIRED_DATA', 'no contract at plan.to', { to: plan.to });
  const block = await client.getBlock({ blockTag: 'latest' });
  const request = { account: plan.from, to: plan.to, data: plan.data, value: plan.value } as const;
  try {
    await client.call({ ...request, blockNumber: block.number });
  } catch (cause) {
    const data: Hex | undefined = extractRevertData(cause);
    const revert = data === undefined ? undefined : decodeRevert(data);
    return {
      ok: false,
      code: revert === undefined ? 'SIMULATION_REVERTED' : classifyRevert(revert),
      revert,
      cause,
      blockNumber: block.number,
    };
  }
  const gas = options.estimateGas === true ? await client.estimateGas(request) : undefined;
  return { ok: true, gas, blockNumber: block.number };
}

/** Latest block timestamp: the clock the contracts use for deadlines and Permit2 expirations. */
export async function chainNow(client: ReadClient): Promise<bigint> {
  return (await client.getBlock({ blockTag: 'latest' })).timestamp;
}
