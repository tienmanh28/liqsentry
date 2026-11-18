import { useCallback, useEffect, useMemo, useState } from 'react';
import { LiqSentryError, type IndexClient } from '../../../../packages/sdk/src/index.ts';
import type { Shared } from '../App.tsx';
import { createIndex, loadPortfolio, type PortfolioView } from '../app/positions.ts';
import { usePrefs } from '../i18n/PrefsContext.tsx';
import { Term } from './Term.tsx';
import { Card, TxStatus } from './ui.tsx';
import { MintForm } from './liquidity/MintForm.tsx';
import { PositionItem } from './liquidity/PositionItem.tsx';
import type { Act } from './liquidity/types.ts';

/**
 * Liquidity page (Master Spec §3.M, FR-009..011). The display mode and language only change labels,
 * explanations and the amount of detail; every plan is built at click time by app/positions.ts.
 */
export function PositionsView({ s }: { s: Shared }) {
  const { cfg } = s;
  const { mode, t } = usePrefs();
  const client = s.client as unknown as IndexClient;
  const index = useMemo(() => createIndex(cfg), [cfg]);
  const [view, setView] = useState<PortfolioView | undefined>();
  const [loadErr, setLoadErr] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    if (s.account === undefined) return setView(undefined);
    try {
      setLoadErr(undefined);
      const v = await loadPortfolio(client, cfg, index, s.account);
      setView(v);
      s.reportFlags('positions', v.cards.flatMap((c) => c.risk.flags));
    } catch (e) {
      setLoadErr(e instanceof LiqSentryError ? `${e.code}: ${e.message}` : t('lp.loadFailed'));
    }
  }, [client, cfg, index, s.account]);
  useEffect(() => {
    setView(undefined);
    void load();
  }, [load, s.refreshKey]);

  const act: Act = async (label, build) => {
    setError(undefined);
    try {
      await s.run(label, await build());
    } catch (e) {
      setError(e instanceof LiqSentryError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : 'failed');
    }
  };

  const exitNote = (
    <p className="fine" data-testid="lp-exit-note">
      <Term k="tradeguard" /> · <Term k="oracle" /> — {t('lp.exitNote')}
    </p>
  );

  if (s.account === undefined) {
    return (
      <div className="grid grid-2" data-testid="lp-layout" data-view={mode}>
        <Card title={t('lp.title')} testId="positions-card">
          <p className="muted" data-testid="lp-no-wallet">
            {t('lp.noWallet')}
          </p>
          {mode === 'easy' && (
            <p className="fine">
              <Term k="lp-nft" /> — {t('lp.empty.easy')}
            </p>
          )}
          {exitNote}
        </Card>
        <MintForm s={s} act={act} />
      </div>
    );
  }
  const account = s.account;
  return (
    <div className="grid grid-2" data-testid="lp-layout" data-view={mode}>
      <div className="stack">
        <Card
          title={t('lp.title')}
          aside={
            <button className="btn-ghost" onClick={() => void load()} data-testid="positions-refresh">
              {t('lp.refresh')}
            </button>
          }
          testId="positions-card"
        >
          {loadErr !== undefined && <div className="err">{loadErr}</div>}
          {view === undefined && loadErr === undefined && <p className="muted">{t('lp.scanning')}</p>}
          {view !== undefined && (
            <>
              <p className="fine" data-testid="coverage" data-complete={view.coverage.complete}>
                {t('lp.coverage', { from: view.coverage.from, to: view.coverage.to ?? '—', block: view.blockNumber })}{' '}
                {view.coverage.complete ? t('lp.coverage.complete') : t('lp.coverage.incomplete')}
              </p>
              {view.cards.length === 0 && (
                <div className="empty" data-testid="no-positions">
                  <p>
                    <strong>{t('lp.empty')}</strong>
                  </p>
                  <p className="fine">
                    {mode === 'easy' ? (
                      <>
                        <Term k="lp-nft" /> — {t('lp.empty.easy')}
                      </>
                    ) : (
                      t('lp.empty.expert')
                    )}
                  </p>
                </div>
              )}
              {view.cards.map((c) => (
                <PositionItem key={c.position.tokenId.toString()} s={s} card={c} account={account} act={act} />
              ))}
            </>
          )}
          {exitNote}
          {error !== undefined && (
            <div className="err" data-testid="position-error" role="alert">
              {error}
            </div>
          )}
        </Card>
      </div>
      <div className="stack">
        <MintForm s={s} act={act} />
        <Card title={t('lp.txTitle')}>
          <TxStatus tx={s.tx} onReset={s.resetTx} />
          {s.tx.state === 'IDLE' && <p className="muted">{t('lp.txIdle')}</p>}
        </Card>
      </div>
    </div>
  );
}
