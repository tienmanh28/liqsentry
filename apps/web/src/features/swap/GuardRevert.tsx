import type { HookRevert } from '../../lib/tradeguardErrors.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { clipMiddle } from '../../components/ui.tsx';

/** The revert behind a non-ALLOWED verdict: exact error name; Expert adds selector and raw data. */
export function GuardRevert({ revert }: { revert: HookRevert }) {
  const { mode, t } = usePrefs();
  return (
    <div className="guard-revert" data-testid="guard-revert" data-error={revert.name ?? 'UNKNOWN'} data-selector={revert.selector}>
      <p>
        <strong className="mono">{revert.name ?? t('guard.err.unknownName')}</strong>
      </p>
      {mode === 'expert' && (
        <div className="kv" data-testid="guard-revert-raw">
          <span>selector</span>
          <span className="mono">{revert.selector}</span>
          <span>data</span>
          <span className="mono" title={revert.data}>
            {clipMiddle(revert.data)}
          </span>
        </div>
      )}
    </div>
  );
}
