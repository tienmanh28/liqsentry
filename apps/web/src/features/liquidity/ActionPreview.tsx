import { useEffect, useState } from 'react';
import { keccak256 } from 'viem';
import type { Shared } from '../../App.tsx';
import type { TokenInfo } from '../../config/runtime.ts';
import type { LpPreview } from '../../app/positions.ts';
import { DEFAULT_TTL_SECONDS } from '../../app/swap.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { explainError } from '../../lib/errors.ts';
import { CopyValue } from '../../components/CopyValue.tsx';
import { Term } from '../../components/Term.tsx';
import { fmt, fmtCeil } from '../../components/ui.tsx';
import type { Plans } from './types.ts';
import { useLpPreview } from './useLpPreview.ts';
import type { AmountPair } from '../../lib/planDrift.ts';
import { planRiskOf, type PlanRisk } from '../../lib/planRisk.ts';
import { PlanRiskBanner } from '../../components/PlanRiskBanner.tsx';

export type LpKind = 'increase' | 'decrease' | 'collect' | 'burn';
type Built = { approvals: Plans['approvals']; main: Plans['main']; preview: LpPreview };
type Props = {
  s: Shared;
  kind: LpKind;
  id: bigint;
  t0: TokenInfo;
  t1: TokenInfo;
  /** The very function the action button runs. */
  build: () => Promise<Built>;
  /** False while the inputs of the action are not valid yet. */
  inputsOk: boolean;
  deps: readonly unknown[];
  /** Slippage shown in the summary, e.g. "0.5" (display only; the value reaches the plan via `build`). */
  slipPct: string;
  /** R-09: told the min / max pair the user can see now (undefined while none is shown), for the click-time drift gate. */
  onShown?: (shown: AmountPair | undefined) => void;
  /** R-10: the risk the row knows for this action (this preview's, or the plan rebuilt at click time) and its confirmation. */
  risk?: PlanRisk | undefined;
  riskAck?: string | undefined;
  /** R-10: told the risk of the plan this preview shows (undefined while none is shown). */
  onRisk?: (r: PlanRisk | undefined) => void;
  onAck?: (key: string | undefined) => void;
};

/** Collapsible calldata preview for increase / decrease / collect / burn (FR-009..011). */
export function ActionPreview({ s, kind, id, t0, t1, build, inputsOk, deps, slipPct, onShown, risk, riskAck, onRisk, onAck }: Props) {
  const { mode, lang, t } = usePrefs();
  const easy = mode === 'easy';
  const [open, setOpen] = useState(false);
  const state = useLpPreview(build, open && inputsOk, [...deps, s.refreshKey]);
  const ok = state !== undefined && state !== 'loading' && 'plans' in state ? state : undefined;
  const tid = (x: string) => `lp-prev-${kind}-${id}-${x}`;
  const showAmounts = ok !== undefined && ok.info.bound !== 'none';
  const isMax = ok?.info.bound === 'max';
  useEffect(() => onShown?.(ok === undefined || ok.info.bound === 'none' ? undefined : { amount0: ok.info.amount0, amount1: ok.info.amount1 }), [ok]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onRisk?.(ok === undefined ? undefined : planRiskOf(ok.plans)), [ok]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {kind === 'burn' && (
        <p className="err" role="note" data-testid={tid('warn')}>
          {t('lp.prev.burnWarn')}
        </p>
      )}
      <PlanRiskBanner risk={risk} ack={riskAck} onAck={(k) => onAck?.(k)} testId={`lp-risk-${kind}-${id}`} />
    <details className="lp-prev" data-testid={`lp-prev-${kind}-${id}`} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{t(`lp.prev.title.${kind}` as 'lp.prev.title.collect')}</summary>
      {kind !== 'increase' && <p className="fine">{t('lp.prev.exit')}</p>}
      {!inputsOk && <p className="hint">{t('lp.prev.invalid')}</p>}
      {inputsOk && s.account === undefined && <p className="fine">{t('swap.raw.unavailable', { reason: t('swap.raw.needWallet') })}</p>}
      {state === 'loading' && <p className="fine">{t('mint.preview.loading')}</p>}
      {state !== undefined && state !== 'loading' && 'error' in state && (
        <p className="err" data-testid={tid('error')}>
          {t('swap.raw.unavailable', { reason: explainError(state.error, lang, mode) })}
        </p>
      )}
      {ok !== undefined && (
        <div className="quote" data-testid={tid('body')}>
          {easy && (
            <p className="summary" data-testid={tid('summary')}>
              {t(`lp.prev.summary.${ok.info.bound}` as 'lp.prev.summary.none', {
                a0: isMax ? fmtCeil(ok.info.amount0, t0.decimals) : fmt(ok.info.amount0, t0.decimals),
                s0: t0.symbol,
                a1: isMax ? fmtCeil(ok.info.amount1, t1.decimals) : fmt(ok.info.amount1, t1.decimals),
                s1: t1.symbol,
                slip: slipPct,
                minutes: Number(DEFAULT_TTL_SECONDS / 60n),
              })}
            </p>
          )}
          {!easy && (
            <div className="kv" data-testid={tid('raw')}>
              {showAmounts && (
                <>
                  <span>{t(isMax ? 'mint.raw.max' : 'lp.prev.raw.min', { n: 0, symbol: t0.symbol })}</span>
                  <span className="mono" data-testid={tid('amount0')}>
                    {ok.info.amount0.toString()}
                  </span>
                  <span>{t(isMax ? 'mint.raw.max' : 'lp.prev.raw.min', { n: 1, symbol: t1.symbol })}</span>
                  <span className="mono" data-testid={tid('amount1')}>
                    {ok.info.amount1.toString()}
                  </span>
                </>
              )}
              {ok.info.liquidity > 0n && (
                <>
                  <span>
                    <Term k="liquidity">{t('lp.raw.liquidity')}</Term>
                  </span>
                  <span className="mono">{ok.info.liquidity.toString()}</span>
                </>
              )}
              {kind === 'increase' && (
                <>
                  <span>
                    <Term k="spender">{t('mint.raw.spender')}</Term>
                  </span>
                  <span className="mono">{s.cfg.deployment.positionManager}</span>
                  <span>Permit2</span>
                  <span className="mono">{s.cfg.deployment.permit2}</span>
                  <span>{t('swap.raw.approvals')}</span>
                  <span className="mono">{ok.plans.approvals.length}</span>
                </>
              )}
              <span>
                <Term k="deadline">{t('swap.raw.deadline', { block: ok.info.blockNumber })}</Term>
              </span>
              <span className="mono">{ok.info.deadline.toString()}</span>
              <span>{t('swap.raw.to')}</span>
              <span className="mono">{ok.plans.main.to}</span>
              <span>
                <Term k="calldata">{t('swap.raw.calldata')}</Term>
              </span>
              <CopyValue value={ok.plans.main.data} what="calldata" testId={tid('calldata')} />
              <span>{t('swap.raw.hash')}</span>
              <CopyValue value={keccak256(ok.plans.main.data)} what="keccak256" testId={tid('hash')} head={12} tail={10} />
            </div>
          )}
          <p className="fine">{t('mint.raw.note')}</p>
        </div>
      )}
    </details>
    </>
  );
}
