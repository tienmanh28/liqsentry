import type { RiskFlag } from '../../../../packages/sdk/src/index.ts';
import type { Shared } from '../App.tsx';
import type { ActivityEntry } from '../app/executor.ts';
import { Badge, Card } from './ui.tsx';

/** Asset-impacting risks first; then the rest by severity. */
const PRIORITY: readonly RiskFlag['code'][] = [
  'BROAD_OPERATOR_APPROVAL',
  'TOKEN_APPROVAL_ACTIVE',
  'RECIPIENT_REQUIRES_CONFIRMATION',
  'POSITION_CONTEXT_STALE',
  'QUOTE_STALE',
  'INCOMPLETE_INDEXING',
  'OUT_OF_RANGE',
];

const NAME: Readonly<Record<RiskFlag['code'], string>> = {
  OUT_OF_RANGE: 'Position out of range',
  BROAD_OPERATOR_APPROVAL: 'Operator controls all your LP NFTs',
  TOKEN_APPROVAL_ACTIVE: 'Another address can manage this LP NFT',
  POSITION_CONTEXT_STALE: 'Position data is stale',
  QUOTE_STALE: 'Swap quote is stale',
  RECIPIENT_REQUIRES_CONFIRMATION: 'Funds go to a different recipient',
  UNKNOWN_OPERATOR_HISTORY: 'Operator history unknown',
  INCOMPLETE_INDEXING: 'Event scan incomplete',
  FEE_ESTIMATE_ONLY: 'Fees are a point-in-time estimate',
  SUBSCRIBER_PRESENT: 'Position has a subscriber contract',
  NFT_RETURNED_TO_PREVIOUS_OWNER: 'NFT came back to a previous owner',
};

const rank = (f: RiskFlag) => {
  const i = PRIORITY.indexOf(f.code);
  return i === -1 ? PRIORITY.length + (f.severity === 'HIGH' ? 0 : f.severity === 'WARNING' ? 1 : 2) : i;
};

export function RiskActivityView({ s, activity, sessionFlags }: { s: Shared; activity: readonly ActivityEntry[]; sessionFlags: Readonly<Record<string, readonly RiskFlag[]>> }) {
  const flags = Object.entries(sessionFlags)
    .flatMap(([source, fs]) => fs.map((f) => ({ source, f })))
    .sort((a, b) => rank(a.f) - rank(b.f));
  return (
    <div className="grid grid-2">
      <Card title="Risk signals" testId="risk-card">
        <p className="fine">
          Facts read from the chain and the SDK, with their source and block. They describe what an address CAN do or what data is missing — not proof of an attack, and not a contract-level guarantee. There is deliberately no aggregate score.
        </p>
        {flags.length === 0 && <p className="muted" data-testid="no-flags">No signal yet. Open the Liquidity tab or get a quote to evaluate.</p>}
        {flags.map(({ source, f }, i) => (
          <article key={`${source}-${f.code}-${i}`} className="flag" data-testid={`flag-${f.code}`}>
            <div className="pos-head">
              <strong>{NAME[f.code]}</strong>
              <Badge tone={f.severity === 'HIGH' ? 'bad' : f.severity === 'WARNING' ? 'warn' : 'info'}>{f.severity}</Badge>
            </div>
            <div className="fine">{f.condition}</div>
            <div className="kv">
              <span>Source</span>
              <span>{f.source}</span>
              <span>Block</span>
              <span className="mono">{f.blockNumber.toString()}</span>
              <span>Confidence</span>
              <span>{f.confidence}</span>
              <span>Suggested action</span>
              <span>{f.action}</span>
            </div>
          </article>
        ))}
      </Card>
      <Card title="Activity (this session)" testId="activity-card">
        <p className="fine">
          Only transactions sent from this browser session are listed. Full history is not indexed by this MVP. Chain {s.cfg.chainId}.
        </p>
        {activity.length === 0 && <p className="muted">No transaction yet.</p>}
        <div className="table-wrap">
          <table className="table" data-testid="activity-table">
            <thead>
              <tr>
                <th>Operation</th>
                <th>Status</th>
                <th>Block</th>
                <th>Gas</th>
                <th>Hash</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((a) => (
                <tr key={a.id} data-testid="activity-row" data-state={a.state}>
                  <td>
                    {a.operation}
                    <div className="fine">{a.summary}</div>
                    {a.failure !== undefined && <div className="err">{a.failure}</div>}
                  </td>
                  <td>
                    <Badge tone={a.state === 'CONFIRMED' ? 'ok' : a.state === 'UNKNOWN' ? 'warn' : 'bad'}>{a.state}</Badge>
                  </td>
                  <td className="mono">{a.blockNumber?.toString() ?? '—'}</td>
                  <td className="mono">{a.gasUsed?.toString() ?? '—'}</td>
                  <td className="mono">{a.hash === undefined ? '—' : `${a.hash.slice(0, 10)}…`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
