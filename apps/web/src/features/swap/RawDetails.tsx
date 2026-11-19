import { keccak256, type Address } from 'viem';
import type { QuoteResult } from '../../../../../packages/sdk/src/index.ts';
import type { RuntimeConfig } from '../../config/runtime.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { explainError } from '../../lib/errors.ts';
import { Term } from '../../components/Term.tsx';
import { CopyValue } from '../../components/CopyValue.tsx';
import type { SwapPreview } from './useSwapQuote.ts';

export function RawDetails(props: { cfg: RuntimeConfig; quote: QuoteResult; preview: SwapPreview | undefined; account: Address | undefined }) {
  const { t, lang, mode } = usePrefs();
  const { cfg, quote, preview } = props;
  const limit = 'minAmountOut' in quote.limit ? `minOut ${quote.limit.minAmountOut}` : `maxIn ${quote.limit.maxAmountIn}`;
  const main = preview !== undefined && 'plans' in preview ? preview.plans.main : undefined;
  return (
    <div className="raw" data-testid="raw-details">
      <strong>{t('swap.raw.title')}</strong>
      <div className="kv">
        <span>{t('swap.raw.specified')}</span>
        <span className="mono">{quote.specifiedAmount.toString()}</span>
        <span>{t('swap.raw.quoted')}</span>
        <span className="mono">{quote.quotedAmount.toString()}</span>
        <span>
          <Term k="min-max">{t('swap.raw.limit')}</Term>
        </span>
        <span className="mono" data-testid="raw-limit">
          {limit}
        </span>
        <span>
          <Term k="spender">{t('swap.raw.spender')}</Term>
        </span>
        <span className="mono">{cfg.deployment.universalRouter}</span>
        <span>Permit2</span>
        <span className="mono">{cfg.deployment.permit2}</span>
        {preview !== undefined && 'plans' in preview && main !== undefined && (
          <>
            <span>
              <Term k="deadline">{t('swap.raw.deadline', { block: preview.head.number })}</Term>
            </span>
            <span className="mono" data-testid="raw-deadline">
              {preview.deadline.toString()}
            </span>
            <span>{t('swap.raw.approvals')}</span>
            <span className="mono" data-testid="raw-approvals">
              {preview.plans.approvals.length}
            </span>
            <span>{t('swap.raw.to')}</span>
            <span className="mono">{main.to}</span>
            <span>
              <Term k="calldata">{t('swap.raw.calldata')}</Term>
            </span>
            <CopyValue value={main.data} what="calldata" testId="raw-calldata" />
            <span>{t('swap.raw.hash')}</span>
            <CopyValue value={keccak256(main.data)} what="keccak256" testId="raw-calldata-hash" head={12} tail={10} />
          </>
        )}
      </div>
      {preview !== undefined && 'error' in preview && (
        <p className="fine" data-testid="raw-unavailable">
          {t('swap.raw.unavailable', { reason: explainError(preview.error, lang, mode) })}
        </p>
      )}
      {preview === undefined && props.account === undefined && <p className="fine">{t('swap.raw.unavailable', { reason: t('swap.raw.needWallet') })}</p>}
      <p className="fine">{t('swap.raw.note')}</p>
    </div>
  );
}
