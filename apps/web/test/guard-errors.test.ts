/**
 * P5 Phase 2 Gate 3: the app's TradeGuard error ABI is exactly the errors of the compiled hook and
 * mock oracle (names, argument types, selectors), every name has a VI and an EN message, and a hook
 * revert is found inside a UniversalRouter ExecutionFailed as well as inside a quoter revert.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeErrorResult, getAddress, parseAbi, toFunctionSelector, type Abi, type Hex } from 'viem';
type AbiError = Extract<Abi[number], { type: 'error' }>;
import { formatAbiItem } from 'viem/utils';
import { STRINGS, translate } from '../src/i18n/strings.ts';
import { hookRevertOfData, tradeGuardErrorsAbi } from '../src/lib/tradeguardErrors.ts';

const OUT = join(import.meta.dirname, '..', '..', '..', 'out');
const artifactErrors = (file: string, name: string): AbiError[] =>
  (JSON.parse(readFileSync(join(OUT, file, `${name}.json`), 'utf8')) as { abi: { type: string }[] }).abi.filter((x): x is AbiError => x.type === 'error');
const sig = (e: AbiError) => formatAbiItem(e);

test('guard errors: the app ABI equals the errors of the compiled LiqSentryHook + MockPriceOracleAdapter', () => {
  const compiled = new Map<string, AbiError>();
  for (const e of [...artifactErrors('LiqSentryHook.sol', 'LiqSentryHook'), ...artifactErrors('MockPriceOracleAdapter.sol', 'MockPriceOracleAdapter')]) compiled.set(sig(e), e);
  const app = new Set(tradeGuardErrorsAbi.map((e) => sig(e as AbiError)));
  // Every app error exists in the bytecode's ABI with the same signature (hence selector) ...
  for (const s of app) assert.ok(compiled.has(s), `not in compiled ABI: ${s}`);
  // ... and every compiled hook/oracle error that is not a v4-core/periphery error is mapped.
  const v4Owned = new Set(['NotPoolManager()', 'HookNotImplemented()']);
  for (const s of compiled.keys()) assert.ok(app.has(s) || v4Owned.has(s.replace(/^error /, '')), `compiled error not mapped by the app: ${s}`);
  assert.equal(toFunctionSelector('WorseningSwapBlocked(uint256,uint256)'), encodeErrorResult({ abi: tradeGuardErrorsAbi, errorName: 'WorseningSwapBlocked', args: [1n, 2n] }).slice(0, 10));
});

test('guard errors: every error name has a non-empty VI and EN message; the unknown message carries the selector', () => {
  for (const e of tradeGuardErrorsAbi) {
    const key = `guard.err.${e.name}`;
    assert.ok(Object.prototype.hasOwnProperty.call(STRINGS, key), `missing ${key}`);
    const vi = translate('vi', key as keyof typeof STRINGS);
    const en = translate('en', key as keyof typeof STRINGS);
    assert.ok(vi.length > 10 && en.length > 10 && vi !== en, key);
  }
  for (const l of ['vi', 'en'] as const) assert.match(translate(l, 'guard.err.unknown', { selector: '0xdeadbeef' }), /0xdeadbeef/);
  // Fail-closed oracle errors say "blocked" in both languages: nothing is softened.
  for (const n of ['StaleOraclePrice', 'BadOraclePrice', 'NoOracleTimestamp', 'OraclePriceOverflow', 'WorseningSwapBlocked'] as const) {
    assert.match(translate('vi', `guard.err.${n}`), /Bị chặn/);
    assert.match(translate('en', `guard.err.${n}`), /Blocked/);
  }
});

test('guard errors: a hook revert inside UniversalRouter ExecutionFailed -> WrappedError is found; unknown bytes stay raw', () => {
  const routerAbi = parseAbi(['error ExecutionFailed(uint256 commandIndex, bytes message)', 'error WrappedError(address target, bytes4 selector, bytes reason, bytes details)']);
  const hook = getAddress('0x00d02d0c8d632ea4920c0ef8e74cea125d7a0080');
  const wrap = (inner: Hex) => {
    const w = encodeErrorResult({ abi: routerAbi, errorName: 'WrappedError', args: [hook, '0x575e24b4', inner, '0x90bfb865'] });
    return encodeErrorResult({ abi: routerAbi, errorName: 'ExecutionFailed', args: [0n, w] });
  };
  const stale = encodeErrorResult({ abi: tradeGuardErrorsAbi, errorName: 'StaleOraclePrice', args: [1n, 9000n, 3600n] });
  const r = hookRevertOfData(wrap(stale));
  assert.deepEqual([r.name, r.data, r.args], ['StaleOraclePrice', stale, [1n, 9000n, 3600n]]);
  const odd = '0xdeadbeef00000000000000000000000000000000000000000000000000000000000000ff' as Hex;
  const u = hookRevertOfData(wrap(odd));
  assert.deepEqual([u.name, u.selector, u.data], [undefined, '0xdeadbeef', odd]);
});
