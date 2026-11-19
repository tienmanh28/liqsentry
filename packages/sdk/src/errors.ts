import { decodeErrorResult, type Hex } from 'viem';
import { knownErrorsAbi } from './abis.ts';

/**
 * Application error groups. A code is assigned only when the input, an RPC answer or the decoded
 * revert data proves it; everything else stays SIMULATION_REVERTED / UNKNOWN with raw data kept.
 */
export type LiqSentryErrorCode =
  | 'WRONG_CHAIN'
  | 'INVALID_INPUT'
  | 'INVALID_POOL'
  | 'INVALID_TICK_RANGE'
  | 'INSUFFICIENT_BALANCE'
  | 'INSUFFICIENT_ALLOWANCE'
  | 'UNAUTHORIZED_POSITION'
  | 'POSITION_NOT_FOUND'
  | 'EXPIRED_DEADLINE'
  | 'SLIPPAGE_CONSTRAINT'
  | 'UNSAFE_RECIPIENT'
  | 'SIMULATION_REVERTED'
  | 'MISSING_REQUIRED_DATA'
  | 'UNSUPPORTED_OPERATION';

export class LiqSentryError extends Error {
  readonly code: LiqSentryErrorCode;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(
    code: LiqSentryErrorCode,
    message: string,
    details: Record<string, unknown> = {},
    cause?: unknown,
  ) {
    super(`[${code}] ${message}`, cause === undefined ? undefined : { cause });
    this.name = 'LiqSentryError';
    this.code = code;
    this.details = details;
  }
}

export function fail(
  code: LiqSentryErrorCode,
  message: string,
  details: Record<string, unknown> = {},
): never {
  throw new LiqSentryError(code, message, details);
}

export type DecodedRevert = {
  /** Raw revert data exactly as returned by the node. */
  readonly data: Hex;
  /** Error name, or undefined when the selector is not in knownErrorsAbi. */
  readonly name: string | undefined;
  readonly args: readonly unknown[];
  /** Inner revert for CustomRevert.WrappedError (external call failures). */
  readonly inner: DecodedRevert | undefined;
};

export function decodeRevert(data: Hex): DecodedRevert {
  if (data === '0x' || data.length < 10) return { data, name: undefined, args: [], inner: undefined };
  try {
    const r = decodeErrorResult({ abi: knownErrorsAbi, data });
    const args = r.args ?? [];
    const inner =
      r.errorName === 'WrappedError' && typeof args[2] === 'string'
        ? decodeRevert(args[2] as Hex)
        : undefined;
    return { data, name: r.errorName, args, inner };
  } catch {
    return { data, name: undefined, args: [], inner: undefined };
  }
}

const CLASSIFICATION: Readonly<Record<string, LiqSentryErrorCode>> = {
  NotApproved: 'UNAUTHORIZED_POSITION',
  DeadlinePassed: 'EXPIRED_DEADLINE',
  TransactionDeadlinePassed: 'EXPIRED_DEADLINE',
  AllowanceExpired: 'INSUFFICIENT_ALLOWANCE',
  InsufficientAllowance: 'INSUFFICIENT_ALLOWANCE',
  MinimumAmountInsufficient: 'SLIPPAGE_CONSTRAINT',
  MaximumAmountExceeded: 'SLIPPAGE_CONSTRAINT',
  V4TooLittleReceived: 'SLIPPAGE_CONSTRAINT',
  V4TooMuchRequested: 'SLIPPAGE_CONSTRAINT',
  PoolNotInitialized: 'INVALID_POOL',
  TicksMisordered: 'INVALID_TICK_RANGE',
  TickLowerOutOfBounds: 'INVALID_TICK_RANGE',
  TickUpperOutOfBounds: 'INVALID_TICK_RANGE',
  TickMisaligned: 'INVALID_TICK_RANGE',
};

/** Most specific code proven by the revert data (wrapped reverts classified by their inner error). */
export function classifyRevert(r: DecodedRevert): LiqSentryErrorCode {
  if (r.inner !== undefined) {
    const inner = classifyRevert(r.inner);
    if (inner !== 'SIMULATION_REVERTED') return inner;
  }
  if (r.name === 'Error' && r.args[0] === 'NOT_MINTED') return 'POSITION_NOT_FOUND';
  return (r.name !== undefined ? CLASSIFICATION[r.name] : undefined) ?? 'SIMULATION_REVERTED';
}

/** Finds revert data anywhere in a viem error's cause chain. */
export function extractRevertData(err: unknown): Hex | undefined {
  let cur: unknown = err;
  for (let depth = 0; cur !== undefined && cur !== null && depth < 12; depth++) {
    if (typeof cur === 'object') {
      const data = (cur as { data?: unknown }).data;
      if (typeof data === 'string' && data.startsWith('0x')) return data as Hex;
      if (typeof data === 'object' && data !== null) {
        const nested = (data as { data?: unknown }).data;
        if (typeof nested === 'string' && nested.startsWith('0x')) return nested as Hex;
      }
      cur = (cur as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return undefined;
}
