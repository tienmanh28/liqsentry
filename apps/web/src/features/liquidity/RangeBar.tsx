import { fmtApprox, rangeBarModel, tickToPrice } from '../../app/lpView.ts';
import { Fold } from '../../components/Fold.tsx';
import { usePrefs } from '../../i18n/PrefsContext.tsx';

/**
 * Price axis with the position's range (shaded) and the current price (vertical line), drawn with
 * plain CSS. Prices are approximate (derived from ticks) and only label the picture; the colours are
 * neutral (no "good/bad" colour for in/out of range).
 */
export function RangeBar(props: {
  tick: number;
  tickLower: number;
  tickUpper: number;
  decimals0: number;
  decimals1: number;
  base: string;
  quote: string;
  testId?: string;
}) {
  const { mode, t } = usePrefs();
  const m = rangeBarModel(props.tick, props.tickLower, props.tickUpper);
  const price = (tick: number) => fmtApprox(tickToPrice(tick, props.decimals0, props.decimals1));
  const lower = price(props.tickLower);
  const upper = price(props.tickUpper);
  const current = price(props.tick);
  const unit = `${props.quote}/${props.base}`;
  const side = t(m.side === 'inside' ? 'range.side.inside' : m.side === 'below' ? 'range.side.below' : 'range.side.above');
  return (
    <div className="rangebar-wrap" data-testid={props.testId} data-side={m.side}>
      <div className="rangebar" role="img" aria-label={t('range.bar.aria', { lower, upper, unit, current, side })}>
        <span className="rangebar-axis" />
        <span className="rangebar-band" style={{ left: `${m.lowerPct}%`, width: `${Math.max(0.5, m.upperPct - m.lowerPct)}%` }} />
        <span className="rangebar-now" style={{ left: `calc(${m.currentPct}% - 1px)` }} />
      </div>
      <div className="rangebar-labels">
        <span>≈ {lower}</span>
        <span className="rangebar-current">{t('range.bar.now', { current, side })}</span>
        <span>
          ≈ {upper} {unit}
        </span>
      </div>
      {mode === 'easy' && (
        <Fold title={t('fold.rangeHelp')} testId={props.testId === undefined ? undefined : `${props.testId}-help`}>
          <p className="fine">{t('range.bar.easy')}</p>
        </Fold>
      )}
    </div>
  );
}
