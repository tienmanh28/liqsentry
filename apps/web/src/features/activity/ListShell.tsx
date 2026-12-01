import type { ReactNode } from 'react';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import type { StringKey } from '../../i18n/strings.ts';
import { canLoadMore, type PagingState } from '../../lib/indexer/paging.ts';
import { FailureNotice } from './FailureNotice.tsx';

/** loading / error / empty / restarted / "load more" around one paged list; the table itself is the child */
export function ListShell<T>(props: { state: PagingState<T>; more: () => void; reload: () => void; emptyKey: StringKey; testId: string; children: ReactNode }) {
  const { t } = usePrefs();
  const { state } = props;
  const busy = state.status === 'idle' || state.status === 'loading' || state.status === 'restart';
  return (
    <div data-testid={props.testId} data-status={state.status}>
      {state.restarted && (
        <div className="banner banner-info" role="status" data-testid="restarted">
          {t('idx.fail.restart')}
        </div>
      )}
      {busy && (
        <p className="fine" role="status" data-testid="list-loading">
          {t('idx.loading')}
        </p>
      )}
      {state.status === 'error' && state.failure !== null && <FailureNotice failure={state.failure} onRetry={state.nextCursor === null ? props.reload : props.more} testId="list-failure" />}
      {state.status !== 'error' && !busy && state.items.length === 0 && (
        <div className="empty" data-testid="list-empty">
          <p>
            <strong>{t(props.emptyKey)}</strong>
          </p>
        </div>
      )}
      {state.items.length > 0 && props.children}
      {state.items.length > 0 && (
        <p className="fine" data-testid="list-count">
          {t('idx.count', { n: state.items.length })}
        </p>
      )}
      {state.status === 'loading_more' && (
        <p className="fine" role="status" data-testid="list-loading-more">
          {t('idx.loading')}
        </p>
      )}
      {canLoadMore(state) && (
        <button type="button" className="btn" onClick={props.more} data-testid="load-more">
          {t('idx.more')}
        </button>
      )}
      {state.status === 'ready' && state.nextCursor === null && state.items.length > 0 && (
        <p className="fine" data-testid="list-end">
          {t('idx.end')}
        </p>
      )}
    </div>
  );
}
