import type { Hex } from 'viem';

/**
 * Transaction lifecycle for ONE user operation. A hash is never success; a passing simulation is
 * never success; only a mined receipt with status success is CONFIRMED.
 */
export type TxState =
  | 'IDLE'
  | 'VALIDATING'
  | 'NEEDS_APPROVAL'
  | 'SIMULATING'
  | 'AWAITING_WALLET'
  | 'SUBMITTED'
  | 'CONFIRMING'
  | 'CONFIRMED'
  | 'FAILED'
  | 'REJECTED'
  | 'UNKNOWN';

export type FailureKind = 'VALIDATION' | 'SIMULATION_REVERTED' | 'RPC' | 'MINED_REVERTED';

export type TxSnapshot = {
  readonly state: TxState;
  readonly label: string;
  readonly hash: Hex | undefined;
  /** revertData: raw revert bytes of a failed simulation, kept only so the UI can explain it. */
  readonly failure: { readonly kind: FailureKind; readonly code: string; readonly message: string; readonly revertData?: Hex; readonly walletCode?: number } | undefined;
  readonly blockNumber: bigint | undefined;
  readonly gasUsed: bigint | undefined;
};

export type TxEvent =
  | { readonly type: 'START'; readonly label: string }
  | { readonly type: 'NEEDS_APPROVAL' }
  | { readonly type: 'SIMULATE' }
  | { readonly type: 'PROMPT_WALLET' }
  | { readonly type: 'SENT'; readonly hash: Hex }
  | { readonly type: 'CONFIRMING' }
  | { readonly type: 'MINED'; readonly success: boolean; readonly blockNumber: bigint; readonly gasUsed: bigint }
  | { readonly type: 'FAIL'; readonly kind: FailureKind; readonly code: string; readonly message: string; readonly revertData?: Hex; readonly walletCode?: number }
  | { readonly type: 'REJECTED' }
  | { readonly type: 'TIMEOUT' }
  | { readonly type: 'RESET' };

export const idle: TxSnapshot = {
  state: 'IDLE',
  label: '',
  hash: undefined,
  failure: undefined,
  blockNumber: undefined,
  gasUsed: undefined,
};

/** States in which a new submission must be blocked (a transaction may be in flight). */
export const BUSY: ReadonlySet<TxState> = new Set([
  'VALIDATING',
  'NEEDS_APPROVAL',
  'SIMULATING',
  'AWAITING_WALLET',
  'SUBMITTED',
  'CONFIRMING',
  'UNKNOWN',
]);

export function canStart(s: TxSnapshot): boolean {
  return !BUSY.has(s.state);
}

const ALLOWED: Readonly<Record<TxState, readonly TxEvent['type'][]>> = {
  IDLE: ['START'],
  VALIDATING: ['NEEDS_APPROVAL', 'SIMULATE', 'FAIL'],
  NEEDS_APPROVAL: ['SIMULATE', 'FAIL', 'REJECTED'],
  SIMULATING: ['PROMPT_WALLET', 'FAIL'],
  AWAITING_WALLET: ['SENT', 'REJECTED', 'FAIL'],
  SUBMITTED: ['CONFIRMING', 'MINED', 'TIMEOUT'],
  CONFIRMING: ['MINED', 'TIMEOUT'],
  CONFIRMED: ['RESET', 'START'],
  FAILED: ['RESET', 'START'],
  REJECTED: ['RESET', 'START'],
  // A sent transaction with no receipt yet: never auto-resend; only a receipt (re-check) or an
  // explicit reset by the user after checking the wallet/explorer.
  UNKNOWN: ['MINED', 'RESET'],
};

export class TxTransitionError extends Error {}

export function txReducer(s: TxSnapshot, e: TxEvent): TxSnapshot {
  if (!ALLOWED[s.state].includes(e.type)) {
    throw new TxTransitionError(`invalid transition ${s.state} --${e.type}-->`);
  }
  switch (e.type) {
    case 'START':
      return { ...idle, state: 'VALIDATING', label: e.label };
    case 'NEEDS_APPROVAL':
      return { ...s, state: 'NEEDS_APPROVAL' };
    case 'SIMULATE':
      return { ...s, state: 'SIMULATING' };
    case 'PROMPT_WALLET':
      return { ...s, state: 'AWAITING_WALLET' };
    case 'SENT':
      return { ...s, state: 'SUBMITTED', hash: e.hash };
    case 'CONFIRMING':
      return { ...s, state: 'CONFIRMING' };
    case 'MINED':
      return e.success
        ? { ...s, state: 'CONFIRMED', blockNumber: e.blockNumber, gasUsed: e.gasUsed }
        : {
            ...s,
            state: 'FAILED',
            blockNumber: e.blockNumber,
            gasUsed: e.gasUsed,
            failure: { kind: 'MINED_REVERTED', code: 'MINED_REVERTED', message: 'transaction was mined but reverted (status 0)' },
          };
    case 'FAIL':
      return { ...s, state: 'FAILED', failure: { kind: e.kind, code: e.code, message: e.message, ...(e.revertData === undefined ? {} : { revertData: e.revertData }), ...(e.walletCode === undefined ? {} : { walletCode: e.walletCode }) } };
    case 'REJECTED':
      return { ...s, state: 'REJECTED', failure: undefined };
    case 'TIMEOUT':
      return { ...s, state: 'UNKNOWN' };
    case 'RESET':
      return idle;
  }
}
