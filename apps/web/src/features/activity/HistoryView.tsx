import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import type { RuntimeConfig } from '../../config/runtime.ts';
import type { IndexerClient, Failure } from '../../lib/indexer/client.ts';
import type { DataOf } from '../../lib/indexer/schema.ts';
import { FailureNotice } from './FailureNotice.tsx';
import { ListShell } from './ListShell.tsx';
import { LiquidityTable, PositionsTable, SwapsTable } from './HistoryTables.tsx';
import { isOwnerInput, ownerQuery, tokenFor } from './model.ts';
import { usePagedList } from './usePagedList.ts';

const PAGE = 20;
type Pool = DataOf<'pools'>[number];
type Tab = 'swaps' | 'liquidity' | 'positions';
const TABS: readonly Tab[] = ['swaps', 'liquidity', 'positions'];
const TAB_TEXT = { swaps: 'idx.tab.swaps', liquidity: 'idx.tab.liquidity', positions: 'idx.tab.positions' } as const;
const EMPTY = { swaps: 'idx.empty.swaps', liquidity: 'idx.empty.liquidity', positions: 'idx.empty.positions' } as const;

function SwapsList({ client, pool, cfg }: { client: IndexerClient; pool: Pool; cfg: RuntimeConfig }) {
  const load = useCallback((cursor: string | undefined) => client.poolSwaps(pool.poolId, { cursor, limit: PAGE }), [client, pool.poolId]);
  const { state, more, reload } = usePagedList(load);
  return (
    <ListShell state={state} more={more} reload={reload} emptyKey={EMPTY.swaps} testId="swaps-list">
      <SwapsTable rows={state.items} token0={tokenFor(cfg.tokens, pool.currency0)} token1={tokenFor(cfg.tokens, pool.currency1)} />
    </ListShell>
  );
}

function LiquidityList({ client, pool }: { client: IndexerClient; pool: Pool }) {
  const load = useCallback((cursor: string | undefined) => client.poolLiquidity(pool.poolId, { cursor, limit: PAGE }), [client, pool.poolId]);
  const { state, more, reload } = usePagedList(load);
  return (
    <ListShell state={state} more={more} reload={reload} emptyKey={EMPTY.liquidity} testId="liquidity-list">
      <LiquidityTable rows={state.items} />
    </ListShell>
  );
}

function PositionsList({ client, owner }: { client: IndexerClient; owner: string }) {
  const load = useCallback((cursor: string | undefined) => client.positions(owner, { cursor, limit: PAGE }), [client, owner]);
  const { state, more, reload } = usePagedList(load);
  return (
    <ListShell state={state} more={more} reload={reload} emptyKey={EMPTY.positions} testId="positions-list">
      <PositionsTable rows={state.items} />
    </ListShell>
  );
}

function usePools(client: IndexerClient, scopeKey: string) {
  const [s, setS] = useState<{ status: 'loading' | 'ready' | 'error'; pools: readonly Pool[]; failure: Failure | null }>({ status: 'loading', pools: [], failure: null });
  const [kick, setKick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setS({ status: 'loading', pools: [], failure: null });
    void client.pools({ limit: 50 }).then((r) => {
      if (!cancelled) setS(r.ok ? { status: 'ready', pools: r.data, failure: null } : { status: 'error', pools: [], failure: r.failure });
    });
    return () => {
      cancelled = true;
    };
  }, [client, scopeKey, kick]);
  return { ...s, retry: useCallback(() => setKick((k) => k + 1), []) };
}

/** Swaps / liquidity / positions of the indexer, keyset paged. Easy and Expert show the same rows; Expert only adds columns. */
export function HistoryView({ client, scopeKey, cfg, account }: { client: IndexerClient; scopeKey: string; cfg: RuntimeConfig; account: string | undefined }) {
  const { t } = usePrefs();
  const [tab, setTab] = useState<Tab>('swaps');
  const [poolId, setPoolId] = useState('');
  const [ownerText, setOwnerText] = useState(account ?? '');
  const poolsState = usePools(client, scopeKey);
  const pool = useMemo(() => poolsState.pools.find((p) => p.poolId === poolId) ?? poolsState.pools[0], [poolsState.pools, poolId]);
  const ids = { pool: useId(), owner: useId(), ownerHelp: useId() };
  const owner = ownerQuery(ownerText);
  const key = `${scopeKey}|${tab}|${pool?.poolId ?? ''}|${owner ?? ''}`;
  return (
    <div data-testid="history-view">
      <div className="seg" role="group" aria-label={t('idx.tab.label')} data-testid="history-tabs">
        {TABS.map((k) => (
          <button key={k} type="button" className={tab === k ? 'seg-on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)} data-testid={`tab-${k}`}>
            {t(TAB_TEXT[k])}
          </button>
        ))}
      </div>
      {tab !== 'positions' && poolsState.status === 'ready' && poolsState.pools.length > 0 && (
        <label className="field" htmlFor={ids.pool}>
          {t('idx.pool.label')}
          <select id={ids.pool} value={pool?.poolId ?? ''} onChange={(e) => setPoolId(e.target.value)} data-testid="pool-select">
            {poolsState.pools.map((p) => (
              <option key={p.poolId} value={p.poolId}>
                {p.poolId}
              </option>
            ))}
          </select>
        </label>
      )}
      {tab === 'positions' && (
        <div className="field">
          <label htmlFor={ids.owner}>{t('idx.owner.label')}</label>
          <input id={ids.owner} value={ownerText} onChange={(e) => setOwnerText(e.target.value)} spellCheck={false} autoComplete="off" aria-invalid={ownerText.trim() !== '' && !isOwnerInput(ownerText)} aria-describedby={ids.ownerHelp} data-testid="owner-input" />
          <span id={ids.ownerHelp} className="fine" data-testid="owner-help">
            {ownerText.trim() !== '' && !isOwnerInput(ownerText) ? t('idx.owner.invalid') : t('idx.owner.hint')}
          </span>
          {account !== undefined && (
            <button type="button" className="btn-ghost" onClick={() => setOwnerText(account)} data-testid="owner-use-account">
              {t('idx.owner.use')}
            </button>
          )}
        </div>
      )}
      {tab !== 'positions' && poolsState.status === 'loading' && <p className="fine" role="status">{t('idx.loading')}</p>}
      {tab !== 'positions' && poolsState.status === 'error' && poolsState.failure !== null && <FailureNotice failure={poolsState.failure} onRetry={poolsState.retry} testId="pools-failure" />}
      {tab !== 'positions' && poolsState.status === 'ready' && pool === undefined && <div className="empty" data-testid="no-pools"><p><strong>{t('idx.pool.none')}</strong></p></div>}
      {tab === 'swaps' && pool !== undefined && <SwapsList key={key} client={client} pool={pool} cfg={cfg} />}
      {tab === 'liquidity' && pool !== undefined && <LiquidityList key={key} client={client} pool={pool} />}
      {tab === 'positions' && owner !== null && <PositionsList key={key} client={client} owner={owner} />}
    </div>
  );
}
