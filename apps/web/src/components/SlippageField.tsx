import { usePrefs } from '../i18n/PrefsContext.tsx';
import { Fold } from './Fold.tsx';
import { Term } from './Term.tsx';
import { SLIPPAGE_DEFAULT, type Slippage } from '../lib/slippage.ts';

/**
 * One slippage input for Swap and Liquidity (R-08): the same parser result, the same error / warning / reset behaviour.
 * Only the strings that name the page's floor or purpose and the test ids differ by `scope`.
 */
const SCOPE = {
  lp: { label: 'lp.slip.label', help: 'lp.slip.help', low: 'lp.slip.err.TOO_LOW', blocked: 'lp.slip.blocked', input: 'lp-slippage', id: 'lp-slippage' },
  swap: { label: 'swap.slippage', help: 'swap.slip.help', low: 'swap.slip.err.TOO_LOW', blocked: 'swap.slip.blocked', input: 'slippage', id: 'swap-slippage' },
} as const;

export function SlippageField({ text, onText, slip, scope = 'lp' }: { text: string; onText: (v: string) => void; slip: Slippage; scope?: keyof typeof SCOPE }) {
  const { mode, t } = usePrefs();
  const k = SCOPE[scope];
  const errKey = !slip.ok && slip.error === 'TOO_LOW' ? k.low : !slip.ok ? (`lp.slip.err.${slip.error}` as const) : undefined;
  return (
    <div className="field" data-testid={`${k.id}-box`}>
      <label>
        <Term k="slippage">{t(k.label)}</Term>
        <input inputMode="decimal" value={text} onChange={(e) => onText(e.target.value)} aria-invalid={!slip.ok} data-testid={k.input} />
      </label>
      {mode === 'easy' && (
        <Fold title={t('fold.slipHelp')} testId={`${k.id}-help`}>
          <p className="fine">{t(k.help)}</p>
        </Fold>
      )}
      {errKey !== undefined && (
        <div className="err" role="alert" data-testid={`${k.id}-error`}>
          {t(errKey)} {t(k.blocked)}{' '}
          <button type="button" className="btn-ghost" onClick={() => onText(SLIPPAGE_DEFAULT)} data-testid={`${k.id}-reset`}>
            {t('lp.slip.reset')}
          </button>
        </div>
      )}
      {slip.ok && slip.high && (
        <p className="hint" role="note" data-testid={`${k.id}-warn`}>
          {t('lp.slip.warn')}
        </p>
      )}
    </div>
  );
}
