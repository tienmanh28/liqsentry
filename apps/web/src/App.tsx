import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPublicClient, createWalletClient, custom, defineChain, http, type Hex, type PublicClient } from 'viem';
import type { TransactionPlan } from '../../../packages/sdk/src/index.ts';
import { checkDeployment, parseRuntimeConfig, type DeploymentCheck, type RuntimeConfig } from './config/runtime.ts';
import { executeOperation, type ActivityEntry, type ExecutorDeps } from './app/executor.ts';
import { canStart, idle, type TxSnapshot } from './app/txMachine.ts';
import { injectedProvider } from './wallet/eip1193.ts';
import { useWallet } from './wallet/useWallet.ts';
import { short } from './components/ui.tsx';
import { SwapView } from './components/SwapView.tsx';
import { PositionsView } from './components/PositionsView.tsx';
import { RiskActivityView } from './components/RiskActivityView.tsx';
import type { RiskFlag } from '../../../packages/sdk/src/index.ts';

type Tab = 'swap' | 'positions' | 'risk';

export type Operation = (label: string, plans: { approvals: readonly TransactionPlan[]; main: TransactionPlan }) => Promise<TxSnapshot>;

export type Shared = {
  cfg: RuntimeConfig;
  client: PublicClient;
  account: `0x${string}` | undefined;
  ready: boolean; // deployment verified + wallet connected on the right chain
  tx: TxSnapshot;
  busy: boolean;
  run: Operation;
  resetTx: () => void;
  refreshKey: number;
  reportFlags: (source: string, flags: readonly RiskFlag[]) => void;
};

export function App() {
  const provider = useMemo(() => injectedProvider(), []);
  const { wallet, connect, disconnect, switchChain } = useWallet(provider);
  const [cfg, setCfg] = useState<RuntimeConfig | undefined>();
  const [cfgError, setCfgError] = useState<string | undefined>();
  const [check, setCheck] = useState<DeploymentCheck | undefined>();
  const [tab, setTab] = useState<Tab>('swap');
  const [tx, setTx] = useState<TxSnapshot>(idle);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sessionFlags, setSessionFlags] = useState<Record<string, readonly RiskFlag[]>>({});
  const inFlight = useRef(false);

  useEffect(() => {
    fetch('/deployment.local.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: unknown) => setCfg(parseRuntimeConfig(j)))
      .catch((e: unknown) => setCfgError(e instanceof Error ? e.message : String(e)));
  }, []);

  const chain = useMemo(
    () =>
      cfg === undefined
        ? undefined
        : defineChain({ id: cfg.chainId, name: 'Anvil (local)', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [cfg.rpcUrl] } } }),
    [cfg],
  );
  const client = useMemo(() => (chain === undefined || cfg === undefined ? undefined : (createPublicClient({ chain, transport: http(cfg.rpcUrl) }) as PublicClient)), [chain, cfg]);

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
        <p>No local deployment configuration ({cfgError}). Start the local stack with <code>npm run devstack</code> in <code>apps/web</code>, then reload.</p>
      </div>
    );
  }
  if (cfg === undefined || client === undefined) return <div className="shell-msg">Loading configuration…</div>;

  const shared: Shared = {
    cfg,
    client,
    account: wallet.account,
    ready,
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
          <div className="brand-sub">safety-first v4 · local lab</div>
        </div>
        <nav aria-label="Sections">
          {(
            [
              ['swap', 'Swap'],
              ['positions', 'Liquidity'],
              ['risk', 'Risk & Activity'],
            ] as const
          ).map(([k, v]) => (
            <button key={k} className={`nav ${tab === k ? 'nav-on' : ''}`} onClick={() => setTab(k)} data-testid={`nav-${k}`} aria-current={tab === k}>
              {v}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">Local Anvil only · not audited · not production</div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="net" data-testid="deployment-status" data-ok={check?.ok === true}>
            {check === undefined ? 'Verifying deployment…' : check.ok ? `Deployment verified · chain ${cfg.chainId} · block ${check.head}` : `${check.reason}: ${check.detail}`}
          </div>
          <div className="wallet">
            {wallet.status === 'NO_WALLET' && <span className="muted">No browser wallet detected</span>}
            {wallet.status !== 'CONNECTED' && wallet.status !== 'NO_WALLET' && (
              <button className="btn" onClick={() => void connect()} data-testid="connect" disabled={wallet.status === 'CONNECTING'}>
                {wallet.status === 'CONNECTING' ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
            {wallet.status === 'CONNECTED' && (
              <>
                <span className="mono" data-testid="account" title={wallet.account}>
                  {short(wallet.account ?? '')}
                </span>
                <span className={wrongWalletChain ? 'badge badge-bad' : 'badge badge-ok'} data-testid="wallet-chain">
                  chain {wallet.chainId}
                </span>
                <button className="btn-ghost" onClick={disconnect} data-testid="disconnect">
                  Disconnect
                </button>
              </>
            )}
          </div>
        </header>
        {wallet.error !== undefined && <div className="banner banner-warn">{wallet.error}</div>}
        {check !== undefined && !check.ok && (
          <div className="banner banner-bad" data-testid="deployment-blocked">
            Transactions are blocked: the configured deployment could not be verified on this RPC ({check.reason}). If Anvil was restarted, run the devstack again and reload.
          </div>
        )}
        {wrongWalletChain && (
          <div className="banner banner-bad" data-testid="wrong-chain">
            Your wallet is on chain {wallet.chainId}. LiqSentry only sends transactions on the local chain {cfg.chainId}.{' '}
            <button className="btn-ghost" onClick={() => void switchChain(cfg.chainId)} data-testid="switch-chain">
              Switch network
            </button>
          </div>
        )}
        {tab === 'swap' && <SwapView s={shared} />}
        {tab === 'positions' && <PositionsView s={shared} />}
        {tab === 'risk' && <RiskActivityView s={shared} activity={activity} sessionFlags={sessionFlags} />}
      </main>
    </div>
  );
}
