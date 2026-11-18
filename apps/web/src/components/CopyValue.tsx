import { useEffect, useState } from 'react';
import { usePrefs } from '../i18n/PrefsContext.tsx';
import { clipMiddle } from '../lib/format.ts';

/**
 * A long value (calldata, hash) shown as head…tail with a "Copy" button that copies the FULL value.
 * Display only: the value itself is never modified. If the clipboard is unavailable, the full value
 * is shown so it can still be selected by hand.
 */
export function CopyValue(props: { value: string; what: string; testId?: string; head?: number; tail?: number }) {
  const { t } = usePrefs();
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => setState('idle'), [props.value]);
  useEffect(() => {
    if (state !== 'done') return;
    const timer = setTimeout(() => setState('idle'), 2_000);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.value);
      setState('done');
    } catch {
      setState('failed');
    }
  };
  const clipped = clipMiddle(props.value, props.head, props.tail);
  return (
    <span className="copyval" data-testid={props.testId} data-value={props.value}>
      <span className="mono copyval-text" title={props.value}>
        {clipped}
      </span>
      <button type="button" className="btn-ghost copy-btn" onClick={() => void copy()} aria-label={t('copy.aria', { what: props.what })} data-testid={props.testId === undefined ? undefined : `${props.testId}-copy`}>
        {state === 'done' ? t('copy.done') : t('copy.btn')}
      </button>
      {state === 'failed' && (
        <span className="copyval-full" role="status">
          <span className="fine">{t('copy.failed')}</span>
          <span className="mono">{props.value}</span>
        </span>
      )}
    </span>
  );
}
