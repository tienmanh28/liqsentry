import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { asIndexClient } from '../../lib/indexClient.ts';
import { sdkErrorText, errorText, explainError } from '../../lib/errors.ts';
import type { Shared } from '../../App.tsx';
import { createIndex, loadPortfolio, type PortfolioView } from '../../app/positions.ts';
import { positionSource } from '../../app/riskSignals.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Term } from '../../components/Term.tsx';
import { Card, TxStatus } from '../../components/ui.tsx';
import { parseLpSlippage, LP_SLIPPAGE_DEFAULT } from '../../lib/slippage.ts';
import { MintForm } from './MintForm.tsx';
import { PositionItem } from './PositionItem.tsx';
import { SlippageField } from '../../components/SlippageField.tsx';
import { useRowInputs } from './useRowInputs.ts';
import type { Act } from './types.ts';

/**
 * Liquidity page (Master Spec §3.M, FR-009..011). The display mode and language only change labels,
 * explanations and the amount of detail; every plan is built at click time by app/positions.ts.
 */
export function PositionsView({ s }: { s: Shared }) {
  const { cfg } = s;
  const { mode, lang, t } = usePrefs();
  const client = asIndexClient(s.client);
  const logsClient = asIndexClient(s.logsClient);
  const index = useMemo(() => createIndex(cfg), [cfg]);
  const [view, setView] = useState<PortfolioView | undefined>();
  const [loadErr, setLoadErr] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const reported = useRef<Set<string>>(new Set());
  const rows = useRowInputs();
  const [slipText, setSlipText] = useState(LP_SLIPPAGE_DEFAULT);
  const slip = parseLpSlippage(slipText);

  const load = useCallback(async () => {
    if (s.account === undefined) return setView(undefined);
    try {
      setLoadErr(undefined);
      const v = await loadPortfolio(client, logsClient, cfg, index, s.account);
      setView(v);
      // One source key per position, so the Risk page can say which position a signal belongs to.
      const now = new Set<string>();
      for (const c of v.cards) {
        const key = positionSource(c.risk.tokenId);
        now.add(key);
        s.reportFlags(key, c.risk.flags);
      }
      for (const old of reported.current) if (!now.has(old)) s.reportFlags(old, []);
      reported.current = now;
    } catch (e) {
      setLoadErr(sdkErrorText(e, t('lp.loadFailed')));
    }
  }, [client, logsClient, cfg, index, s.account]);
  useEffect(() => {
    setView(undefined);
    void load();
  }, [load, s.refreshKey]);

  const act: Act = async (label, build) => {
    setError(undefined);
    try {
      const plans = await build();
      if (plans === undefined) return false;
      const final = await s.run(label, plans);
      return final.state === 'CONFIRMED';
    } catch (e) {
      setError(errorText(e, 'failed'));
      return false;
    }
  };
  const slipField = <SlippageField text={slipText} onText={setSlipText} slip={slip} />;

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
          {slipField}
          {exitNote}
        </Card>
        <MintForm s={s} act={act} slip={slip} />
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
          {slipField}
          {loadErr !== undefined && <div className="err">{loadErr}</div>}
          {view === undefined && loadErr === undefined && <p className="muted">{t('lp.scanning')}</p>}
          {view !== undefined && (
            <>
              {/* Easy: the conclusion only (complete / incomplete). Expert adds the scanned block range and the ownerOf block. */}
              <p className="fine" data-testid="coverage" data-complete={view.coverage.complete}>
                {mode !== 'easy' && <>{t('lp.coverage', { from: view.coverage.from, to: view.coverage.to ?? '—', block: view.blockNumber })} </>}
                {view.coverage.complete ? t('lp.coverage.complete') : t('lp.coverage.incomplete')}
              </p>
              {/* The "skipped" line is a warning (positions are missing): shown in both modes; the per-NFT reasons are Expert only. */}
              {view.skipped.length > 0 && (
                <p className="fine" data-testid="lp-skipped" data-count={view.skipped.length} title={mode === 'easy' ? undefined : view.skipped.map((x) => `#${x.tokenId}: ${x.reason}`).join('\n')}>
                  {t('lp.skipped', { n: view.skipped.length })}
                </p>
              )}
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
                <PositionItem key={c.position.tokenId.toString()} s={s} card={c} account={account} act={act} slip={slip} rows={rows} />
              ))}
            </>
          )}
          {exitNote}
          {error !== undefined && (
            <div className="err" data-testid="position-error" role="alert">
              {explainError(error, lang, mode)}
            </div>
          )}
        </Card>
      </div>
      <div className="stack">
        <MintForm s={s} act={act} slip={slip} />
        <Card title={t('lp.txTitle')}>
          <TxStatus tx={s.tx} onReset={s.resetTx} />
          {s.tx.state === 'IDLE' && <p className="muted">{t('lp.txIdle')}</p>}
        </Card>
      </div>
    </div>
  );
}
