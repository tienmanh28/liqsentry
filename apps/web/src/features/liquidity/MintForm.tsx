import { useEffect, useState } from 'react';
import { keccak256 } from 'viem';
import { LiqSentryError } from '../../../../../packages/sdk/src/index.ts';
import type { Shared } from '../../App.tsx';
import { tokenOf, type PoolConfig } from '../../config/runtime.ts';
import { fmtApprox, tickToPrice } from '../../app/lpView.ts';
import { planMint, type CustomTicks, type RangePreset } from '../../app/positions.ts';
import { DEFAULT_TTL_SECONDS, parseTokenAmount } from '../../app/swap.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { explainError } from '../../lib/errors.ts';
import { assessMaxDrift, type MaxPair } from '../../lib/planDrift.ts';
import { useQuoteOutdated, isQuoteOutdated } from '../../lib/quoteClock.ts';
import { translateParseError } from '../../i18n/strings.ts';
import { CopyValue } from '../../components/CopyValue.tsx';
import { Fold } from '../../components/Fold.tsx';
import { Term } from '../../components/Term.tsx';
import { Badge, Card, fmtCeil } from '../../components/ui.tsx';
import { RangeBar } from './RangeBar.tsx';
import type { LpSlippage } from '../../lib/slippage.ts';
import { parseOrThrow } from '../../lib/amounts.ts';
import { asIndexClient } from '../../lib/indexClient.ts';
import { planRiskOf, riskGate, type PlanRisk } from '../../lib/planRisk.ts';
import { PlanRiskBanner, riskLocked, useRiskAck } from '../../components/PlanRiskBanner.tsx';
import { useMintPreview } from './useMintPreview.ts';
import { useCustomRange } from './useCustomRange.ts';
import { CustomRangeFields } from './CustomRangeFields.tsx';
import type { Act } from './types.ts';

const PRESETS = [
  ['NARROW', '±1%'],
  ['MEDIUM', '±5%'],
  ['WIDE', '±20%'],
] as const;

/**
 * Mint form (FR-009). The read-only preview is built by the SAME planMint used on submit; submit
 * rebuilds the plan at the latest block exactly as before, so the display mode cannot change it.
 */
export function MintForm({ s, act, slip }: { s: Shared; act: Act; slip: LpSlippage }) {
  const { cfg } = s;
  const { mode, lang, t } = usePrefs();
  const easy = mode === 'easy';
  const client = asIndexClient(s.client);
  const [poolIdx, setPoolIdx] = useState(0);
  const pool = (cfg.pools[poolIdx] ?? cfg.pools[0]) as PoolConfig;
  const [preset, setPreset] = useState<RangePreset | 'CUSTOM'>('MEDIUM');
  const [b0, setB0] = useState('');
  const [b1, setB1] = useState('');
  /** Bumped by "Get a new quote": rebuilds the preview (same planner, same inputs). */
  const [requoteNonce, setRequoteNonce] = useState(0);
  const t0 = tokenOf(cfg, pool.key.currency0);
  const t1 = tokenOf(cfg, pool.key.currency1);
  const account = s.account;
  const custom = useCustomRange(easy, pool.key.tickSpacing, t0.decimals, t1.decimals);
  const customTicks: CustomTicks | undefined = custom.result.ok ? { tickLower: custom.result.tickLower, tickUpper: custom.result.tickUpper } : undefined;
  // `range` is what planMint receives (preview AND submit); undefined = custom range not valid yet.
  const range: RangePreset | CustomTicks | undefined = preset === 'CUSTOM' ? customTicks : preset;
  const p0 = b0.trim() === '' ? undefined : parseTokenAmount(b0, t0.decimals);
  const p1 = b1.trim() === '' ? undefined : parseTokenAmount(b1, t1.decimals);
  const inputsOk = range !== undefined && slip.ok && (p0 !== undefined || p1 !== undefined) && p0?.ok !== false && p1?.ok !== false;

  const preview = useMintPreview({ s, pool, preset: range ?? 'MEDIUM', p0, p1, inputsOk, slippageBps: slip.ok ? slip.bps : 50n, deps: [poolIdx, preset, customTicks?.tickLower, customTicks?.tickUpper, b0, b1, slip.ok ? slip.bps : 0n, requoteNonce] });

  /** Set when the mint rebuilt at click time had other maxima than the preview: the new maxima, awaiting a second click (B-I5). */
  const [drift, setDrift] = useState<{ readonly shown: MaxPair; readonly rebuilt: MaxPair } | undefined>();
  const driftDeps = [poolIdx, preset, customTicks?.tickLower, customTicks?.tickUpper, b0, b1, slip.ok ? slip.bps : 0n];
  // Any change of the inputs (or the pool) invalidates a pending notice: it described a different mint.
  useEffect(() => setDrift(undefined), driftDeps); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = preview !== undefined && preview !== 'loading' && 'plans' in preview ? preview : undefined;
  const outdated = useQuoteOutdated(ok?.builtAt);
  // R-10: risk of the previewed mint (or of the mint rebuilt at click time when it differs); HIGH locks the button
  // until the user confirms that very risk. Any input change drops the confirmation.
  const [riskAck, setRiskAck] = useRiskAck(driftDeps);
  const [clickRisk, setClickRisk] = useState<PlanRisk | undefined>();
  useEffect(() => setClickRisk(undefined), [...driftDeps, ok]); // eslint-disable-line react-hooks/exhaustive-deps
  const risk = clickRisk ?? (ok === undefined ? undefined : planRiskOf(ok.plans));
  const locked = riskLocked(risk, riskAck);
  const price = (tick: number) => fmtApprox(tickToPrice(tick, t0.decimals, t1.decimals));
  const unit = `${t1.symbol}/${t0.symbol}`;

  return (
    <Card title={t('mint.title')} testId="mint-card">
      <label className="field">
        <span>
          <Term k="pool">Pool</Term>
        </span>
        <select value={poolIdx} onChange={(e) => setPoolIdx(Number(e.target.value))} data-testid="mint-pool">
          {cfg.pools.map((p, i) => (
            <option key={p.name} value={i}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span>
          <Term k="tick-range">{t('mint.range')}</Term>
        </span>
        <div className="seg" role="radiogroup" aria-label={t('mint.range')}>
          {PRESETS.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={preset === k} className={preset === k ? 'seg-on' : ''} onClick={() => setPreset(k)} data-testid={`preset-${k}`}>
              {label}
            </button>
          ))}
          <button type="button" role="radio" aria-checked={preset === 'CUSTOM'} className={preset === 'CUSTOM' ? 'seg-on' : ''} onClick={() => setPreset('CUSTOM')} data-testid="preset-CUSTOM">
            {t('range.custom')}
          </button>
        </div>
      </div>
      {preset === 'CUSTOM' && <CustomRangeFields range={custom} spacing={pool.key.tickSpacing} d0={t0.decimals} d1={t1.decimals} unit={unit} currentTick={ok?.info.tick} />}
      {easy && preset !== 'CUSTOM' && (
        <Fold title={t('fold.mintHelp')} testId="mint-help-fold">
          <p className="fine">{t('mint.rangeHelp')}</p>
          <p className="fine">{t('mint.note', { slip: slip.ok ? slip.pct : '—' })}</p>
        </Fold>
      )}
      <label className="field">
        {t('mint.max', { symbol: t0.symbol })}
        <input inputMode="decimal" value={b0} onChange={(e) => setB0(e.target.value)} data-testid="mint-amount0" aria-invalid={p0?.ok === false} />
      </label>
      {p0?.ok === false && (
        <div className="err" role="alert" data-testid="mint-amount0-error">
          {translateParseError(lang, p0.error)}
        </div>
      )}
      <label className="field">
        {t('mint.max', { symbol: t1.symbol })}
        <input inputMode="decimal" value={b1} onChange={(e) => setB1(e.target.value)} data-testid="mint-amount1" aria-invalid={p1?.ok === false} />
      </label>
      {p1?.ok === false && (
        <div className="err" role="alert" data-testid="mint-amount1-error">
          {translateParseError(lang, p1.error)}
        </div>
      )}
      {!(easy && preset !== 'CUSTOM') && <p className="fine">{t('mint.note', { slip: slip.ok ? slip.pct : '—' })}</p>}

      {!inputsOk && <p className="hint">{t('mint.preview.hint')}</p>}
      {inputsOk && account === undefined && <p className="fine">{t('swap.raw.unavailable', { reason: t('swap.raw.needWallet') })}</p>}
      {preview === 'loading' && <p className="fine">{t('mint.preview.loading')}</p>}
      {preview !== undefined && preview !== 'loading' && 'error' in preview && (
        <p className="err" data-testid="mint-preview-error">
          {t('swap.raw.unavailable', { reason: explainError(preview.error, lang, mode) })}
        </p>
      )}
      {ok !== undefined && (
        <div className="quote" data-testid="mint-preview">
          {outdated && (
            <p className="fine">
              <Badge tone="bad" testId="mint-quote-outdated">
                {t('swap.stale')}
              </Badge>
            </p>
          )}
          {easy && (
            <p className="summary" data-testid="mint-summary">
              {t('mint.summary', {
                max0: fmtCeil(ok.info.max0, t0.decimals),
                t0: t0.symbol,
                max1: fmtCeil(ok.info.max1, t1.decimals),
                t1: t1.symbol,
                lower: price(ok.info.tickLower),
                upper: price(ok.info.tickUpper),
                slip: slip.ok ? slip.pct : '—',
                unit,
                current: price(ok.info.tick),
                minutes: Number(DEFAULT_TTL_SECONDS / 60n),
              })}
            </p>
          )}
          <RangeBar tick={ok.info.tick} tickLower={ok.info.tickLower} tickUpper={ok.info.tickUpper} decimals0={t0.decimals} decimals1={t1.decimals} base={t0.symbol} quote={t1.symbol} testId="mint-rangebar" />
          {!easy && (
            <div className="raw" data-testid="mint-raw">
              <strong>{t('swap.raw.title')}</strong>
              <div className="kv">
                <span>{t('lp.raw.tickLower')}</span>
                <span className="mono" data-testid="mint-raw-tickLower">
                  {ok.info.tickLower}
                </span>
                <span>{t('lp.raw.tickUpper')}</span>
                <span className="mono" data-testid="mint-raw-tickUpper">
                  {ok.info.tickUpper}
                </span>
                <span>{t('lp.raw.tick')}</span>
                <span className="mono">{ok.info.tick}</span>
                <span>
                  <Term k="liquidity">{t('lp.raw.liquidity')}</Term>
                </span>
                <span className="mono" data-testid="mint-raw-liquidity">
                  {ok.info.liquidity.toString()}
                </span>
                <span>{t('mint.raw.max', { n: 0, symbol: t0.symbol })}</span>
                <span className="mono" data-testid="mint-raw-max0">
                  {ok.info.max0.toString()}
                </span>
                <span>{t('mint.raw.max', { n: 1, symbol: t1.symbol })}</span>
                <span className="mono" data-testid="mint-raw-max1">
                  {ok.info.max1.toString()}
                </span>
                <span>
                  <Term k="spender">{t('mint.raw.spender')}</Term>
                </span>
                <span className="mono">{cfg.deployment.positionManager}</span>
                <span>Permit2</span>
                <span className="mono">{cfg.deployment.permit2}</span>
                <span>
                  <Term k="deadline">{t('swap.raw.deadline', { block: ok.info.blockNumber })}</Term>
                </span>
                <span className="mono">{ok.info.deadline.toString()}</span>
                <span>{t('swap.raw.approvals')}</span>
                <span className="mono" data-testid="mint-raw-approvals">
                  {ok.plans.approvals.length}
                </span>
                <span>{t('swap.raw.to')}</span>
                <span className="mono">{ok.plans.main.to}</span>
                <span>
                  <Term k="calldata">{t('swap.raw.calldata')}</Term>
                </span>
                <CopyValue value={ok.plans.main.data} what="calldata" testId="mint-raw-calldata" />
                <span>{t('swap.raw.hash')}</span>
                <CopyValue value={keccak256(ok.plans.main.data)} what="keccak256" testId="mint-raw-hash" head={12} tail={10} />
              </div>
              <p className="fine">{t('mint.raw.note')}</p>
            </div>
          )}
        </div>
      )}
      {easy && (
        <Fold title={t('fold.mintSteps')} testId="mint-steps-fold">
        <div className="steps" data-testid="mint-steps">
          <strong>{t('swap.steps.title')}</strong>
          <ol>
            <li>
              <Term k="allowance">{t('swap.step1')}</Term> —{' '}
              <span data-testid="mint-step1-detail">
                {ok === undefined ? t('swap.step1.unknown') : ok.plans.approvals.length === 0 ? t('swap.step1.none') : t('swap.step1.count', { count: ok.plans.approvals.length })}
              </span>
            </li>
            <li>
              <Term k="position-manager">{t('mint.step2')}</Term>
            </li>
          </ol>
          <p className="fine">
            <Term k="permit2" /> · <Term k="lp-nft" /> — {t('mint.steps.why')}
          </p>
        </div>
        </Fold>
      )}
      {drift !== undefined && (
        <div className="banner banner-warn" role="alert" data-testid="mint-drift">
          <strong>{t('mint.drift.title')}</strong>
          <p className="fine" data-testid="mint-drift-body">
            {t('mint.drift.body', {
              old0: fmtCeil(drift.shown.max0, t0.decimals),
              old1: fmtCeil(drift.shown.max1, t1.decimals),
              new0: fmtCeil(drift.rebuilt.max0, t0.decimals),
              new1: fmtCeil(drift.rebuilt.max1, t1.decimals),
              t0: t0.symbol,
              t1: t1.symbol,
            })}
          </p>
          {!easy && (
            <p className="fine mono" data-testid="mint-drift-raw">
              {t('mint.drift.raw', {
                raw_old0: drift.shown.max0.toString(),
                raw_old1: drift.shown.max1.toString(),
                raw_new0: drift.rebuilt.max0.toString(),
                raw_new1: drift.rebuilt.max1.toString(),
                slip: slip.ok ? slip.pct : '—',
              })}
            </p>
          )}
        </div>
      )}
      <PlanRiskBanner risk={outdated ? undefined : risk} ack={riskAck} onAck={setRiskAck} testId="mint-risk" />
      <button
        className="btn btn-primary"
        disabled={!s.ready || s.busy || account === undefined || range === undefined || !slip.ok || (locked && !outdated)}
        data-outdated={outdated ? 'true' : 'false'}
        onClick={() => {
          // An outdated preview is never submitted: the same button rebuilds it (the plan is only built from fresh state).
          if (ok !== undefined && isQuoteOutdated(ok.builtAt)) return setRequoteNonce((n) => n + 1);
          void act(t('lp.op.mint', { pool: pool.name, preset: preset === 'CUSTOM' ? `${customTicks?.tickLower ?? '?'}…${customTicks?.tickUpper ?? '?'}` : preset.toLowerCase() }), async () => {
            if (account === undefined) throw new LiqSentryError('MISSING_REQUIRED_DATA', 'connect a wallet');
            if (!slip.ok) throw new LiqSentryError('INVALID_INPUT', 'slippage is not valid');
            if (range === undefined) throw new LiqSentryError('INVALID_INPUT', 'custom range is not valid');
            const a0 = b0.trim() === '' ? 0n : parseOrThrow(b0, t0.decimals);
            const a1 = b1.trim() === '' ? 0n : parseOrThrow(b1, t1.decimals);
            const r = await planMint(client, cfg, account, { pool, preset: range, budget0: a0, budget1: a1, slippageBps: slip.bps });
            // B-I5: compare with what the user last saw (the preview, or the maxima of the notice they are accepting).
            // A change above the slippage stops here: the new maxima are shown and a second click is required.
            const seen: MaxPair | undefined = drift?.rebuilt ?? (ok === undefined ? undefined : { max0: ok.info.max0, max1: ok.info.max1 });
            if (seen !== undefined) {
              const d = assessMaxDrift(seen, { max0: r.preview.max0, max1: r.preview.max1 }, slip.bps);
              if (d.drifted) {
                setDrift({ shown: d.shown, rebuilt: d.rebuilt });
                setRequoteNonce((n) => n + 1);
                return undefined;
              }
            }
            setDrift(undefined);
            const gate = riskGate(r, riskAck);
            if (!gate.ok) {
              setClickRisk(gate.risk);
              return undefined;
            }
            return { approvals: r.approvals, main: r.main, riskAck };
          });
        }}
        data-testid="mint-submit"
      >
        {outdated ? t('quote.btn.requote') : locked ? t('plan.risk.locked') : drift !== undefined ? t('mint.submit.confirmDrift') : t('mint.submit')}
      </button>
    </Card>
  );
}
