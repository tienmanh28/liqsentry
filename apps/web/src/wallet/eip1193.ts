import { getAddress, type Address } from 'viem';

/** Minimal EIP-1193 surface the app uses (injected by the user's wallet; never constructed here). */
export type Eip1193Provider = {
  request(args: { method: string; params?: readonly unknown[] }): Promise<unknown>;
  on?(event: string, handler: (...args: unknown[]) => void): void;
  removeListener?(event: string, handler: (...args: unknown[]) => void): void;
};

export function injectedProvider(): Eip1193Provider | undefined {
  const w = globalThis as { ethereum?: Eip1193Provider };
  return w.ethereum;
}

export type WalletState = {
  readonly status: 'NO_WALLET' | 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED';
  readonly account: Address | undefined;
  /** Chain id reported by the WALLET (compared separately with the RPC chain id). */
  readonly chainId: number | undefined;
  readonly error: WalletErrorCode | undefined;
};

/** Display codes for wallet-session problems (translated in the UI). */
export type WalletErrorCode = 'CONNECT_REJECTED' | 'CONNECT_FAILED' | 'CONNECT_PENDING' | 'CONNECT_TIMEOUT' | 'SWITCH_REJECTED' | 'SWITCH_FAILED';

/**
 * The four wallet states the UI must show (Master Spec §3.M, FE-AC-18). "No wallet" has two
 * variants: no injected provider at all, or a provider that is not connected yet.
 */
export type WalletView = 'NO_WALLET' | 'NOT_CONNECTED' | 'CONNECTING' | 'CONNECTED' | 'WRONG_CHAIN';

export function walletView(w: WalletState, expectedChainId: number): WalletView {
  if (w.status === 'NO_WALLET') return 'NO_WALLET';
  if (w.status === 'DISCONNECTED') return 'NOT_CONNECTED';
  if (w.status === 'CONNECTING') return 'CONNECTING';
  return w.chainId === expectedChainId ? 'CONNECTED' : 'WRONG_CHAIN';
}

/** How long a connection request may stay unanswered before the UI gives control back. */
export const CONNECT_TIMEOUT_MS = 30_000;

export const initialWallet = (provider: Eip1193Provider | undefined): WalletState => ({
  status: provider === undefined ? 'NO_WALLET' : 'DISCONNECTED',
  account: undefined,
  chainId: undefined,
  error: undefined,
});

export function parseChainId(v: unknown): number | undefined {
  if (typeof v === 'string' && /^0x[0-9a-fA-F]+$/.test(v)) return Number.parseInt(v, 16);
  if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  return undefined;
}

export function firstAccount(v: unknown): Address | undefined {
  if (!Array.isArray(v) || v.length === 0 || typeof v[0] !== 'string') return undefined;
  try {
    return getAddress(v[0]);
  } catch {
    return undefined;
  }
}

export type WalletErrorKind = 'USER_REJECTED' | 'PENDING' | 'UNSUPPORTED' | 'RPC';

/** EIP-1193 / EIP-1474 codes: 4001 user rejected, -32002 request already pending, 4200 unsupported method, 4902 unknown chain. */
export function classifyWalletError(e: unknown): WalletErrorKind {
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur !== undefined && cur !== null; i++) {
    const code = (cur as { code?: unknown }).code;
    if (code === 4001 || code === 'ACTION_REJECTED') return 'USER_REJECTED';
    if (code === -32002) return 'PENDING';
    if (code === 4200 || code === 4902) return 'UNSUPPORTED';
    const name = (cur as { name?: unknown }).name;
    if (name === 'UserRejectedRequestError') return 'USER_REJECTED';
    cur = (cur as { cause?: unknown }).cause;
  }
  return 'RPC';
}

/**
 * Code and message of the wallet's ORIGINAL error. viem wraps provider errors (an unknown code
 * becomes UnknownRpcError with code -1) and keeps the original in `cause`, so the innermost error
 * that has a numeric code wins.
 */
export function walletErrorInfo(e: unknown): { code: number | undefined; message: string | undefined } {
  let found: { code: number; message: string | undefined } | undefined;
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur !== undefined && cur !== null; i++) {
    const code = (cur as { code?: unknown }).code;
    if (typeof code === 'number' && Number.isSafeInteger(code)) {
      const m = (cur as { message?: unknown }).message;
      found = { code, message: typeof m === 'string' ? m : undefined };
    }
    cur = (cur as { cause?: unknown }).cause;
  }
  return found ?? { code: undefined, message: undefined };
}

export function walletErrorCode(e: unknown): number | undefined {
  return walletErrorInfo(e).code;
}

export async function connect(p: Eip1193Provider): Promise<{ account: Address; chainId: number }> {
  const account = firstAccount(await p.request({ method: 'eth_requestAccounts' }));
  if (account === undefined) throw new Error('wallet returned no account');
  const chainId = parseChainId(await p.request({ method: 'eth_chainId' }));
  if (chainId === undefined) throw new Error('wallet returned an invalid chain id');
  return { account, chainId };
}

export class WalletTimeoutError extends Error {
  constructor(ms: number) {
    super(`wallet did not answer within ${ms} ms`);
    this.name = 'WalletTimeoutError';
  }
}

/**
 * Settles with the promise, or rejects with WalletTimeoutError after `ms`. A wallet extension that
 * is locked, has no account, or lost its popup may never answer eth_requestAccounts; without this
 * the UI stayed on "Connecting…" forever (P5 UX gate finding).
 */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new WalletTimeoutError(ms)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Maps a failed connection attempt to a display code. */
export function connectErrorCode(e: unknown): WalletErrorCode {
  if (e instanceof WalletTimeoutError) return 'CONNECT_TIMEOUT';
  const kind = classifyWalletError(e);
  return kind === 'USER_REJECTED' ? 'CONNECT_REJECTED' : kind === 'PENDING' ? 'CONNECT_PENDING' : 'CONNECT_FAILED';
}

/** Asks the wallet to switch; only ever called from an explicit user click. */
export async function requestSwitchChain(p: Eip1193Provider, chainId: number): Promise<void> {
  await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${chainId.toString(16)}` }] });
}
