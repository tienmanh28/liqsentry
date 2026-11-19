import { getAddress, isAddress, parseAbi, zeroAddress, type Address, type PublicClient } from 'viem';
import { fail } from './errors.ts';

/**
 * Addresses of ONE deployment of the official contracts. Never hard-coded in business logic: the
 * caller provides them (e.g. from a deployment manifest) and verifyDeployment checks them on-chain.
 */
export type Deployment = {
  readonly chainId: number;
  readonly poolManager: Address;
  readonly positionManager: Address;
  readonly permit2: Address;
  readonly universalRouter: Address;
  readonly stateView: Address;
};

/** The read surface the SDK needs; a viem PublicClient satisfies it. */
export type ReadClient = Pick<
  PublicClient,
  'getChainId' | 'getCode' | 'readContract' | 'call' | 'estimateGas' | 'getBlock'
>;

export function checksum(value: string, field: string): Address {
  if (!isAddress(value, { strict: false })) fail('INVALID_INPUT', `${field} is not an address`, { value });
  const a = getAddress(value);
  if (a === zeroAddress) fail('INVALID_INPUT', `${field} must not be the zero address`, { field });
  return a;
}

export function defineDeployment(input: {
  chainId: number;
  poolManager: string;
  positionManager: string;
  permit2: string;
  universalRouter: string;
  stateView: string;
}): Deployment {
  if (!Number.isSafeInteger(input.chainId) || input.chainId <= 0) {
    fail('INVALID_INPUT', 'chainId must be a positive integer', { chainId: input.chainId });
  }
  const d: Deployment = {
    chainId: input.chainId,
    poolManager: checksum(input.poolManager, 'poolManager'),
    positionManager: checksum(input.positionManager, 'positionManager'),
    permit2: checksum(input.permit2, 'permit2'),
    universalRouter: checksum(input.universalRouter, 'universalRouter'),
    stateView: checksum(input.stateView, 'stateView'),
  };
  const all = [d.poolManager, d.positionManager, d.permit2, d.universalRouter, d.stateView];
  if (new Set(all).size !== all.length) fail('INVALID_INPUT', 'deployment addresses must be distinct');
  return d;
}

export function protocolAddresses(d: Deployment): readonly Address[] {
  return [d.poolManager, d.positionManager, d.permit2, d.universalRouter, d.stateView];
}

export function assertChain(expected: number, actual: number): void {
  if (expected !== actual) {
    fail('WRONG_CHAIN', `connected chain ${actual} != expected chain ${expected}`, { expected, actual });
  }
}

const linkAbi = parseAbi(['function poolManager() view returns (address)']);
/** PositionManager inherits Permit2Forwarder, whose public immutable getter is the only on-chain Permit2 handle. */
const permit2LinkAbi = parseAbi(['function permit2() view returns (address)']);

/**
 * Deployment identity check (SDK-B5): connected chain id, code at every address, and the
 * constructor links that bind PositionManager / UniversalRouter to this PoolManager, and the
 * PositionManager's Permit2 link (must equal `d.permit2`, ADR-0005).
 * Does not prove the bytecode is the official one (that is the deployment pipeline's job).
 */
export async function verifyDeployment(client: ReadClient, d: Deployment): Promise<void> {
  assertChain(d.chainId, await client.getChainId());
  for (const [name, address] of Object.entries({
    poolManager: d.poolManager,
    positionManager: d.positionManager,
    permit2: d.permit2,
    universalRouter: d.universalRouter,
    stateView: d.stateView,
  })) {
    const code = await client.getCode({ address });
    if (code === undefined || code === '0x') {
      fail('MISSING_REQUIRED_DATA', `no contract code at ${name}`, { name, address });
    }
  }
  for (const [name, address] of [
    ['positionManager', d.positionManager],
    ['universalRouter', d.universalRouter],
    ['stateView', d.stateView],
  ] as const) {
    const linked = await client.readContract({ address, abi: linkAbi, functionName: 'poolManager' });
    if (getAddress(linked) !== d.poolManager) {
      fail('INVALID_INPUT', `${name} is linked to a different PoolManager`, { name, linked });
    }
  }
  const permit2 = await client.readContract({ address: d.positionManager, abi: permit2LinkAbi, functionName: 'permit2' });
  if (getAddress(permit2) !== d.permit2) {
    fail('INVALID_INPUT', 'positionManager is linked to a different Permit2', { expected: d.permit2, linked: permit2 });
  }
}
