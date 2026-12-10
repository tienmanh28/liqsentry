import type { ActivityEntry } from '../../app/executor.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { CopyValue } from '../../components/CopyValue.tsx';
import { Term } from '../../components/Term.tsx';
import { Badge } from '../../components/ui.tsx';
import { activityKindKey, activityStateKey } from './riskText.ts';

const TONE = (state: ActivityEntry['state']) => (state === 'CONFIRMED' ? 'ok' : state === 'UNKNOWN' ? 'warn' : 'bad');

/**
 * Session activity. Easy: plain status text, operation type, shortened hash with copy. Expert adds the
 * raw state code, the executor summary and gas. Below 480 px each row is stacked (CSS, data-label).
 */
export function ActivityTable({ activity, chainId }: { activity: readonly ActivityEntry[]; chainId: number }) {
  const { mode, t } = usePrefs();
  const easy = mode === 'easy';
  const col = { op: t('act.col.op'), status: t('act.col.status'), block: t('act.col.block'), gas: t('act.col.gas'), hash: t('act.col.hash') };
  return (
    <>
      <p className="fine">{t('act.intro', { chain: chainId })}</p>
      {activity.length === 0 ? (
        <div className="empty" data-testid="no-activity">
          <p>
            <strong>{t('act.empty')}</strong>
          </p>
          <p className="fine">
            <Term k="tx-hash" /> · <Term k="receipt" /> — {t('act.empty.help')}
          </p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table table-stack" data-testid="activity-table">
            <thead>
              <tr>
                <th>{col.op}</th>
                <th>{col.status}</th>
                <th>{col.block}</th>
                {!easy && (
                  <th>
                    <Term k="gas">{col.gas}</Term>
                  </th>
                )}
                <th>{col.hash}</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((a) => (
                <tr key={a.id} data-testid="activity-row" data-state={a.state}>
                  <td data-label={col.op}>
                    {a.operation}
                    <div className="fine">{easy ? t(activityKindKey(a.kind)) : a.summary}</div>
                    {a.failure !== undefined && <div className="err">{a.failure}</div>}
                  </td>
                  <td data-label={col.status}>
                    <Badge tone={TONE(a.state)}>{easy ? t(activityStateKey(a.state)) : a.state}</Badge>
                  </td>
                  <td data-label={col.block} className="mono">
                    {a.blockNumber?.toString() ?? '—'}
                  </td>
                  {!easy && (
                    <td data-label={col.gas} className="mono">
                      {a.gasUsed?.toString() ?? '—'}
                    </td>
                  )}
                  <td data-label={col.hash}>{a.hash === undefined ? '—' : <CopyValue value={a.hash} what="tx hash" testId={`activity-hash-${a.id}`} head={10} tail={6} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
