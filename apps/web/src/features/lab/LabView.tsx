import { usePrefs } from '../../i18n/PrefsContext.tsx';
import type { StringKey } from '../../i18n/strings.ts';
import { Badge, Card } from '../../components/ui.tsx';
import { KNOWN_LIMITS, type Snapshot } from '../../lib/lab/snapshot.ts';
import { ScenarioCard } from './ScenarioCard.tsx';
import { useSnapshot } from './useSnapshot.ts';

const LIMIT_TEXT: Readonly<Record<(typeof KNOWN_LIMITS)[number]['ref'], StringKey>> = {
  'TH-024': 'lab.limit.TH-024', 'TH-049': 'lab.limit.TH-049', 'ADV-P4-02b': 'lab.limit.ADV-P4-02b',
};

function Header({ snap }: { snap: Snapshot }) {
  const { t, mode } = usePrefs();
  const m = snap.meta;
  const passed = snap.summary.verdict === 'PASS';
  return (
    <Card title={t('lab.title')} testId="lab-header">
      <p className="fine" data-testid="lab-intro">{t('lab.intro')}</p>
      <p>
        <Badge tone={passed ? 'ok' : 'bad'} testId="lab-summary">
          {passed ? t('lab.summary', { pass: snap.summary.pass, total: snap.summary.total }) : t('lab.summary.fail', { fail: snap.summary.fail, total: snap.summary.total })}
        </Badge>
      </p>
      <div className="banner banner-warn" role="note" data-testid="lab-valid-for">
        {t('lab.validFor', { m: m.validFor.maxDeviationBps })}
      </div>
      <p className="fine" data-testid="lab-not-proof">{t('lab.notProof')}</p>
      <p className="fine" data-testid="lab-raw-note">{t('lab.rawNote')}</p>
      <ul className="plain fine" data-testid="lab-meta">
        <li>{t('lab.meta.commit', { v: m.commit })}</li>
        <li>{t('lab.meta.runAt', { v: m.runAt })}</li>
        <li>{t('lab.meta.chain', { v: m.chainId })}</li>
        <li>{t('lab.meta.config', { m: m.validFor.maxDeviationBps, age: m.config.maxAgeSeconds, ts: m.config.tickSpacing, tiers: m.config.hookFeeTiersPips.join(', ') })}</li>
        {mode === 'expert' && <li>{t('lab.meta.tools', { v: Object.values(m.tools).join(' · ') })}</li>}
      </ul>
      {mode === 'expert' && <p className="fine mono" data-testid="lab-refresh">{t('lab.refresh')}</p>}
    </Card>
  );
}

/** /lab: the 11 scenarios of the Security Lab from ONE sanitized snapshot. A TEST verdict on one local fixture, never a safety claim. */
export function LabView() {
  const { t, mode } = usePrefs();
  const { state, retry } = useSnapshot();
  return (
    <div className="stack lab" data-testid="lab-view" data-view={mode}>
      {state.status === 'loading' && <p className="fine" role="status" data-testid="lab-loading">{t('lab.loading')}</p>}
      {state.status === 'error' && (
        <div className="banner banner-bad" role="alert" data-testid="lab-error">
          <p>{t('lab.error', { error: state.reason })}</p>
          <button type="button" className="btn" onClick={retry} data-testid="lab-retry">{t('lab.retry')}</button>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          <Header snap={state.snapshot} />
          <Card title={t('lab.limits.title')} testId="lab-limits">
            <p className="fine">{t('lab.limits.intro')}</p>
            <ul className="plain" data-testid="lab-known-limits">
              {KNOWN_LIMITS.map((k) => (
                <li key={k.ref} className="banner banner-warn" data-testid={`limit-${k.ref}`} data-scenario={k.scenario}>
                  {t(LIMIT_TEXT[k.ref])}
                </li>
              ))}
            </ul>
          </Card>
          {state.snapshot.scenarios.map((s) => (
            <ScenarioCard key={s.id} s={s} />
          ))}
        </>
      )}
    </div>
  );
}
