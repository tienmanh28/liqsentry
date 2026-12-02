import { Component, Suspense, lazy, type ReactNode } from 'react';
import { usePrefs } from '../i18n/PrefsContext.tsx';

/**
 * P7-1 gate 2: every page except Swap (the first one) is a separate chunk, loaded when its tab opens. Display only: a page's
 * code, requests and checks are the same as before; only WHEN its code arrives changes. `makeRouteViews` is called again after a
 * failed load (Retry), so the import runs again instead of React reusing the failed promise.
 */
export const ROUTE_LOADERS = {
  positions: () => import('../features/liquidity/PositionsView.tsx').then((m) => ({ default: m.PositionsView })),
  risk: () => import('../features/risk/RiskActivityView.tsx').then((m) => ({ default: m.RiskActivityView })),
  activity: () => import('../features/activity/ActivityView.tsx').then((m) => ({ default: m.ActivityView })),
  lab: () => import('../features/lab/LabView.tsx').then((m) => ({ default: m.LabView })),
} as const;

export const makeRouteViews = () => ({
  PositionsView: lazy(ROUTE_LOADERS.positions),
  RiskActivityView: lazy(ROUTE_LOADERS.risk),
  ActivityView: lazy(ROUTE_LOADERS.activity),
  LabView: lazy(ROUTE_LOADERS.lab),
});

function ChunkLoading() {
  const { t } = usePrefs();
  return (
    <div className="card chunk-msg" data-testid="chunk-loading" role="status" aria-live="polite">
      {t('chunk.loading')}
    </div>
  );
}

function ChunkError({ onRetry }: { onRetry: () => void }) {
  const { t } = usePrefs();
  return (
    <div className="banner banner-bad chunk-msg" data-testid="chunk-error" role="alert">
      <p>{t('chunk.error')}</p>
      <button className="btn" onClick={onRetry} data-testid="chunk-retry">
        {t('chunk.retry')}
      </button>{' '}
      <button className="btn-ghost" onClick={() => window.location.reload()} data-testid="chunk-reload">
        {t('chunk.reload')}
      </button>
    </div>
  );
}

type BoundaryProps = { children: ReactNode; onRetry: () => void };

/** catches a failed chunk load (rejected dynamic import) of the page below it; other pages keep working */
class ChunkBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? <ChunkError onRetry={this.props.onRetry} /> : this.props.children;
  }
}

/** a lazily loaded page: clear loading text while its chunk arrives, and a VI/EN error with Retry / Reload if it cannot be loaded */
export function RoutePage({ children, onRetry }: BoundaryProps) {
  return (
    <ChunkBoundary onRetry={onRetry}>
      <Suspense fallback={<ChunkLoading />}>{children}</Suspense>
    </ChunkBoundary>
  );
}
