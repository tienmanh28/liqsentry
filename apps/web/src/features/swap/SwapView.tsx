import { useEffect, useState } from 'react';
import { formatUnits, type Address } from 'viem';
import { errorText, explainError } from '../../lib/errors.ts';
import { feePercent } from '../../lib/format.ts';
import type { Shared } from '../../App.tsx';
import { tokenOf, type PoolConfig } from '../../config/runtime.ts';
import { DEFAULT_TTL_SECONDS, parseTokenAmount, planSwap } from '../../app/swap.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { translateParseError } from '../../i18n/strings.ts';
import { Badge, Card, Row, TxStatus, fmt, fmtCeil, short } from '../../components/ui.tsx';
import { Term } from '../../components/Term.tsx';
import { SlippageField } from '../../components/SlippageField.tsx';
import { SLIPPAGE_DEFAULT, parseSwapSlippage } from '../../lib/slippage.ts';
import { useSwapQuote } from './useSwapQuote.ts';
import { RawDetails } from './RawDetails.tsx';
import { PoolInfo } from './PoolInfo.tsx';
import { GuardPanel } from './GuardPanel.tsx';
import { useGuardPreview } from './useGuardPreview.ts';
import { GuardRevert } from './GuardRevert.tsx';
import { hookRevertOfData } from '../../lib/tradeguardErrors.ts';
import { planRiskOf, riskGate, type PlanRisk } from '../../lib/planRisk.ts';
import { PlanRiskBanner, riskLocked, useRiskAck } from '../../components/PlanRiskBanner.tsx';

/**
 * Swap page (Master Spec §3.M). The display mode and language only change labels, explanations
 * and the amount of detail. The quote, the limits and the transaction plan come from the same
 * code path in both modes, and every warning/error below is rendered in both modes.
 */
export function SwapView({ s }: { s: Shared }) {
  const { cfg, client } = s;
  const { mode: view, lang, t } = usePrefs();
  const easy = view === 'easy';
  const [poolIdx, setPoolIdx] = useState(0);
  // parseRuntimeConfig guarantees at least one pool.
  const pool = (cfg.pools[poolIdx] ?? cfg.pools[0]) as PoolConfig;
  const [inIsCurrency0, setInIsCurrency0] = useState(true);
  const [mode, setMode] = useState<'EXACT_INPUT' | 'EXACT_OUTPUT'>('EXACT_INPUT');
  const [amountText, setAmountText] = useState('');
  const [slipText, setSlipText] = useState(SLIPPAGE_DEFAULT);
  const [error, setError] = useState<string | undefined>();

  const tokenIn: Address = inIsCurrency0 ? pool.key.currency0 : pool.key.currency1;
  const tokenOut: Address = inIsCurrency0 ? pool.key.currency1 : pool.key.currency0;
  const tin = tokenOf(cfg, tokenIn);
  const tout = tokenOf(cfg, tokenOut);
  const amountToken = mode === 'EXACT_INPUT' ? tin : tout;
  const amount = parseTokenAmount(amountText, amountToken.decimals);
  const slip = parseSwapSlippage(slipText);

  const { quote, setQuote, quoteErr, quoteRevert, head, balances, preview, stale, isOutdatedNow, fetchQuote } = useSwapQuote({
    s,
    pool,
    tokenIn,
    tokenOut,
    mode,
    amount,
    slip,
    resetKey: [poolIdx, inIsCurrency0, mode, amountText, slipText, s.account],
  });
  const guard = useGuardPreview({ s, pool, tokenIn, mode, amount: amount.ok ? amount.value : undefined, headNumber: head?.number });
  // The same input/account changes also clear a previous submit error.
  useEffect(() => setError(undefined), [poolIdx, inIsCurrency0, mode, amountText, slipText, s.account]);
  // R-10: the risk of the plan the user sees (the preview, or the plan rebuilt at click time when it differs); a HIGH
  // risk keeps the button locked until the user ticks the box for that very risk. A new input or quote drops the tick.
  const riskDeps = [poolIdx, inIsCurrency0, mode, amountText, slipText, s.account, quote];
  const [riskAck, setRiskAck] = useRiskAck(riskDeps);
  const [clickRisk, setClickRisk] = useState<PlanRisk | undefined>();
  useEffect(() => setClickRisk(undefined), riskDeps); // eslint-disable-line react-hooks/exhaustive-deps
  const risk = clickRisk ?? (preview !== undefined && 'plans' in preview ? planRiskOf(preview.plans) : undefined);
  const locked = riskLocked(risk, riskAck);

  const insufficient =
    quote !== undefined && balances !== undefined && (mode === 'EXACT_INPUT' ? quote.specifiedAmount : 'maxAmountIn' in quote.limit ? quote.limit.maxAmountIn : 0n) > balances.in;

  const swap = async () => {
    setError(undefined);
    if (quote === undefined || s.account === undefined) return;
    // An outdated quote is never submitted: the same button fetches a new one (calldata is built only from a fresh quote).
    if (isOutdatedNow()) return void fetchQuote();
    try {
      const b = await client.getBlock({ blockTag: 'latest' });
      const { approvals, main } = await planSwap(client, cfg, s.account, quote, { number: b.number, timestamp: b.timestamp });
      // R-10: the plan actually sent is checked, not the preview: a HIGH risk the user did not confirm stops here.
      const gate = riskGate({ approvals, main }, riskAck);
      if (!gate.ok) return void setClickRisk(gate.risk);
      await s.run(`Swap ${tin.symbol} → ${tout.symbol}`, { approvals, main, riskAck });
      setQuote(undefined);
    } catch (e) {
      setError(errorText(e, 'swap failed'));
    }
  };

  const canSwap = s.ready && !s.busy && quote !== undefined && !stale && !insufficient && !locked;
  const canRequote = s.ready && !s.busy && quote !== undefined && stale && amount.ok && slip.ok;
  const submitText = !s.ready
    ? s.wallet === 'WRONG_CHAIN'
      ? t('swap.btn.wrongChain', { chain: cfg.chainId })
      : s.wallet === 'CONNECTED' && !s.deploymentOk
        ? t('swap.btn.notVerified')
        : t('swap.btn.noWallet')
    : s.busy
      ? t('swap.btn.busy')
      : stale
        ? t('quote.btn.requote')
        : quote === undefined
          ? t('swap.btn.needQuote')
          : locked
            ? t('plan.risk.locked')
            : t('swap.btn.go');
  const ttlMinutes = Number(DEFAULT_TTL_SECONDS / 60n);
  const approvalsKnown = preview !== undefined && 'plans' in preview ? preview.plans.approvals.length : undefined;

  return (
    <div className="swap-layout" data-testid="swap-layout" data-view={view}>
      <div className="swap-main">
        <Card title={t('swap.title')} aside={<Badge tone="info">{t('swap.badge')}</Badge>} testId="swap-card">
          <label className="field">
            <span>
              <Term k="pool">{t('swap.pool')}</Term>
            </span>
            <select value={poolIdx} onChange={(e) => setPoolIdx(Number(e.target.value))} data-testid="pool-select">
              {cfg.pools.map((p, i) => (
                <option key={p.name} value={i}>
                  {p.name} · {feePercent(p.key.fee) ?? t('pool.dynamicFee')}
                </option>
              ))}
            </select>
          </label>
          <div className="swap-pair">
            <div className="token-box">
              <span className="muted" data-testid="label-in">
                {t('swap.sell')}
              </span>
              <strong data-testid="token-in">{tin.symbol}</strong>
              <span className="muted" data-testid="balance-in">
                {t('swap.balance', { value: balances === undefined ? '—' : fmt(balances.in, tin.decimals) })}
              </span>
            </div>
            <button className="btn-ghost flip" onClick={() => setInIsCurrency0((v) => !v)} aria-label={t('swap.flip')} data-testid="flip">
              ⇅
            </button>
            <div className="token-box">
              <span className="muted" data-testid="label-out">
                {t('swap.receive')}
              </span>
              <strong data-testid="token-out">{tout.symbol}</strong>
              <span className="muted" data-testid="balance-out">
                {t('swap.balance', { value: balances === undefined ? '—' : fmt(balances.out, tout.decimals) })}
              </span>
            </div>
          </div>
          {balances === undefined && s.account === undefined && (
            <p className="hint" data-testid="balance-hint">
              {t('swap.balanceHint')}
            </p>
          )}
          <div className="seg" role="radiogroup" aria-label={t('swap.modeGroup')}>
            <button role="radio" aria-checked={mode === 'EXACT_INPUT'} className={mode === 'EXACT_INPUT' ? 'seg-on' : ''} onClick={() => setMode('EXACT_INPUT')} data-testid="mode-in">
              {easy ? t('swap.exactIn.easy') : t('swap.exactIn.expert', { symbol: tin.symbol })}
            </button>
            <button role="radio" aria-checked={mode === 'EXACT_OUTPUT'} className={mode === 'EXACT_OUTPUT' ? 'seg-on' : ''} onClick={() => setMode('EXACT_OUTPUT')} data-testid="mode-out">
              {easy ? t('swap.exactOut.easy') : t('swap.exactOut.expert', { symbol: tout.symbol })}
            </button>
          </div>
          <p className="fine terms">
            <Term k="exact-in" /> · <Term k="exact-out" />
          </p>
          <label className="field">
            {t('swap.amount', { symbol: amountToken.symbol })}
            <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0.0" data-testid="amount" aria-invalid={amountText !== '' && !amount.ok} />
          </label>
          {amountText !== '' && !amount.ok && (
            <div className="err" data-testid="amount-error" role="alert">
              {translateParseError(lang, amount.error)}
            </div>
          )}
          <SlippageField scope="swap" text={slipText} onText={setSlipText} slip={slip} />
          <button className="btn" onClick={() => void fetchQuote()} disabled={!amount.ok || !slip.ok} data-testid="get-quote">
            {quote === undefined ? t('swap.getQuote') : t('swap.refreshQuote')}
          </button>
          {(!amount.ok || !slip.ok) && (
            <p className="hint" data-testid="quote-hint">
              {!amount.ok ? t('swap.quoteHint.amount') : t('swap.quoteHint.slippage')}
            </p>
          )}
          {quoteErr !== undefined && (
            <div className="err" data-testid="quote-error" role="alert">
              {explainError(quoteErr, lang, view)}
            </div>
          )}
          {pool.guard !== undefined && quoteRevert !== undefined && <GuardRevert revert={quoteRevert} testId="quote-revert" />}
          {quote !== undefined && (
            <div className="quote" data-testid="quote">
              {easy && (
                <p className="summary" data-testid="swap-summary">
                  {'minAmountOut' in quote.limit
                    ? t('swap.summary.in', {
                        amountIn: formatUnits(quote.specifiedAmount, tin.decimals),
                        tokenIn: tin.symbol,
                        minOut: fmt(quote.limit.minAmountOut, tout.decimals),
                        tokenOut: tout.symbol,
                        minutes: ttlMinutes,
                      })
                    : t('swap.summary.out', {
                        maxIn: fmtCeil(quote.limit.maxAmountIn, tin.decimals),
                        tokenIn: tin.symbol,
                        amountOut: formatUnits(quote.specifiedAmount, tout.decimals),
                        tokenOut: tout.symbol,
                        minutes: ttlMinutes,
                      })}
                </p>
              )}
              <Row label={mode === 'EXACT_INPUT' ? t('swap.quotedOut') : t('swap.quotedIn')} testId="quoted-amount">
                {fmt(quote.quotedAmount, mode === 'EXACT_INPUT' ? tout.decimals : tin.decimals)} {mode === 'EXACT_INPUT' ? tout.symbol : tin.symbol}
              </Row>
              {'minAmountOut' in quote.limit && (
                <Row label={t('swap.minReceived')} testId="min-received">
                  {fmt(quote.limit.minAmountOut, tout.decimals)} {tout.symbol}
                </Row>
              )}
              {'maxAmountIn' in quote.limit && (
                <Row label={t('swap.maxSpent')} testId="max-spent">
                  {fmtCeil(quote.limit.maxAmountIn, tin.decimals)} {tin.symbol}
                </Row>
              )}
              <Row label={t('swap.slippageTol')}>{Number(quote.slippageBps) / 100}%</Row>
              <Row label={t('swap.recipient')}>{s.account === undefined ? t('swap.recipient.connected') : t('swap.recipient.you', { account: short(s.account) })}</Row>
              <Row label={t('swap.quotedAt')} testId="quote-block">
                {quote.blockNumber.toString()}{' '}
                {stale ? (
                  <Badge tone="bad" testId="quote-stale">
                    {t('swap.stale')}
                  </Badge>
                ) : (
                  <Badge tone="ok">{t('swap.fresh')}</Badge>
                )}
              </Row>
              <p className="fine">
                <Term k="min-max" /> · <Term k="quote" /> — {t('swap.quoteNote', { block: quote.blockNumber })}
              </p>
            </div>
          )}
          {easy && (
            <div className="steps" data-testid="swap-steps">
              <strong>{t('swap.steps.title')}</strong>
              <ol>
                <li>
                  <Term k="allowance">{t('swap.step1')}</Term> —{' '}
                  <span data-testid="step1-detail">
                    {approvalsKnown === undefined ? t('swap.step1.unknown') : approvalsKnown === 0 ? t('swap.step1.none') : t('swap.step1.count', { count: approvalsKnown })}
                  </span>
                </li>
                <li>{t('swap.step2')}</li>
              </ol>
              <p className="fine">
                <Term k="permit2" /> — {t('swap.steps.why', { token: tin.symbol })}
              </p>
            </div>
          )}
          {!easy && quote !== undefined && <RawDetails cfg={cfg} quote={quote} preview={preview} account={s.account} />}
          {insufficient && (
            <div className="err" data-testid="insufficient" role="alert">
              {t('swap.insufficient', { symbol: tin.symbol })}
            </div>
          )}
          <PlanRiskBanner risk={stale ? undefined : risk} ack={riskAck} onAck={setRiskAck} testId="swap-risk" />
          <button className="btn btn-primary" onClick={() => void swap()} disabled={!(canSwap || canRequote)} data-testid="swap-submit" data-outdated={stale ? 'true' : 'false'}>
            {submitText}
          </button>
          <p className="fine" data-testid="swap-footer">
            {t('swap.footer')} <Term k="simulation" />
          </p>
          {error !== undefined && (
            <div className="err" data-testid="swap-error" role="alert">
              {explainError(error, lang, view)}
            </div>
          )}
          <TxStatus tx={s.tx} onReset={s.resetTx} />
          {pool.guard !== undefined && s.tx.failure?.revertData !== undefined && <GuardRevert revert={hookRevertOfData(s.tx.failure.revertData)} testId="tx-revert" />}
        </Card>
      </div>
      <aside className="swap-side">
        <PoolInfo cfg={cfg} pool={pool} />
        <GuardPanel cfg={cfg} pool={pool} state={guard} now={head?.timestamp} />
      </aside>
    </div>
  );
}
