import { zeroAddress } from 'viem';
import type { PoolConfig } from '../../config/runtime.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Badge, Card } from '../../components/ui.tsx';
import { Term } from '../../components/Term.tsx';

/** Placeholder only: the devstack pools have no hook, so nothing about TradeGuard is shown or simulated. */
export function GuardPanel({ pool }: { pool: PoolConfig }) {
  const { mode, t } = usePrefs();
  const hooked = pool.key.hooks !== zeroAddress;
  return (
    <Card title={t('guard.title')} aside={<Badge tone="muted">—</Badge>} testId="guard-panel">
      <p data-testid="guard-status">{hooked ? t('guard.notWired') : t('guard.notAvailable')}</p>
      <p className="fine">{t('guard.noData')}</p>
      {mode === 'easy' && (
        <p className="fine">
          <Term k="tradeguard" /> · <Term k="oracle" /> · <Term k="deviation" /> — {t('guard.easyNote')}
        </p>
      )}
    </Card>
  );
}
