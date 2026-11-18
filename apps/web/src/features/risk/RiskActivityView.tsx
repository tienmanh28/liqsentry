import type { RiskFlag } from '../../../../../packages/sdk/src/index.ts';
import type { Shared } from '../../App.tsx';
import type { ActivityEntry } from '../../app/executor.ts';
import { sortSignals } from '../../app/riskSignals.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Term } from '../../components/Term.tsx';
import { Card } from '../../components/ui.tsx';
import { ActivityTable } from './ActivityTable.tsx';
import { SignalCard } from './SignalCard.tsx';

/**
 * Risk & Activity page (Master Spec §3.M). Signals are facts read from the chain/SDK with source and
 * block — not proof of an attack, and deliberately no aggregate score. Both modes show every signal.
 */
export function RiskActivityView({ s, activity, sessionFlags }: { s: Shared; activity: readonly ActivityEntry[]; sessionFlags: Readonly<Record<string, readonly RiskFlag[]>> }) {
  const { mode, t } = usePrefs();
  const signals = sortSignals(sessionFlags);
  return (
    <div className="grid grid-2" data-testid="risk-layout" data-view={mode}>
      <Card title={t('risk.title')} testId="risk-card">
        <p className="fine" data-testid="risk-intro">
          <Term k="risk-signal" /> — {t('risk.intro')}
        </p>
        {mode === 'easy' && <p className="fine">{t('risk.easyIntro')}</p>}
        {signals.length === 0 && (
          <div className="empty" data-testid="no-flags">
            <p>
              <strong>{t('risk.empty')}</strong>
            </p>
            <p className="fine">{t('risk.empty.help')}</p>
          </div>
        )}
        {signals.map(({ source, f }, i) => (
          <SignalCard key={`${source}-${f.code}-${i}`} source={source} f={f} />
        ))}
      </Card>
      <Card title={t('act.title')} testId="activity-card">
        <ActivityTable activity={activity} chainId={s.cfg.chainId} />
      </Card>
    </div>
  );
}
