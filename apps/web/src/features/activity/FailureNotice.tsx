import { useEffect, useState } from 'react';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import type { Failure } from '../../lib/indexer/client.ts';
import { viewOfFailure } from '../../lib/indexer/status.ts';
import { failureKindNeedsColdStartHint, failurePresentation } from './model.ts';
import { HOSTED } from '../../config/currentNetwork.ts';
import { Fold } from '../../components/Fold.tsx';

const BANNER = { ok: 'banner-ok', info: 'banner-info', warn: 'banner-warn', bad: 'banner-bad' } as const;

/** A failed request: what happened, and a retry that respects Retry-After. A server message is shown as plain text. */
export function FailureNotice({ failure, onRetry, testId = 'failure' }: { failure: Failure; onRetry: () => void; testId?: string }) {
  const { t } = usePrefs();
  const p = failurePresentation(viewOfFailure(failure));
  const [wait, setWait] = useState(p.retry === 'after' ? (p.retryAfterSec ?? 0) : 0);
  useEffect(() => {
    setWait(p.retry === 'after' ? (p.retryAfterSec ?? 0) : 0);
  }, [p.retry, p.retryAfterSec]);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1_000);
    return () => clearTimeout(id);
  }, [wait]);
  const label = p.retry === 'restart' ? t('idx.retry.restart') : wait > 0 ? t('idx.retry.after', { sec: wait }) : t('idx.retry.now');
  return (
    <div className={`banner ${BANNER[p.tone]}`} role="alert" data-testid={testId} data-kind={viewOfFailure(failure).kind}>
      <p>{t(p.textKey)}</p>
      {failureKindNeedsColdStartHint(HOSTED, viewOfFailure(failure).kind) && (
        <Fold title={t('idx.coldstart.short')} testId={`${testId}-cold-start`}>
          <p className="fine">{t('idx.coldstart')}</p>
        </Fold>
      )}
      {failure.kind === 'request_rejected' && (
        <p className="fine mono" data-testid={`${testId}-message`}>
          {failure.message}
        </p>
      )}
      {p.retry !== 'none' && (
        <button type="button" className="btn" disabled={wait > 0} onClick={onRetry} data-testid={`${testId}-retry`}>
          {label}
        </button>
      )}
    </div>
  );
}
