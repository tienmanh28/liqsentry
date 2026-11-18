/**
 * P5 Phase 2 Gate 2: display maths of the TradeGuard preview (estimates only) and the verdict taken
 * from a V4Quoter revert: UnexpectedRevertBytes -> WrappedError -> hook / oracle error.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, encodeErrorResult, getAddress, parseAbi, type Hex } from 'viem';
import { LiqSentryError, decodeRevert } from '../../../packages/sdk/src/index.ts';
import { deviationBpsEstimate, spotPrice18 } from '../src/app/guardPreview.ts';
import { decodeHookRevert, findHookRevert, guardVerdictOf, tradeGuardErrorsAbi } from '../src/lib/tradeguardErrors.ts';

const Q96 = 1n << 96n;

test('guard preview: spot price18 matches the canonical formula for both orientations (18/6 decimals)', () => {
  // WETH = currency0, 3000 mUSDC per WETH: raw c1/c0 = 3000e6 / 1e18 = 3e-9.
  const s0 = 4339505179874779489431521n; // floor(sqrt(3e-9) * 2^96)
  const p0 = spotPrice18(s0, true, 18, 6);
  assert.ok(p0 > 2999n * 10n ** 18n && p0 < 3001n * 10n ** 18n, p0.toString());
  // WETH = currency1: raw c1/c0 = 1e18 / 3000e6.
  const s1 = (Q96 * Q96) / s0;
  const p1 = spotPrice18(s1, false, 18, 6);
  assert.ok(p1 > 2999n * 10n ** 18n && p1 < 3001n * 10n ** 18n, p1.toString());
  assert.equal(spotPrice18(Q96, true, 18, 18), 10n ** 18n);
});

test('guard preview: deviation estimate is ceil(|P-O| * 1e4 / O)', () => {
  const o = 3000n * 10n ** 18n;
  assert.equal(deviationBpsEstimate(o, o), 0n);
  assert.equal(deviationBpsEstimate((o * 102n) / 100n, o), 200n);
  assert.equal(deviationBpsEstimate((o * 98n) / 100n, o), 200n);
  assert.equal(deviationBpsEstimate(o + 1n, o), 1n); // rounds up
});

const quoterAbi = parseAbi(['error UnexpectedRevertBytes(bytes revertData)']);
const wrappedAbi = parseAbi(['error WrappedError(address target, bytes4 selector, bytes reason, bytes details)']);
const HOOK = getAddress('0x00d02d0c8d632ea4920c0ef8e74cea125d7a0080');

/** The exact nesting V4Quoter returns for a hook revert, decoded by the SDK as quote() does. */
function quoterError(inner: Hex): LiqSentryError {
  const wrapped = encodeErrorResult({ abi: wrappedAbi, errorName: 'WrappedError', args: [HOOK, '0x575e24b4', inner, '0x90bfb865'] });
  const outer = encodeErrorResult({ abi: quoterAbi, errorName: 'UnexpectedRevertBytes', args: [wrapped] });
  const revert = { data: outer, name: 'UnexpectedRevertBytes', args: [wrapped], inner: decodeRevert(wrapped) };
  return new LiqSentryError('SIMULATION_REVERTED', 'quote failed: UnexpectedRevertBytes', { revert });
}
const err = (errorName: string, args: readonly unknown[] = []) =>
  encodeErrorResult({ abi: tradeGuardErrorsAbi, errorName, args } as Parameters<typeof encodeErrorResult>[0]);

test('guard preview: verdict comes from the innermost TradeGuard error of the quoter revert', () => {
  const cases: [string, readonly unknown[], string][] = [
    ['WorseningSwapBlocked', [3100n * 10n ** 18n, 3000n * 10n ** 18n], 'BLOCKED'],
    ['PriceDomainUnsupported', [1n], 'BLOCKED'],
    ['PriceOutOfDomain', [0n, 1n], 'BLOCKED'],
    ['StaleOraclePrice', [1n, 5000n, 3600n], 'ORACLE_FAIL_CLOSED'],
    ['NoOracleTimestamp', [], 'ORACLE_FAIL_CLOSED'],
    ['BadOraclePrice', [-1n], 'ORACLE_FAIL_CLOSED'],
    ['FutureOracleTimestamp', [9n, 1n], 'ORACLE_FAIL_CLOSED'],
    ['OracleDecimalsMismatch', [8, 18], 'ORACLE_FAIL_CLOSED'],
    ['OraclePriceOverflow', [1n << 200n, 18], 'ORACLE_FAIL_CLOSED'],
    ['OracleAnswerOutOfDomain', [0n, 18], 'ORACLE_FAIL_CLOSED'],
    ['UnsupportedPool', [], 'OTHER_REVERT'],
  ];
  for (const [name, args, verdict] of cases) {
    const data = err(name, args);
    const r = findHookRevert(quoterError(data));
    assert.ok(r !== undefined, name);
    assert.equal(r.name, name);
    assert.equal(r.data, data);
    assert.equal(r.selector, data.slice(0, 10));
    assert.equal(guardVerdictOf(r), verdict, name);
  }
});

test('guard preview: an unknown selector keeps its raw data and is not mistaken for a guard decision', () => {
  const unknown = `0xdeadbeef${encodeAbiParameters([{ type: 'uint256' }], [7n]).slice(2)}` as Hex;
  const r = findHookRevert(quoterError(unknown));
  assert.deepEqual([r?.name, r?.selector, r?.data], [undefined, '0xdeadbeef', unknown]);
  assert.equal(guardVerdictOf(r as NonNullable<typeof r>), 'OTHER_REVERT');
  assert.equal(decodeHookRevert('0x').name, undefined);
  assert.equal(findHookRevert(new Error('fetch failed')), undefined, 'no revert data: not a verdict');
});
