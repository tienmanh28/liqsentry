import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Badge } from '../../components/ui.tsx';
import type { Scenario, Value } from '../../lib/lab/snapshot.ts';

/** a check value as text, exactly as recorded (a list stays a list); never reformatted into another unit */
export const valueText = (v: Value): string => (Array.isArray(v) ? v.map(String).join(', ') : String(v));
const isRaw = (name: string) => /RawMUsdc|rawMUsdc/.test(name);

/** one scenario: expected vs actual per check, receipts without hashes, measurements and the limits of the measurement */
export function ScenarioCard({ s }: { s: Scenario }) {
  const { t, mode } = usePrefs();
  const pass = s.verdict === 'PASS';
  const measures = Object.entries(s.measurements);
  const c = { check: t('lab.col.check'), expected: t('lab.col.expected'), actual: t('lab.col.actual'), result: t('lab.col.result') };
  return (
    <section className="card scenario" data-testid={`scenario-${s.id}`} data-verdict={s.verdict} aria-labelledby={`h-${s.id}`}>
      <header className="card-head">
        <h3 id={`h-${s.id}`}>
          {s.id} · {s.title}
        </h3>
        <Badge tone={pass ? 'ok' : 'bad'} testId={`verdict-${s.id}`}>
          {pass ? t('lab.result.pass') : t('lab.result.fail')}
        </Badge>
      </header>
      <p className="fine">{t('lab.scenario.refs', { v: s.refs.join(', ') })}</p>
      <p>{s.description}</p>
      <h4>{t('lab.scenario.checks')}</h4>
      <div className="table-wrap">
        <table className="table table-stack" data-testid={`checks-${s.id}`}>
          <thead>
            <tr>
              <th>{c.check}</th>
              <th>{c.expected}</th>
              <th>{c.actual}</th>
              <th>{c.result}</th>
            </tr>
          </thead>
          <tbody>
            {s.checks.map((k, i) => (
              <tr key={i} data-testid="check-row" data-ok={String(k.ok)}>
                <td data-label={c.check}>{k.name}</td>
                <td data-label={c.expected} className="mono">{valueText(k.expected)}</td>
                <td data-label={c.actual} className="mono">{valueText(k.actual)}</td>
                <td data-label={c.result}>
                  <Badge tone={k.ok ? 'ok' : 'bad'}>{k.ok ? t('lab.result.pass') : t('lab.result.fail')}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mode === 'expert' && s.receipts.length > 0 && (
        <>
          <h4>{t('lab.scenario.receipts')}</h4>
          <ul className="plain" data-testid={`receipts-${s.id}`}>
            {s.receipts.map((r, i) => (
              <li key={i} className="mono">
                {t('lab.scenario.receiptLine', { label: r.label, status: r.status, block: r.block })}
              </li>
            ))}
          </ul>
        </>
      )}
      {measures.length > 0 && (
        <>
          <h4>{t('lab.scenario.measurements')}</h4>
          <dl className="kv mono" data-testid={`measurements-${s.id}`}>
            {measures.map(([k, v]) => (
              <div key={k} className="kv-pair" data-raw={isRaw(k) ? 'true' : undefined}>
                <dt>{k}</dt>
                <dd>{String(v)}{isRaw(k) ? ` (${t('idx.raw')})` : ''}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <h4>{t('lab.scenario.limits')}</h4>
      <ul className="plain" data-testid={`limits-${s.id}`}>
        {s.limits.map((l, i) => (
          <li key={i} className="fine">{l}</li>
        ))}
      </ul>
    </section>
  );
}
