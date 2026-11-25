import { usePrefs } from '../../i18n/PrefsContext.tsx';
import type { RuntimeConfig } from '../../config/runtime.ts';
import { Term } from '../../components/Term.tsx';
import { Card } from '../../components/ui.tsx';
import { FailureNotice } from './FailureNotice.tsx';
import { HistoryView } from './HistoryView.tsx';
import { SyncBadge } from './SyncBadge.tsx';
import { useIndexer } from './useIndexer.ts';

/**
 * /activity: history read from the indexer API (not from the wallet). The sync badge comes first; data is shown only when the
 * sync status allows it; a figure the API cannot give says "unavailable" (no invented number, no USD/TVL/APY).
 */
export function ActivityView({ cfg, account }: { cfg: RuntimeConfig; account: string | undefined }) {
  const { t, mode } = usePrefs();
  const link = useIndexer(String(cfg.chainId));
  const showData = link.view.showData && link.client !== null && link.chainMismatch === null;
  return (
    <div className="stack activity" data-testid="activity-view" data-view={mode}>
      <Card title={t('idx.title')} testId="activity-card">
        <p className="fine" data-testid="activity-intro">
          {t('idx.intro')}
        </p>
        {link.baseUrl !== null && (
          <p className="fine mono" data-testid="api-url">
            {t('idx.api', { url: link.baseUrl })}
          </p>
        )}
        <p className="fine terms">
          <Term k="tx-hash" /> · <Term k="tick-range" /> · <Term k="lp-nft" />
        </p>
        {mode === 'expert' && <p className="fine">{t('idx.expert.hint')}</p>}
        {link.configError !== null && (
          <div className="banner banner-bad" role="alert" data-testid="config-error">
            {t('idx.configError', { error: link.configError })}
          </div>
        )}
        {link.baseUrl !== null && !link.loaded && (
          <p className="fine" role="status" data-testid="sync-loading">
            {t('idx.loading')}
          </p>
        )}
        {link.baseUrl !== null && link.loaded && link.failure !== null && (link.failure.kind !== 'resync_required' || link.meta === null) && <FailureNotice failure={link.failure} onRetry={link.refresh} testId="sync-failure" />}
        {link.baseUrl !== null && link.loaded && (link.meta !== null || link.failure === null) && <SyncBadge link={link} />}
        {link.chainMismatch !== null && (
          <div className="banner banner-bad" role="alert" data-testid="chain-mismatch">
            {t('idx.chainMismatch', { got: link.chainMismatch.got, want: link.chainMismatch.want })}
          </div>
        )}
      </Card>
      {showData && link.client !== null && (
        <Card testId="history-card">
          <HistoryView client={link.client} scopeKey={link.scopeKey} cfg={cfg} account={account} />
        </Card>
      )}
    </div>
  );
}
