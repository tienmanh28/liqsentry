/**
 * rvb-01 (Review B, B-L2): verifyDeployment must bind Permit2 to the stack (ADR-0005:
 * manager / Permit2 / WETH / descriptor links must point at the same instance). The only
 * on-chain handle is the public getter PositionManager.permit2() (Permit2Forwarder).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, erc20Abi, getAddress, type Hex } from 'viem';
import { LiqSentryError, defineDeployment, planPermit2Approvals, verifyDeployment, type ReadClient } from '../src/index.ts';
import { deployment } from './helpers.ts';

const ROGUE = getAddress('0x000000000000000000000000000000000000bad2');

type Call = { address: string; functionName: string };

/** Fake chain: every address has code; every link is right unless `permit2Of` says otherwise. */
function fakeClient(d: typeof deployment, permit2Of: string, calls: Call[] = []): ReadClient {
  return {
    getChainId: async () => d.chainId,
    getCode: async () => '0x6000' as Hex,
    readContract: async (p: { address: string; functionName: string }) => {
      calls.push({ address: p.address, functionName: p.functionName });
      if (p.functionName === 'poolManager') return d.poolManager;
      if (p.functionName === 'permit2') return permit2Of;
      throw new Error(`unexpected read ${p.functionName}`);
    },
  } as unknown as ReadClient;
}

test('B-L2 a PositionManager wired to a different Permit2 is rejected (INVALID_INPUT)', async () => {
  // The config names a Permit2 that has code but is not the one the PositionManager was built with.
  const d = defineDeployment({ ...deployment, permit2: ROGUE });
  await assert.rejects(
    verifyDeployment(fakeClient(d, deployment.permit2), d),
    (e: unknown) => e instanceof LiqSentryError && e.code === 'INVALID_INPUT' && /permit2/i.test(e.message),
  );
});

test('B-L2 the rejected config would have produced approve(rogue): nothing downstream is reached', async () => {
  const d = defineDeployment({ ...deployment, permit2: ROGUE });
  let reachedPlan = false;
  try {
    await verifyDeployment(fakeClient(d, deployment.permit2), d);
    // only reached when verify (wrongly) passes: the ERC-20 approve targets the rogue address
    const token = getAddress('0x00000000000000000000000000000000000000a1');
    const owner = getAddress('0x00000000000000000000000000000000000000c1');
    const steps = planPermit2Approvals({
      deployment: d,
      state: { token, owner, spender: d.universalRouter, balance: 10n ** 18n, erc20AllowanceToPermit2: 0n, permit2Amount: 0n, permit2Expiration: 0n, permit2Nonce: 0n },
      required: 5n,
      now: 1_000n,
    }) as unknown as { to: string; data: Hex }[];
    const erc20 = steps.find((s) => s.to === token);
    assert.ok(erc20 !== undefined);
    const { args } = decodeFunctionData({ abi: erc20Abi, data: erc20.data });
    reachedPlan = getAddress(args[0] as string) === ROGUE;
  } catch (e) {
    assert.ok(e instanceof LiqSentryError);
  }
  assert.equal(reachedPlan, false, 'verifyDeployment let a rogue Permit2 through');
});

test('B-L2 the matching Permit2 passes, regardless of address casing, and is read from PositionManager', async () => {
  const calls: Call[] = [];
  await verifyDeployment(fakeClient(deployment, deployment.permit2.toLowerCase(), calls), deployment);
  assert.deepEqual(calls.filter((c) => c.functionName === 'permit2'), [
    { address: deployment.positionManager, functionName: 'permit2' },
  ]);
});

test('B-L2 existing identity checks are unchanged: wrong chain, missing code, wrong PoolManager link', async () => {
  await assert.rejects(
    verifyDeployment(fakeClient(deployment, deployment.permit2), { ...deployment, chainId: 1 }),
    (e: unknown) => e instanceof LiqSentryError && e.code === 'WRONG_CHAIN',
  );
  const noCode = { ...fakeClient(deployment, deployment.permit2), getCode: async () => '0x' } as unknown as ReadClient;
  await assert.rejects(verifyDeployment(noCode, deployment), (e: unknown) => e instanceof LiqSentryError && e.code === 'MISSING_REQUIRED_DATA');
  const wrongManager = {
    ...fakeClient(deployment, deployment.permit2),
    readContract: async (p: { functionName: string }) => (p.functionName === 'permit2' ? deployment.permit2 : ROGUE),
  } as unknown as ReadClient;
  await assert.rejects(verifyDeployment(wrongManager, deployment), (e: unknown) => e instanceof LiqSentryError && e.code === 'INVALID_INPUT');
});
