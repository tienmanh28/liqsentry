import { decodeFunctionData, encodeFunctionData, keccak256, type Hex } from 'viem';
import { positionManagerAbi, universalRouterAbi } from '../../../packages/sdk/src/abis.ts';

/** Deadline replaced by this constant before hashing (deadline = block time + 300 s differs per run). */
export const NORMALIZED_DEADLINE = 1n;

/**
 * Decodes UniversalRouter.execute / PositionManager.modifyLiquidities calldata, sets the outer
 * deadline to a constant and re-encodes. Everything else (commands, inputs, unlockData: pool key,
 * ticks, liquidity, limits, recipients) stays byte-for-byte. Unknown selectors throw.
 */
export function normalizeCalldata(data: Hex): Hex {
  try {
    const d = decodeFunctionData({ abi: universalRouterAbi, data });
    const [commands, inputs] = d.args;
    return encodeFunctionData({ abi: universalRouterAbi, functionName: 'execute', args: [commands, inputs, NORMALIZED_DEADLINE] });
  } catch {
    const d = decodeFunctionData({ abi: positionManagerAbi, data });
    if (d.functionName !== 'modifyLiquidities') throw new Error(`unexpected function ${d.functionName}`);
    const [unlockData] = d.args;
    return encodeFunctionData({ abi: positionManagerAbi, functionName: 'modifyLiquidities', args: [unlockData, NORMALIZED_DEADLINE] });
  }
}
export const normalizedHash = (data: Hex): Hex => keccak256(normalizeCalldata(data));
