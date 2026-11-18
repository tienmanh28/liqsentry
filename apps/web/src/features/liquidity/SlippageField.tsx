import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Fold } from '../../components/Fold.tsx';
import { Term } from '../../components/Term.tsx';
import { LP_SLIPPAGE_DEFAULT, type LpSlippage } from '../../lib/slippage.ts';

/** One slippage input for the whole Liquidity page (mint, increase, decrease, burn). */
export function SlippageField({ text, onText, slip }: { text: string; onText: (v: string) => void; slip: LpSlippage }) {
  const { mode, t } = usePrefs();
  return (
    <div className="field" data-testid="lp-slippage-box">
      <label>
        <Term k="slippage">{t('lp.slip.label')}</Term>
        <input inputMode="decimal" value={text} onChange={(e) => onText(e.target.value)} aria-invalid={!slip.ok} data-testid="lp-slippage" />
      </label>
      {mode === 'easy' && (
        <Fold title={t('fold.slipHelp')} testId="lp-slippage-help">
          <p className="fine">{t('lp.slip.help')}</p>
        </Fold>
      )}
      {!slip.ok && (
        <div className="err" role="alert" data-testid="lp-slippage-error">
          {t(`lp.slip.err.${slip.error}` as 'lp.slip.err.FORMAT')} {t('lp.slip.blocked')}{' '}
          <button type="button" className="btn-ghost" onClick={() => onText(LP_SLIPPAGE_DEFAULT)} data-testid="lp-slippage-reset">
            {t('lp.slip.reset')}
          </button>
        </div>
      )}
      {slip.ok && slip.high && (
        <p className="hint" role="note" data-testid="lp-slippage-warn">
          {t('lp.slip.warn')}
        </p>
      )}
    </div>
  );
}
