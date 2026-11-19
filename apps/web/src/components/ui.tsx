import type { ReactNode } from 'react';
import type { TxSnapshot } from '../app/txMachine.ts';
import { explainError, walletErrorText } from '../lib/errors.ts';
import { usePrefs } from '../i18n/PrefsContext.tsx';
import type { StringKey } from '../i18n/strings.ts';

export { clipMiddle, fmt, fmtCeil, short } from '../lib/format.ts';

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

const TX_TEXT: Readonly<Record<TxSnapshot['state'], { tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted'; text: StringKey }>> = {
  IDLE: { tone: 'muted', text: 'tx.IDLE' },
  VALIDATING: { tone: 'info', text: 'tx.VALIDATING' },
  NEEDS_APPROVAL: { tone: 'warn', text: 'tx.NEEDS_APPROVAL' },
  SIMULATING: { tone: 'info', text: 'tx.SIMULATING' },
  AWAITING_WALLET: { tone: 'warn', text: 'tx.AWAITING_WALLET' },
  SUBMITTED: { tone: 'info', text: 'tx.SUBMITTED' },
  CONFIRMING: { tone: 'info', text: 'tx.CONFIRMING' },
  CONFIRMED: { tone: 'ok', text: 'tx.CONFIRMED' },
  FAILED: { tone: 'bad', text: 'tx.FAILED' },
  REJECTED: { tone: 'warn', text: 'tx.REJECTED' },
  UNKNOWN: { tone: 'bad', text: 'tx.UNKNOWN' },
};

export function TxStatus(props: { tx: TxSnapshot; onReset?: () => void }) {
  const { t: tr, lang, mode } = usePrefs();
  const t = TX_TEXT[props.tx.state];
  if (props.tx.state === 'IDLE') return null;
  return (
    <div className={`tx tx-${t.tone}`} data-testid="tx-status" data-state={props.tx.state} data-hash={props.tx.hash ?? ''} role="status" aria-live="polite">
      <div className="tx-line">
        <strong>{props.tx.label}</strong> <Badge tone={t.tone}>{props.tx.state}</Badge>
      </div>
      <div>{tr(t.text)}</div>
      {props.tx.failure !== undefined && (
        <div className="tx-fail" data-testid="tx-failure">
          {props.tx.failure.kind === 'RPC' && props.tx.failure.code === 'RPC'
            ? walletErrorText({ code: props.tx.failure.walletCode, message: props.tx.failure.message }, lang, mode)
            : explainError(`${props.tx.failure.code}: ${props.tx.failure.message}`, lang, mode)}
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
          {tr('tx.dismiss')}
        </button>
      )}
    </div>
  );
}
