import type { RiskFlag } from '../../../../../packages/sdk/src/index.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { Term } from '../../components/Term.tsx';
import { Badge } from '../../components/ui.tsx';
import { signalScope } from '../../app/riskSignals.ts';
import { confidenceKey, riskKey, severityKey } from './riskText.ts';
import { riskCondAction } from './riskVi.ts';

const TONE = { HIGH: 'bad', WARNING: 'warn', INFO: 'info' } as const;

/**
 * One risk signal. Both modes show the same signal, severity, source and block (provenance is never
 * hidden: Easy puts source and block on one line at the end of the card, Expert keeps two rows); Easy
 * explains it in plain words and says what can be done, Expert shows the SDK's raw condition / action
 * text. No score, no "safe" colour.
 */
export function SignalCard({ source, f }: { source: string; f: RiskFlag }) {
  const { mode, lang, t } = usePrefs();
  const easy = mode === 'easy';
  const scope = signalScope(source);
  const txt = riskCondAction(lang, f);
  return (
    <article className="flag" data-testid={`flag-${f.code}`} data-severity={f.severity}>
      <div className="pos-head">
        <strong>{t(riskKey('name', f.code))}</strong>
        <Badge tone={TONE[f.severity]} testId={`flag-severity-${f.code}`}>
          {easy ? t(severityKey(f.severity)) : f.severity}
        </Badge>
      </div>
      <p className="fine" data-testid={`flag-scope-${f.code}`} data-scope={scope.kind}>
        <strong>{t('risk.scope')}:</strong> {scope.kind === 'position' ? t('risk.scope.position', { id: scope.tokenId }) : scope.kind === 'quote' ? t('risk.scope.quote') : scope.source}
      </p>
      {easy && (
        <>
          <p className="fine" data-testid={`flag-easy-${f.code}`}>
            {t(riskKey('easy', f.code))}
          </p>
          <p className="fine">
            <strong>{t('risk.whatToDo')}:</strong> {t(riskKey('todo', f.code))}
          </p>
        </>
      )}
      <div className="kv">
        {!easy && (
          <>
            <span>{t('risk.kv.source')}</span>
            <span>{f.source}</span>
            <span>
              <Term k="block">{t('risk.kv.block')}</Term>
            </span>
            <span className="mono">{f.blockNumber.toString()}</span>
          </>
        )}
        <span>
          <Term k="confidence">{t('risk.kv.confidence')}</Term>
        </span>
        <span>{easy ? t(confidenceKey(f.confidence)) : f.confidence}</span>
        {!easy && (
          <>
            <span>{t('risk.kv.condition')}</span>
            <span data-testid={`flag-cond-${f.code}`}>{txt.cond}</span>
            {txt.translated && (
              <>
                <span>{t('risk.kv.raw')}</span>
                <span className="mono" data-testid={`flag-raw-${f.code}`}>
                  {f.condition}
                </span>
              </>
            )}
            <span>{t('risk.kv.action')}</span>
            <span data-testid={`flag-act-${f.code}`}>{txt.action}</span>
            <span>{t('risk.kv.reporter')}</span>
            <span>{source}</span>
            <span>code</span>
            <span className="mono">{f.code}</span>
          </>
        )}
      </div>
      {easy && <Provenance code={f.code} source={f.source} block={f.blockNumber} />}
    </article>
  );
}

/** Easy: source and block on one short line at the end of the card (never hidden); the block number carries the glossary term. */
function Provenance({ code, source, block }: { code: string; source: string; block: bigint }) {
  const { t } = usePrefs();
  const text = t('risk.kv.provenance', { source }); // {block} is left in place and replaced by the term below
  const at = text.lastIndexOf('{block}');
  return (
    <p className="fine" data-testid={`flag-provenance-${code}`}>
      {text.slice(0, at)}
      <Term k="block">
        <span className="mono">{block.toString()}</span>
      </Term>
      {text.slice(at + '{block}'.length)}
    </p>
  );
}
