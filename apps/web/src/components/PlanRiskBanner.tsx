import { useEffect, useState } from 'react';
import { usePrefs } from '../i18n/PrefsContext.tsx';
import { explainPlanWarning, type PlanRisk } from '../lib/planRisk.ts';

/**
 * R-10: the SDK risk level and warnings of the operation about to be sent. LOW without warnings shows nothing.
 * HIGH adds a confirmation box; the page keeps its send button locked until it is ticked for THIS risk (`risk.key`).
 * Both display modes show the same level, warnings and box; Expert adds the SDK's own text.
 */
export function PlanRiskBanner({ risk, ack, onAck, testId }: { risk: PlanRisk | undefined; ack: string | undefined; onAck: (key: string | undefined) => void; testId: string }) {
  const { mode, lang, t } = usePrefs();
  if (risk === undefined || (risk.level === 'LOW' && risk.warnings.length === 0)) return null;
  const high = risk.level === 'HIGH';
  return (
    <div className={`banner ${high ? 'banner-bad' : 'banner-warn'} plan-risk`} role={high ? 'alert' : 'note'} data-testid={testId} data-level={risk.level}>
      <strong>{t(`plan.risk.title.${risk.level}`)}</strong>
      {high && <p className="fine">{t('plan.risk.body.HIGH')}</p>}
      {risk.warnings.length > 0 && (
        <ul className="plan-risk-list">
          {risk.warnings.map((w) => (
            <li key={w} data-testid={`${testId}-warning`}>
              {explainPlanWarning(lang, w)}
            </li>
          ))}
        </ul>
      )}
      {mode === 'expert' && (
        <div className="fine mono" data-testid={`${testId}-raw`}>
          <p>{t('plan.risk.level', { level: risk.level })}</p>
          {risk.warnings.length > 0 && <p>{t('plan.risk.raw')}</p>}
          {risk.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}
      {high && (
        <label className="plan-risk-ack">
          <input type="checkbox" checked={ack === risk.key} onChange={(e) => onAck(e.target.checked ? risk.key : undefined)} data-testid={`${testId}-ack`} />
          <span>{t('plan.risk.ack')}</span>
        </label>
      )}
    </div>
  );
}

/** A confirmation that is dropped whenever one of `resetDeps` changes (another amount, pool, quote...). */
export function useRiskAck(resetDeps: readonly unknown[]) {
  const [ack, setAck] = useState<string | undefined>();
  useEffect(() => setAck(undefined), resetDeps); // eslint-disable-line react-hooks/exhaustive-deps
  return [ack, setAck] as const;
}

/** True when the send button must stay locked: a HIGH risk the user has not confirmed. */
export const riskLocked = (risk: PlanRisk | undefined, ack: string | undefined): boolean => risk?.level === 'HIGH' && ack !== risk.key;
