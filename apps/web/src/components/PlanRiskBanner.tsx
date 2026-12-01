import { useMemo, useState } from 'react';
import { usePrefs } from '../i18n/PrefsContext.tsx';
import { explainPlanWarning, planRiskOf, riskAckFor, riskAtClick, riskConfirmIn, type PlanRisk, type RiskConfirm, type RiskScope, type RiskSend, type RiskSteps } from '../lib/planRisk.ts';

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

/**
 * R2-01: the ONE confirmation helper of Swap, Mint and the LP rows. `scope` = what the user sees (preview plans, account,
 * refresh key, page inputs incl. the quote); the state is read through riskConfirmIn on every render, so a new preview,
 * quote or account drops the confirmation and the plan awaiting it in that very render (no effect, no stale frame).
 * `risk` is the plan rebuilt at click time awaiting confirmation, else the preview's; `check` runs at click time with the
 * rebuilt plan and returns what may go to the wallet (with its `riskAck`), or undefined (held, shown for confirmation).
 */
export function useRiskConfirm(scope: RiskScope) {
  const [raw, setRaw] = useState<RiskConfirm | undefined>();
  const c = riskConfirmIn(raw, scope);
  const shown = useMemo(() => (scope.preview === undefined ? undefined : planRiskOf(scope.preview)), [scope.preview]);
  const risk = c.pending?.risk ?? shown;
  return {
    risk,
    ack: c.ack,
    locked: riskLocked(risk, c.ack),
    onAck: (key: string | undefined) => setRaw(riskAckFor(c, key)),
    check: (rebuilt: RiskSteps): RiskSend | undefined => {
      const r = riskAtClick(c, rebuilt);
      setRaw(r.next);
      return r.send;
    },
  };
}

/** True when the send button must stay locked: a HIGH risk the user has not confirmed. */
export const riskLocked = (risk: PlanRisk | undefined, ack: string | undefined): boolean => risk?.level === 'HIGH' && ack !== risk.key;
