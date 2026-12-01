/**
 * FB-2 item 5 (Review A-05 / A2 D3): the B-L2 Permit2 binding of verifyDeployment on a REAL chain.
 * Until now the wrong-Permit2 branch was only exercised with a fake client. Here a fresh Anvil node
 * runs the official stack (P3-02 script); the PositionManager's real Permit2Forwarder.permit2()
 * getter is what the SDK reads. A second, byte-identical Permit2 (runtime code copied with the
 * local-only anvil_setCode RPC: no key, no transaction) has code but is NOT the one the
 * PositionManager was built with, so a deployment config naming it must be refused.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAddress, type Address } from 'viem';
import { LiqSentryError, defineDeployment, verifyDeployment } from '../src/index.ts';
import { deployStack, startNode } from './anvil-harness.ts';

const ROGUE: Address = getAddress('0x00000000000000000000000000000000000bad02');
const EMPTY: Address = getAddress('0x00000000000000000000000000000000000bad03');

test('A-05 verifyDeployment on Anvil: a config naming another Permit2 is refused by the real PositionManager.permit2()', { timeout: 300_000 }, async () => {
  const node = await startNode(8945);
  try {
    const { client } = node;
    const d = deployStack(node).deployment;

    // Control: the deployed stack as built passes (real getter == configured Permit2).
    await verifyDeployment(client, d);

    // A real Permit2 clone: same runtime bytecode, other address.
    const code = await client.getCode({ address: d.permit2 });
    assert.ok(code !== undefined && code.length > 2, 'official Permit2 has code');
    await client.request({ method: 'anvil_setCode' as never, params: [ROGUE, code] as never });
    assert.equal(await client.getCode({ address: ROGUE }), code, 'clone has the same code');

    const rogue = defineDeployment({ ...d, permit2: ROGUE });
    await assert.rejects(verifyDeployment(client, rogue), (e: unknown) => {
      assert.ok(e instanceof LiqSentryError, String(e));
      assert.equal(e.code, 'INVALID_INPUT');
      assert.match(e.message, /different Permit2/);
      return true;
    });

    // A Permit2 address without code is refused earlier, by the code check.
    await assert.rejects(
      verifyDeployment(client, defineDeployment({ ...d, permit2: EMPTY })),
      (e: unknown) => e instanceof LiqSentryError && e.code === 'MISSING_REQUIRED_DATA',
    );
  } finally {
    node.anvil.kill();
  }
});
