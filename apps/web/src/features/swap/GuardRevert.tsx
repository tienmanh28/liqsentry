import type { HookRevert } from '../../lib/tradeguardErrors.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { CopyValue } from '../../components/CopyValue.tsx';

/**
 * A TradeGuard-pool revert in plain words (P5 Phase 2, Gate 3): the message is looked up by the EXACT
 * decoded error name. Expert adds name, selector, arguments and raw data. An unknown selector gets a
 * generic message and its raw data in both modes (nothing is guessed). Display only.
 */
export function GuardRevert({ revert, testId = 'guard-revert' }: { revert: HookRevert; testId?: string }) {
  const { mode, t } = usePrefs();
  const known = revert.name !== undefined;
  return (
    <div className="guard-revert" data-testid={testId} data-error={revert.name ?? 'UNKNOWN'} data-selector={revert.selector}>
      <p data-testid={`${testId}-msg`}>
        {revert.name !== undefined ? t(`guard.err.${revert.name}`) : t('guard.err.unknown', { selector: revert.selector })}
      </p>
      {(mode === 'expert' || !known) && (
        <div className="kv" data-testid={`${testId}-raw`}>
          {known && (
            <>
              <span>error</span>
              <span className="mono">{revert.name}</span>
            </>
          )}
          <span>selector</span>
          <span className="mono">{revert.selector}</span>
          {known && revert.args.length > 0 && (
            <>
              <span>args</span>
              <span className="mono">{revert.args.map((a) => String(a)).join(', ')}</span>
            </>
          )}
          <span>data</span>
          <CopyValue value={revert.data} what="revert data" testId={`${testId}-data`} />
        </div>
      )}
    </div>
  );
}
