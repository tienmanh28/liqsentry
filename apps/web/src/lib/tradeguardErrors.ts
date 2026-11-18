import { decodeErrorResult, parseAbi, slice, type Hex } from 'viem';
import { LiqSentryError, decodeRevert, extractRevertData, type DecodedRevert } from '../../../../packages/sdk/src/index.ts';

/**
 * Custom errors of LiqSentryHook, its libraries and MockPriceOracleAdapter, with the EXACT names and
 * argument types of src/tradeguard/** (P5 Phase 2; hook knowledge stays in apps/web, not the SDK).
 */
export const tradeGuardErrorsAbi = parseAbi([
  // LiqSentryHook.sol
  'error NotPoolManager()',
  'error HookNotImplemented()',
  'error UnsupportedPool()',
  'error WorseningSwapBlocked(uint256 poolPrice18, uint256 oraclePrice18)',
  'error InvalidHookConfig()',
  'error OracleOrientationMismatch(address base, address quote)',
  // libraries/PriceMath.sol, libraries/DeviationMath.sol
  'error PriceDomainUnsupported(uint160 sqrtPriceX96)',
  'error OracleAnswerOutOfDomain(uint256 answer, uint8 decimals)',
  'error DecimalsUnsupported(uint8 decimals)',
  'error PriceOutOfDomain(uint256 p18, uint256 o18)',
  // oracle/MockPriceOracleAdapter.sol
  'error InvalidOracleConfig()',
  'error InvalidMaxAge()',
  'error NotUpdater(address caller)',
  'error BadOraclePrice(int256 answer)',
  'error NoOracleTimestamp()',
  'error FutureOracleTimestamp(uint256 updatedAt, uint256 nowTs)',
  'error StaleOraclePrice(uint256 updatedAt, uint256 nowTs, uint256 maxAge)',
  'error OracleDecimalsMismatch(uint8 reported, uint8 expected)',
  'error OraclePriceOverflow(int256 answer, uint8 decimals)',
]);

export type TradeGuardErrorName = (typeof tradeGuardErrorsAbi)[number]['name'];

/** A revert as the UI shows it: exact error name when known, selector and raw data always. */
export type HookRevert = { readonly data: Hex; readonly selector: Hex; readonly name: TradeGuardErrorName | undefined; readonly args: readonly unknown[] };

/** The oracle could not give a valid fresh price: the hook fails closed (no swap). */
export const ORACLE_ERRORS: ReadonlySet<string> = new Set([
  'InvalidMaxAge',
  'BadOraclePrice',
  'NoOracleTimestamp',
  'FutureOracleTimestamp',
  'StaleOraclePrice',
  'OracleDecimalsMismatch',
  'OraclePriceOverflow',
  'OracleAnswerOutOfDomain',
  'DecimalsUnsupported',
]);
/** The price policy refused this swap direction or could not place the price. */
export const BLOCK_ERRORS: ReadonlySet<string> = new Set(['WorseningSwapBlocked', 'PriceDomainUnsupported', 'PriceOutOfDomain']);

export function decodeHookRevert(data: Hex): HookRevert {
  const selector = data.length >= 10 ? slice(data, 0, 4) : data;
  try {
    const r = decodeErrorResult({ abi: tradeGuardErrorsAbi, data });
    return { data, selector, name: r.errorName, args: r.args ?? [] };
  } catch {
    return { data, selector, name: undefined, args: [] };
  }
}

/** Revert data of every level: the decoded `inner` chain, else bytes arguments (e.g. UniversalRouter ExecutionFailed). */
function collect(r: DecodedRevert | undefined, out: Hex[], depth: number): void {
  if (r === undefined || depth > 8) return;
  out.push(r.data);
  if (r.inner !== undefined) return collect(r.inner, out, depth + 1);
  for (const a of r.args) if (typeof a === 'string' && a.startsWith('0x') && a.length > 10 && a !== r.data) collect(decodeRevert(a as Hex), out, depth + 1);
}

/** Innermost TradeGuard revert in raw revert data, else the innermost revert of any kind. */
export function hookRevertOfData(data: Hex): HookRevert {
  const chain: Hex[] = [];
  collect(decodeRevert(data), chain, 0);
  const decoded = chain.map(decodeHookRevert);
  return [...decoded].reverse().find((d) => d.name !== undefined) ?? (decoded[decoded.length - 1] as HookRevert);
}

/**
 * Innermost TradeGuard revert in an error (V4Quoter UnexpectedRevertBytes -> v4 WrappedError ->
 * hook / oracle error, as decoded by the SDK), else the innermost revert data of any kind; undefined
 * when the failure carried no revert data at all (RPC/network error).
 */
export function findHookRevert(e: unknown): HookRevert | undefined {
  const chain: Hex[] = [];
  const r = e instanceof LiqSentryError ? (e.details['revert'] as DecodedRevert | undefined) : undefined;
  collect(r, chain, 0);
  if (chain.length === 0) {
    const raw = extractRevertData(e);
    if (raw === undefined) return undefined;
    return hookRevertOfData(raw);
  }
  const decoded = chain.map(decodeHookRevert);
  return [...decoded].reverse().find((d) => d.name !== undefined) ?? decoded[decoded.length - 1];
}

export function guardVerdictOf(r: HookRevert): 'BLOCKED' | 'ORACLE_FAIL_CLOSED' | 'OTHER_REVERT' {
  if (r.name !== undefined && BLOCK_ERRORS.has(r.name)) return 'BLOCKED';
  if (r.name !== undefined && ORACLE_ERRORS.has(r.name)) return 'ORACLE_FAIL_CLOSED';
  return 'OTHER_REVERT';
}
