import { formatUnits } from 'viem';
import type { ReactNode } from 'react';
import type { TxSnapshot } from '../app/txMachine.ts';

/** Exact base-unit -> decimal display (string math via viem), trimmed to `max` fraction digits (rounded DOWN). */
export function fmt(value: bigint, decimals: number, max = 6): string {
  const s = formatUnits(value, decimals);
  const [i, f = ''] = s.split('.');
  const frac = f.slice(0, max).replace(/0+$/, '');
  return frac === '' ? (i ?? '0') : `${i}.${frac}`;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function Card(props: { title?: string; aside?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className="card" data-testid={props.testId}>
      {props.title !== undefined && (
        <header className="card-head">
          <h2>{props.title}</h2>
          {props.aside}
        </header>
      )}
      {props.children}
    </section>
  );
}

export function Badge(props: { tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted'; children: ReactNode; testId?: string }) {
  return (
    <span className={`badge badge-${props.tone}`} data-testid={props.testId}>
      {props.children}
    </span>
  );
}

export function Row(props: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="row">
      <span className="row-label">{props.label}</span>
      <span className="row-value" data-testid={props.testId}>
        {props.children}
      </span>
    </div>
  );
}

const TX_TEXT: Readonly<Record<TxSnapshot['state'], { tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted'; text: string }>> = {
  IDLE: { tone: 'muted', text: 'Ready' },
  VALIDATING: { tone: 'info', text: 'Checking wallet, network and inputs…' },
  NEEDS_APPROVAL: { tone: 'warn', text: 'Approvals needed — confirm each one in your wallet' },
  SIMULATING: { tone: 'info', text: 'Simulating as your account (not a guarantee)…' },
  AWAITING_WALLET: { tone: 'warn', text: 'Confirm the transaction in your wallet' },
  SUBMITTED: { tone: 'info', text: 'Submitted — waiting to be mined (a hash is not success)' },
  CONFIRMING: { tone: 'info', text: 'Waiting for the receipt…' },
  CONFIRMED: { tone: 'ok', text: 'Confirmed: mined with status success' },
  FAILED: { tone: 'bad', text: 'Failed' },
  REJECTED: { tone: 'warn', text: 'Rejected in the wallet — nothing was sent' },
  UNKNOWN: { tone: 'bad', text: 'Sent, but no receipt yet — check the hash before retrying; do not resend blindly' },
};

export function TxStatus(props: { tx: TxSnapshot; onReset?: () => void }) {
  const t = TX_TEXT[props.tx.state];
  if (props.tx.state === 'IDLE') return null;
  return (
    <div className={`tx tx-${t.tone}`} data-testid="tx-status" data-state={props.tx.state} data-hash={props.tx.hash ?? ''} role="status" aria-live="polite">
      <div className="tx-line">
        <strong>{props.tx.label}</strong> <Badge tone={t.tone}>{props.tx.state}</Badge>
      </div>
      <div>{t.text}</div>
      {props.tx.failure !== undefined && (
        <div className="tx-fail" data-testid="tx-failure">
          {props.tx.failure.code}: {props.tx.failure.message}
        </div>
      )}
      {props.tx.hash !== undefined && <div className="mono">tx {props.tx.hash}</div>}
      {props.tx.blockNumber !== undefined && (
        <div className="mono">
          block {props.tx.blockNumber.toString()} · gas {props.tx.gasUsed?.toString()}
        </div>
      )}
      {props.onReset !== undefined && ['CONFIRMED', 'FAILED', 'REJECTED'].includes(props.tx.state) && (
        <button className="btn-ghost" onClick={props.onReset}>
          Dismiss
        </button>
      )}
    </div>
  );
}
