import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Badge } from '../../components/ui.tsx';
import type { IndexerLink } from './useIndexer.ts';
import { syncKindNeedsColdStartHint, syncPresentation } from './model.ts';
import { HOSTED } from '../../config/currentNetwork.ts';
import { Fold } from '../../components/Fold.tsx';

const BANNER = { ok: 'banner-ok', info: 'banner-info', warn: 'banner-warn', bad: 'banner-bad' } as const;

/**
 * Sync status of the indexer. The status text, the data block, the "may be outdated" flag and the hidden-data rule are the same in
 * Easy and Expert, and so is the lag; Expert adds the age, the dataset revision, the worker status text and the methodology notes. Free text from the API is rendered as text.
 */
export function SyncBadge({ link }: { link: IndexerLink }) {
  const { t, mode } = usePrefs();
  const p = syncPresentation(link.view);
  const meta = link.meta;
  const expert = mode === 'expert';
  return (
    <div className={`banner ${BANNER[p.tone]}`} role="status" data-testid="sync-badge" data-kind={link.view.kind} data-tone={p.tone}>
      <p className="sync-line">
        <Badge tone={p.tone} testId="sync-text">
          {t(p.textKey)}
        </Badge>
        <span>{t(p.helpKey)}</span>
      </p>
      {/* Both modes: lag (LIM-16: unknown is text, never 0) and the data block. Expert adds age, revision and "unavailable" placeholders. */}
      <ul className="sync-facts">
        <li data-testid="sync-lag">{p.lag === null ? t('idx.sync.lagUnknown') : t('idx.sync.lag', { n: p.lag })}</li>
        {expert && <li data-testid="sync-age">{p.age === null ? t('idx.sync.ageUnknown') : t('idx.sync.age', { s: p.age })}</li>}
        {(expert || p.asOfBlock !== null) && <li data-testid="sync-asof">{p.asOfBlock === null ? t('idx.sync.asOfUnknown') : t('idx.sync.asOf', { n: p.asOfBlock })}</li>}
        {expert && meta !== null && <li data-testid="sync-revision">{t('idx.sync.revision', { n: meta.datasetRevision })}</li>}
      </ul>
      {/* Both modes: one short line, the full reason (15 min sleep, about 1 min to wake) one click away. */}
      {syncKindNeedsColdStartHint(HOSTED, link.view.kind) && (
        <Fold title={t('idx.coldstart.short')} testId="cold-start-hint">
          <p className="fine">{t('idx.coldstart')}</p>
        </Fold>
      )}
      {p.flagOutdated && (
        <p className="sync-flag" data-testid="flag-outdated">
          {t('idx.flag.outdated')}
        </p>
      )}
      {p.hideData && (
        <p className="sync-flag" data-testid="data-hidden">
          {t('idx.hidden')}
        </p>
      )}
      {expert && meta !== null && (
        <dl className="sync-expert mono" data-testid="sync-expert">
          <dt>worker</dt>
          <dd data-testid="worker-status">{meta.worker.status}</dd>
          {meta.worker.errorClass !== null && (
            <>
              <dt>error</dt>
              <dd data-testid="worker-error">{meta.worker.errorClass}</dd>
            </>
          )}
          {Object.entries(meta.methodology).map(([k, v]) => (
            <div key={k} className="sync-method" data-testid="methodology">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
