import { useCallback, useEffect, useState } from 'react';
import {
  classifyWalletError,
  connect,
  firstAccount,
  initialWallet,
  parseChainId,
  requestSwitchChain,
  type Eip1193Provider,
  type WalletState,
} from './eip1193.ts';

/**
 * Wallet session state. "Disconnect" only forgets the account locally (EIP-1193 has no
 * disconnect); nothing about the session is persisted. Chain switching happens only on an
 * explicit user click.
 */
export function useWallet(provider: Eip1193Provider | undefined) {
  const [w, setW] = useState<WalletState>(() => initialWallet(provider));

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
    setW((s) => ({ ...s, status: 'CONNECTING', error: undefined }));
    try {
      const r = await connect(provider);
      setW({ status: 'CONNECTED', account: r.account, chainId: r.chainId, error: undefined });
    } catch (e) {
      const kind = classifyWalletError(e);
      setW((s) => ({ ...s, status: 'DISCONNECTED', error: kind === 'USER_REJECTED' ? 'connection request rejected in the wallet' : 'wallet connection failed' }));
    }
  }, [provider]);

  const disconnect = useCallback(() => setW(initialWallet(provider)), [provider]);

  const switchChain = useCallback(
    async (chainId: number) => {
      if (provider === undefined) return;
      try {
        await requestSwitchChain(provider, chainId);
        setW((s) => ({ ...s, chainId: parseChainId(chainId) ?? s.chainId }));
      } catch (e) {
        setW((s) => ({ ...s, error: classifyWalletError(e) === 'USER_REJECTED' ? 'network switch rejected' : 'the wallet could not switch network; add chain 31337 manually' }));
      }
    },
    [provider],
  );

  return { wallet: w, connect: doConnect, disconnect, switchChain };
}
