import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONNECT_TIMEOUT_MS,
  classifyWalletError,
  connect,
  connectErrorCode,
  firstAccount,
  initialWallet,
  parseChainId,
  requestSwitchChain,
  type Eip1193Provider,
  type WalletState,
  withTimeout,
} from './eip1193.ts';

/**
 * Wallet session state. "Disconnect" only forgets the account locally (EIP-1193 has no
 * disconnect); nothing about the session is persisted. Chain switching happens only on an
 * explicit user click. A connection attempt can be cancelled and times out after
 * CONNECT_TIMEOUT_MS; a late answer from a cancelled or timed-out attempt is ignored.
 */
export function useWallet(provider: Eip1193Provider | undefined) {
  const [w, setW] = useState<WalletState>(() => initialWallet(provider));
  const attempt = useRef(0);

  useEffect(() => {
    if (provider?.on === undefined) return;
    const onAccounts = (accs: unknown) =>
      setW((s) => {
        const account = firstAccount(accs);
        if (s.status !== 'CONNECTED') return s;
        return account === undefined ? { ...s, status: 'DISCONNECTED', account: undefined } : { ...s, account };
      });
    const onChain = (c: unknown) => setW((s) => ({ ...s, chainId: parseChainId(c) }));
    provider.on('accountsChanged', onAccounts);
    provider.on('chainChanged', onChain);
    return () => {
      provider.removeListener?.('accountsChanged', onAccounts);
      provider.removeListener?.('chainChanged', onChain);
    };
  }, [provider]);

  const doConnect = useCallback(async () => {
    if (provider === undefined) return;
    const id = ++attempt.current;
    setW((s) => ({ ...s, status: 'CONNECTING', error: undefined }));
    try {
      const r = await withTimeout(connect(provider), CONNECT_TIMEOUT_MS);
      if (id !== attempt.current) return; // cancelled or superseded
      setW({ status: 'CONNECTED', account: r.account, chainId: r.chainId, error: undefined });
    } catch (e) {
      if (id !== attempt.current) return;
      attempt.current++;
      setW((s) => ({ ...s, status: 'DISCONNECTED', error: connectErrorCode(e) }));
    }
  }, [provider]);

  /** Gives control back while a connection request is unanswered (the wallet may still show it). */
  const cancelConnect = useCallback(() => {
    attempt.current++;
    setW((s) => (s.status === 'CONNECTING' ? { ...s, status: 'DISCONNECTED', error: undefined } : s));
  }, []);

  const disconnect = useCallback(() => {
    attempt.current++;
    setW(initialWallet(provider));
  }, [provider]);

  const switchChain = useCallback(
    async (chainId: number) => {
      if (provider === undefined) return;
      try {
        await requestSwitchChain(provider, chainId);
        setW((s) => ({ ...s, chainId: parseChainId(chainId) ?? s.chainId }));
      } catch (e) {
        setW((s) => ({ ...s, error: classifyWalletError(e) === 'USER_REJECTED' ? 'SWITCH_REJECTED' : 'SWITCH_FAILED' }));
      }
    },
    [provider],
  );

  return { wallet: w, connect: doConnect, cancelConnect, disconnect, switchChain };
}
