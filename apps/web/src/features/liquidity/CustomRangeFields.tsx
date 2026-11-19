import { priceLabel, type CustomRangeState } from './useCustomRange.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { rangeWarnings, type RangeWarning } from '../../lib/ticks.ts';
import type { StringKey } from '../../i18n/strings.ts';

type Props = { range: CustomRangeState; spacing: number; d0: number; d1: number; unit: string; currentTick: number | undefined };

/** Inputs, errors, before/after rounding and warnings for the custom range. Display only. */
export function CustomRangeFields({ range, spacing, d0, d1, unit, currentTick }: Props) {
  const { mode, t } = usePrefs();
  const easy = mode === 'easy';
  const r = range.result;
  const price = range.input === 'price';
  const warns: RangeWarning[] = r.ok ? rangeWarnings(r.tickLower, r.tickUpper, spacing, currentTick) : [];
  const showErr = r.ok || r.error.code !== 'EMPTY' || range.lower !== '' || range.upper !== '';
  const px = (n: number) => priceLabel(Math.round(n), d0, d1);
  return (
    <div className="custom-range" data-testid="custom-range">
      <p className="fine">{t(easy ? 'range.custom.help.easy' : 'range.custom.help.expert', { unit, spacing })}</p>
      <label className="field">
        {price ? t('range.in.priceLow', { unit }) : t('range.in.tickLower')}
        <input inputMode={price ? 'decimal' : 'numeric'} value={range.lower} onChange={(e) => range.setLower(e.target.value)} data-testid="custom-lower" aria-invalid={!r.ok && showErr} />
      </label>
      <label className="field">
        {price ? t('range.in.priceHigh', { unit }) : t('range.in.tickUpper')}
        <input inputMode={price ? 'decimal' : 'numeric'} value={range.upper} onChange={(e) => range.setUpper(e.target.value)} data-testid="custom-upper" aria-invalid={!r.ok && showErr} />
      </label>
      {!r.ok && showErr && (
        <div className="err" role="alert" data-testid="custom-range-error" data-code={r.error.code}>
          {t(`range.err.${r.error.code}` as StringKey, { spacing: r.error.spacing, min: r.error.min, max: r.error.max })}
        </div>
      )}
      {r.ok && (
        <div className="kv" data-testid="custom-range-shown">
          <span>{t('range.shown.typed')}</span>
          <span className="mono" data-testid="custom-typed">
            {price
              ? t('range.shown.typedValue', { lower: r.requestedLower.toFixed(2), upper: r.requestedUpper.toFixed(2), pl: range.lower.trim(), pu: range.upper.trim(), unit })
              : t('range.shown.value', { lower: r.requestedLower, upper: r.requestedUpper, pl: px(r.requestedLower), pu: px(r.requestedUpper), unit })}
          </span>
          <span>{t('range.shown.used')}</span>
          <span className="mono" data-testid="custom-used">
            {t('range.shown.value', { lower: r.tickLower, upper: r.tickUpper, pl: px(r.tickLower), pu: px(r.tickUpper), unit })}
          </span>
        </div>
      )}
      {r.ok && (
        <p className="fine" data-testid="custom-rounding">
          {r.rounded ? t('range.shown.rounded', { spacing }) : t('range.shown.exact')}
        </p>
      )}
      {warns.map((w) => (
        <div key={w} className="banner banner-warn" role="note" data-testid={`custom-warn-${w}`}>
          {t(`range.warn.${w}` as StringKey)}
          {easy && <> {t(`range.warn.easy.${w}` as StringKey, {})}</>}
        </div>
      ))}
    </div>
  );
}
