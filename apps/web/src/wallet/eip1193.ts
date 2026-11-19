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
  readonly error: string | undefined;
};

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

export type WalletErrorKind = 'USER_REJECTED' | 'UNSUPPORTED' | 'RPC';

/** EIP-1193 / EIP-1474 codes: 4001 user rejected, 4200 unsupported method, 4902 unknown chain. */
export function classifyWalletError(e: unknown): WalletErrorKind {
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur !== undefined && cur !== null; i++) {
    const code = (cur as { code?: unknown }).code;
    if (code === 4001 || code === 'ACTION_REJECTED') return 'USER_REJECTED';
    if (code === 4200 || code === 4902) return 'UNSUPPORTED';
    const name = (cur as { name?: unknown }).name;
    if (name === 'UserRejectedRequestError') return 'USER_REJECTED';
    cur = (cur as { cause?: unknown }).cause;
  }
  return 'RPC';
}

export async function connect(p: Eip1193Provider): Promise<{ account: Address; chainId: number }> {
  const account = firstAccount(await p.request({ method: 'eth_requestAccounts' }));
  if (account === undefined) throw new Error('wallet returned no account');
  const chainId = parseChainId(await p.request({ method: 'eth_chainId' }));
  if (chainId === undefined) throw new Error('wallet returned an invalid chain id');
  return { account, chainId };
}

/** Asks the wallet to switch; only ever called from an explicit user click. */
export async function requestSwitchChain(p: Eip1193Provider, chainId: number): Promise<void> {
  await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${chainId.toString(16)}` }] });
}
