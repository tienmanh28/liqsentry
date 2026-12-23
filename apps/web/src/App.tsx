import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createWalletClient, custom, defineChain, type Hex, type PublicClient } from 'viem';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';
import { checkDeployment, parseRuntimeConfig, type DeploymentCheck, type RuntimeConfig } from './config/runtime.ts';
import { NETWORK } from './config/currentNetwork.ts';
import { createRpcClients } from './lib/rpcClients.ts';
import { executeOperation, type ActivityEntry, type ExecutorDeps } from './app/executor.ts';
import { canStart, idle, type TxSnapshot } from './app/txMachine.ts';
import { CONNECT_TIMEOUT_MS, injectedProvider, walletView, type WalletErrorCode, type WalletView } from './wallet/eip1193.ts';
import { useWallet } from './wallet/useWallet.ts';
import { short } from './components/ui.tsx';
import { SwapView } from './features/swap/SwapView.tsx';
import { useSwapFormStore } from './features/swap/swapForm.ts';
import { RoutePage, makeRouteViews } from './app/lazyRoutes.tsx';
import { pathOfTab, tabFromPath, type Tab } from './app/route.ts';
import type { RiskFlag } from '../../../packages/sdk/src/index.ts';
import { PrefsBar, usePrefs } from './i18n/PrefsContext.tsx';
import { Term } from './components/Term.tsx';
import type { StringKey } from './i18n/strings.ts';

const WALLET_ERROR_TEXT: Readonly<Record<WalletErrorCode, StringKey>> = {
  CONNECT_REJECTED: 'wallet.err.CONNECT_REJECTED',
  CONNECT_FAILED: 'wallet.err.CONNECT_FAILED',
  CONNECT_PENDING: 'wallet.err.CONNECT_PENDING',
  CONNECT_TIMEOUT: 'wallet.err.CONNECT_TIMEOUT',
  SWITCH_REJECTED: 'wallet.err.SWITCH_REJECTED',
  SWITCH_FAILED: 'wallet.err.SWITCH_FAILED',
};

/** `riskAck` = the key of the HIGH risk the user confirmed (R-10); the executor refuses a HIGH plan without it. */
export type Operation = (label: string, plans: { approvals: readonly TransactionPlan[]; main: TransactionPlan; riskAck?: string | undefined }) => Promise<TxSnapshot>;

export type Shared = {
  cfg: RuntimeConfig;
  client: PublicClient;
  /** LP inventory scan only (eth_getLogs over history); the same object as `client` when one RPC serves both */
  logsClient: PublicClient;
  account: `0x${string}` | undefined;
  ready: boolean; // deployment verified + wallet connected on the right chain
  wallet: WalletView; // display state of the wallet (four states, §3.M)
  deploymentOk: boolean;
  tx: TxSnapshot;
  busy: boolean;
  run: Operation;
  resetTx: () => void;
  refreshKey: number;
  reportFlags: (source: string, flags: readonly RiskFlag[]) => void;
};

export function App() {
  const { t } = usePrefs();
  // The static <title> in index.html is the local one; the hosted Sepolia build must not call itself a local lab (P7-6b), in the chosen language.
  useEffect(() => {
    document.title = t(NETWORK.name === 'sepolia' ? 'app.title.sepolia' : 'app.title');
  }, [t]);
  const provider = useMemo(() => injectedProvider(), []);
  const { wallet, connect, cancelConnect, disconnect, switchChain } = useWallet(provider);
  // P7-6c-15 G3: the Swap form outlives the Swap tab (a tab change unmounts SwapView)
  const swapForm = useSwapFormStore();
  const [cfg, setCfg] = useState<RuntimeConfig | undefined>();
  const [cfgError, setCfgError] = useState<string | undefined>();
  const [check, setCheck] = useState<DeploymentCheck | undefined>();
  const [tab, setTabState] = useState<Tab>(() => tabFromPath(window.location.pathname));
  const setTab = useCallback((k: Tab) => {
    setTabState(k);
    try {
      if (window.location.pathname !== pathOfTab(k)) window.history.pushState(null, '', pathOfTab(k));
    } catch {
      /* no History API (sandboxed frame): the tab still changes */
    }
  }, []);
  useEffect(() => {
    const onPop = () => setTabState(tabFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [tx, setTx] = useState<TxSnapshot>(idle);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sessionFlags, setSessionFlags] = useState<Record<string, readonly RiskFlag[]>>({});
  // P7-1 gate 2: pages other than Swap load on demand; a new attempt (Retry) makes fresh lazy components so the import runs again
  const [chunkAttempt, setChunkAttempt] = useState(0);
  const { PositionsView, RiskActivityView, ActivityView, LabView } = useMemo(() => makeRouteViews(), [chunkAttempt]);
  const retryChunk = useCallback(() => setChunkAttempt((n) => n + 1), []);
  const inFlight = useRef(false);

  useEffect(() => {
    fetch(NETWORK.runtimeFile, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: unknown) => setCfg(parseRuntimeConfig(j, NETWORK.chainId)))
      .catch((e: unknown) => setCfgError(e instanceof Error ? e.message : String(e)));
  }, []);

  const chain = useMemo(
    () =>
      cfg === undefined
        ? undefined
        : defineChain({ id: cfg.chainId, name: NETWORK.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [cfg.rpcUrl] } } }),
    [cfg],
  );
  // P7-6c-1: `logsClient` is for the LP inventory scan only; every other read uses `client` (see lib/rpcClients.ts).
  const clients = useMemo(() => (chain === undefined || cfg === undefined ? undefined : createRpcClients(cfg, chain)), [chain, cfg]);
  const client = clients?.client;

  const recheck = useCallback(async () => {
    if (client === undefined || cfg === undefined) return;
    setCheck(await checkDeployment(client, cfg));
  }, [client, cfg]);
  useEffect(() => {
    void recheck();
    const t = setInterval(() => void recheck(), 15_000);
    return () => clearInterval(t);
  }, [recheck]);

  const wrongWalletChain = wallet.status === 'CONNECTED' && cfg !== undefined && wallet.chainId !== cfg.chainId;
  const ready = check?.ok === true && wallet.status === 'CONNECTED' && !wrongWalletChain;

  const run: Operation = useCallback(
    async (label, plans) => {
      if (client === undefined || cfg === undefined || provider === undefined || chain === undefined) throw new Error('not ready');
      if (inFlight.current || !canStart(tx)) throw new Error('another operation is in progress');
      inFlight.current = true;
      try {
        const walletClient = createWalletClient({ chain, transport: custom(provider) });
        const deps: ExecutorDeps = {
          client,
          send: (p) => walletClient.sendTransaction({ account: p.from, to: p.to, data: p.data, value: p.value, chain }) as Promise<Hex>,
          walletChainId: async () => Number.parseInt(String(await provider.request({ method: 'eth_chainId' })), 16),
          walletAccount: () => wallet.account,
          expectedChainId: cfg.chainId,
          receiptTimeoutMs: 60_000,
          checkDeployment: () => checkDeployment(client, cfg),
        };
        const final = await executeOperation(deps, label, plans, setTx, (e) => setActivity((a) => [e, ...a]));
        setRefreshKey((k) => k + 1);
        return final;
      } finally {
        inFlight.current = false;
      }
    },
    [client, cfg, provider, chain, tx, wallet.account],
  );

  const reportFlags = useCallback((source: string, flags: readonly RiskFlag[]) => setSessionFlags((f) => ({ ...f, [source]: flags })), []);

  if (cfgError !== undefined) {
    return (
      <div className="shell-msg" data-testid="config-error">
        <h1>LiqSentry</h1>
        <p>{t(NETWORK.name === 'sepolia' ? 'config.error.sepolia' : 'config.error', { error: cfgError })}</p>
      </div>
    );
  }
  if (cfg === undefined || clients === undefined || client === undefined) return <div className="shell-msg">{t('config.loading')}</div>;

  const shared: Shared = {
    cfg,
    client,
    logsClient: clients.logsClient,
    account: wallet.account,
    ready,
    wallet: walletView(wallet, cfg.chainId),
    deploymentOk: check?.ok === true,
    tx,
    busy: !canStart(tx),
    run,
    resetTx: () => setTx(idle),
    refreshKey,
    reportFlags,
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>◆</span> LiqSentry
          <div className="brand-sub">{t(NETWORK.name === 'sepolia' ? 'brand.sub.sepolia' : 'brand.sub')}</div>
        </div>
        <nav aria-label={t('nav.label')}>
          {(
            [
              ['swap', t('nav.swap')],
              ['positions', t('nav.positions')],
              ['activity', t('nav.activity')],
              ['risk', t('nav.risk')],
              ['lab', t('nav.lab')],
            ] as const
          ).map(([k, v]) => (
            <button key={k} className={`nav ${tab === k ? 'nav-on' : ''}`} onClick={() => setTab(k)} data-testid={`nav-${k}`} aria-current={tab === k}>
              {v}
            </button>
          ))}
        </nav>
      </aside>
      <main className="main">
        <PrefsBar />
        <div className="disclaimer" data-testid="disclaimer">
          {t(NETWORK.name === 'sepolia' ? 'disclaimer.sepolia' : 'disclaimer')} · {NETWORK.name === 'sepolia' ? <Term k="sepolia" /> : <Term k="anvil" />}
        </div>
        <header className="topbar">
          <div className="net" data-testid="deployment-status" data-ok={check?.ok === true}>
            {check === undefined ? t('deploy.verifying') : check.ok ? t('deploy.verified', { chain: cfg.chainId, block: check.head }) : `${check.reason}: ${check.detail}`}
          </div>
          <div className="wallet" data-testid="wallet-state" data-state={shared.wallet} role="status" aria-live="polite">
            {shared.wallet === 'NO_WALLET' && (
              <span className="wallet-msg">
                <strong>{t('wallet.notConnected')}</strong>
                <span className="muted">
                  {t('wallet.none')}. {t('wallet.none.help', { chain: NETWORK.chainId })}
                </span>
              </span>
            )}
            {shared.wallet === 'NOT_CONNECTED' && (
              <>
                <span className="muted">{t('wallet.notConnected')}</span>
                <button className="btn" onClick={() => void connect()} data-testid="connect">
                  {t('wallet.connect')}
                </button>
              </>
            )}
            {shared.wallet === 'CONNECTING' && (
              <>
                <span className="wallet-msg">
                  <strong data-testid="connecting">{t('wallet.connecting')}</strong>
                  <span className="muted">{t('wallet.connecting.help')}</span>
                </span>
                <button className="btn-ghost" onClick={cancelConnect} data-testid="connect-cancel">
                  {t('wallet.cancel')}
                </button>
              </>
            )}
            {(shared.wallet === 'CONNECTED' || shared.wallet === 'WRONG_CHAIN') && (
              <>
                <span className="mono" data-testid="account" title={wallet.account}>
                  {short(wallet.account ?? '')}
                </span>
                <span className={wrongWalletChain ? 'badge badge-bad' : 'badge badge-ok'} data-testid="wallet-chain">
                  {t('wallet.chain', { chain: wallet.chainId ?? '?' })}
                </span>
                <button className="btn-ghost" onClick={disconnect} data-testid="disconnect">
                  {t('wallet.disconnect')}
                </button>
              </>
            )}
          </div>
        </header>
        {wallet.error !== undefined && (
          <div className="banner banner-warn" data-testid="wallet-error" data-code={wallet.error} role="alert">
            {t(WALLET_ERROR_TEXT[wallet.error], { seconds: CONNECT_TIMEOUT_MS / 1000 })}
          </div>
        )}
        {check !== undefined && !check.ok && (
          <div className="banner banner-bad" data-testid="deployment-blocked">
            {t('deploy.blocked', { reason: check.reason })}
          </div>
        )}
        {wrongWalletChain && (
          <div className="banner banner-bad" data-testid="wrong-chain">
            {t('wallet.wrongChain', { chain: wallet.chainId ?? '?', expected: cfg.chainId })}{' '}
            <button className="btn-ghost" onClick={() => void switchChain(cfg.chainId)} data-testid="switch-chain">
              {t('wallet.switch')}
            </button>
          </div>
        )}
        {tab === 'swap' && <SwapView s={shared} store={swapForm} />}
        {tab !== 'swap' && (
          <RoutePage key={`${tab}-${chunkAttempt}`} onRetry={retryChunk}>
            {tab === 'positions' && <PositionsView s={shared} />}
            {tab === 'risk' && <RiskActivityView s={shared} activity={activity} sessionFlags={sessionFlags} />}
            {tab === 'activity' && <ActivityView cfg={cfg} account={wallet.account} />}
            {tab === 'lab' && <LabView />}
          </RoutePage>
        )}
      </main>
    </div>
  );
}
