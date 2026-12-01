// FB-2 item 3 (Review A2-03): every quote (and so every prepareExact*Swap) verifies the quoter by
// default: code at the address and quoter.poolManager() == deployment.poolManager. A fake quoter
// could otherwise return any number and set minAmountOut / maxAmountIn. The only way to skip it is
// the explicitly named, test-only option `unsafeSkipQuoterVerification: true`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeFunctionData, encodeFunctionResult, getAddress, type Hex } from 'viem';
import {
  LiqSentryError,
  createPoolKey,
  prepareExactInputSwap,
  prepareExactOutputSwap,
  quoteExactInputSingle,
  quoteExactOutputSingle,
  v4QuoterAbi,
  type LiqSentryErrorCode,
  type ReadClient,
} from '../src/index.ts';
import { A, B, C, deployment } from './helpers.ts';

const key = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const quoter = getAddress('0x00000000000000000000000000000000000000b1');
const OTHER_PM = getAddress('0x00000000000000000000000000000000000000ff');

type Quoter = { code: Hex; poolManager: string };
const GOOD: Quoter = { code: '0x60', poolManager: deployment.poolManager };

/** Stub node; records whether the quoter was asked for a quote at all. */
function stub(q: Quoter) {
  const seen = { quoteCalls: 0, verifyReads: 0 };
  const client = {
    getChainId: async () => deployment.chainId,
    getBlock: async () => ({ number: 10n, timestamp: 1000n }),
    getCode: async ({ address }: { address: string }) => {
      if (getAddress(address) === quoter) seen.verifyReads++;
      return getAddress(address) === quoter ? q.code : ('0x60' as Hex);
    },
    readContract: async ({ address, functionName }: { address: string; functionName: string }) => {
      assert.equal(getAddress(address), quoter);
      assert.equal(functionName, 'poolManager');
      seen.verifyReads++;
      return q.poolManager;
    },
    call: async ({ to, data }: { to: string; data: Hex }) => {
      if (getAddress(to) !== quoter) return { data: '0x' as Hex };
      seen.quoteCalls++;
      const fn = decodeFunctionData({ abi: v4QuoterAbi, data }).functionName as 'quoteExactInputSingle' | 'quoteExactOutputSingle';
      return { data: encodeFunctionResult({ abi: v4QuoterAbi, functionName: fn, result: [10n ** 30n, 1n] }) };
    },
    estimateGas: async () => 1n,
  };
  return { client: client as unknown as ReadClient, seen };
}

async function rejectsCode(p: Promise<unknown>, code: LiqSentryErrorCode): Promise<void> {
  await assert.rejects(p, (e: unknown) => e instanceof LiqSentryError && e.code === code);
}

const quoteIn = (client: ReadClient, extra: object = {}) =>
  quoteExactInputSingle(client, deployment, { quoter, poolKey: key, tokenIn: A, amountIn: 1000n, slippageBps: 50n, ...extra });
const quoteOut = (client: ReadClient, extra: object = {}) =>
  quoteExactOutputSingle(client, deployment, { quoter, poolKey: key, tokenIn: A, amountOut: 1000n, slippageBps: 50n, ...extra });
const prepIn = (client: ReadClient) =>
  prepareExactInputSwap({ client, deployment, quoter, poolKey: key, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountIn: 1000n });
const prepOut = (client: ReadClient) =>
  prepareExactOutputSwap({ client, deployment, quoter, poolKey: key, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountOut: 1000n });

const FLOWS = [
  ['quoteExactInputSingle', quoteIn],
  ['quoteExactOutputSingle', quoteOut],
  ['prepareExactInputSwap', prepIn],
  ['prepareExactOutputSwap', prepOut],
] as const;

for (const [name, run] of FLOWS) {
  test(`A2-03 ${name}: a genuine quoter (code + same PoolManager) is verified, then quoted`, async () => {
    const s = stub(GOOD);
    await run(s.client);
    assert.ok(s.seen.verifyReads >= 2, 'quoter code and poolManager() were read');
    assert.equal(s.seen.quoteCalls >= 1, true);
  });

  test(`A2-03 ${name}: no code at the quoter -> MISSING_REQUIRED_DATA, the quoter is never asked`, async () => {
    const s = stub({ ...GOOD, code: '0x' });
    await rejectsCode(run(s.client), 'MISSING_REQUIRED_DATA');
    assert.equal(s.seen.quoteCalls, 0);
  });

  test(`A2-03 ${name}: quoter bound to another PoolManager -> INVALID_INPUT, the quoter is never asked`, async () => {
    const s = stub({ ...GOOD, poolManager: OTHER_PM });
    await rejectsCode(run(s.client), 'INVALID_INPUT');
    assert.equal(s.seen.quoteCalls, 0);
  });
}

test('A2-03: only `unsafeSkipQuoterVerification: true` skips the check (test-only escape hatch)', async () => {
  const fake = stub({ ...GOOD, poolManager: OTHER_PM });
  const q = await quoteIn(fake.client, { unsafeSkipQuoterVerification: true });
  assert.equal(q.quoter, quoter);
  assert.equal(fake.seen.verifyReads, 0);
  const out = await quoteOut(fake.client, { unsafeSkipQuoterVerification: true });
  assert.equal(out.quoter, quoter);
  // Truthy-but-not-true values do not skip it.
  for (const v of [1, 'true', {}, false]) {
    await rejectsCode(quoteIn(stub({ ...GOOD, poolManager: OTHER_PM }).client, { unsafeSkipQuoterVerification: v }), 'INVALID_INPUT');
  }
  // An inherited (prototype) flag does not skip it either.
  const inherited = Object.assign(Object.create({ unsafeSkipQuoterVerification: true }), {
    quoter, poolKey: key, tokenIn: A, amountIn: 1000n, slippageBps: 50n,
  });
  await rejectsCode(quoteExactInputSingle(stub({ ...GOOD, poolManager: OTHER_PM }).client, deployment, inherited), 'INVALID_INPUT');
});

// FB-3 R-16 (Review R, mutant M2 / PoC R-SDK3): the "inherited flag" test above stays green even if
// quote() drops `Object.hasOwn`, because quoteExact*Single spreads `{...p}` and so loses a private
// prototype. A polluted Object.prototype is NOT lost by a spread: every object literal inherits it.
// Only the own-property check keeps the default verification on; this test pins it for all 4 flows.
for (const [name, run] of FLOWS) {
  test(`R-16 ${name}: Object.prototype.unsafeSkipQuoterVerification = true does not skip the quoter check`, async () => {
    const proto = Object.prototype as Record<string, unknown>;
    assert.equal(Object.hasOwn(proto, 'unsafeSkipQuoterVerification'), false, 'test starts unpolluted');
    proto['unsafeSkipQuoterVerification'] = true;
    try {
      assert.equal(({} as Record<string, unknown>)['unsafeSkipQuoterVerification'], true, 'pollution is active');
      const wrongPm = stub({ ...GOOD, poolManager: OTHER_PM });
      await rejectsCode(run(wrongPm.client), 'INVALID_INPUT');
      assert.equal(wrongPm.seen.quoteCalls, 0, 'a quoter bound to another PoolManager is never asked');
      const noCode = stub({ ...GOOD, code: '0x' });
      await rejectsCode(run(noCode.client), 'MISSING_REQUIRED_DATA');
      assert.equal(noCode.seen.quoteCalls, 0, 'an address without code is never asked');
    } finally {
      delete proto['unsafeSkipQuoterVerification'];
    }
    assert.equal(Object.hasOwn(proto, 'unsafeSkipQuoterVerification'), false, 'pollution removed');
  });
}
