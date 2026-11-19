import { zeroAddress } from 'viem';
import { tokenOf, type PoolConfig, type RuntimeConfig } from '../../config/runtime.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Card, Row, short } from '../../components/ui.tsx';
import { Term } from '../../components/Term.tsx';
import { feePercent } from '../../lib/format.ts';

export function PoolInfo({ cfg, pool }: { cfg: RuntimeConfig; pool: PoolConfig }) {
  const { mode, t } = usePrefs();
  const c0 = tokenOf(cfg, pool.key.currency0);
  const c1 = tokenOf(cfg, pool.key.currency1);
  const hooked = pool.key.hooks !== zeroAddress;
  return (
    <Card title={t('pool.title')} testId="pool-info">
      <Row label={t('pool.pair')}>
        {c0.symbol} / {c1.symbol}
      </Row>
      <Row label={t('pool.fee')}>
        {feePercent(pool.key.fee) ?? t('pool.dynamicFee')} · <Term k="fee-tier" />
      </Row>
      <Row label={t('pool.tickSpacing')}>
        {pool.key.tickSpacing} · <Term k="tick-range" />
      </Row>
      <Row label={t('pool.hooks')} testId="pool-hooks">
        {hooked ? <span className="mono">{short(pool.key.hooks)}</span> : t('pool.noHook')}
      </Row>
      {mode === 'expert' && (
        <div className="kv" data-testid="pool-raw">
          <span>currency0</span>
          <span className="mono">{pool.key.currency0}</span>
          <span>currency1</span>
          <span className="mono">{pool.key.currency1}</span>
          <span>hooks</span>
          <span className="mono">{pool.key.hooks}</span>
        </div>
      )}
      {mode === 'easy' && <p className="fine">{t('pool.easyNote')}</p>}
    </Card>
  );
}
