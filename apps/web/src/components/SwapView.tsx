import { useEffect, useState } from 'react';
import { formatUnits, keccak256, zeroAddress, type Address } from 'viem';
import { LiqSentryError, quoteRiskFlags, type QuoteResult, type TransactionPlan } from '../../../../packages/sdk/src/index.ts';
import type { Shared } from '../App.tsx';
import { tokenOf, type PoolConfig, type RuntimeConfig } from '../config/runtime.ts';
import { balanceOf, DEFAULT_TTL_SECONDS, getQuote, isQuoteStale, parseSlippage, parseTokenAmount, planSwap, QUOTE_LIMITS } from '../app/swap.ts';
import { usePrefs } from '../i18n/PrefsContext.tsx';
import { translateParseError } from '../i18n/strings.ts';
import { Badge, Card, Row, TxStatus, fmt, fmtCeil, short } from './ui.tsx';
import { Term } from './Term.tsx';

type Plans = { approvals: TransactionPlan[]; main: TransactionPlan };
type Preview = { readonly plans: Plans; readonly head: { number: bigint; timestamp: bigint } } | { readonly error: string };

/** First and last bytes of long hex, for the Expert raw view. */
const clip = (hex: string, keep = 26) => (hex.length <= keep * 2 + 3 ? hex : `${hex.slice(0, keep)}…${hex.slice(-keep)}`);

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
  const [slipText, setSlipText] = useState('0.5');
  const [quote, setQuote] = useState<QuoteResult | undefined>();
  const [quoteErr, setQuoteErr] = useState<string | undefined>();
  const [head, setHead] = useState<{ number: bigint; timestamp: bigint } | undefined>();
  const [balances, setBalances] = useState<{ in: bigint; out: bigint } | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [preview, setPreview] = useState<Preview | undefined>();

  const tokenIn: Address = inIsCurrency0 ? pool.key.currency0 : pool.key.currency1;
  const tokenOut: Address = inIsCurrency0 ? pool.key.currency1 : pool.key.currency0;
  const tin = tokenOf(cfg, tokenIn);
  const tout = tokenOf(cfg, tokenOut);
  const amountToken = mode === 'EXACT_INPUT' ? tin : tout;
  const amount = parseTokenAmount(amountText, amountToken.decimals);
  const slip = parseSlippage(slipText);

  // Any input or account change invalidates the quote (it would no longer match the plan).
  useEffect(() => {
    setQuote(undefined);
    setQuoteErr(undefined);
    setError(undefined);
  }, [poolIdx, inIsCurrency0, mode, amountText, slipText, s.account]);

  useEffect(() => {
    let live = true;
    const tick = async () => {
      const b = await client.getBlock({ blockTag: 'latest' });
      if (live) setHead((h) => (h !== undefined && h.number === b.number ? h : { number: b.number, timestamp: b.timestamp }));
      if (s.account !== undefined) {
        const [bi, bo] = await Promise.all([balanceOf(client, tokenIn, s.account), balanceOf(client, tokenOut, s.account)]);
        if (live) setBalances({ in: bi, out: bo });
      } else if (live) setBalances(undefined);
    };
    void tick();
    const timer = setInterval(() => void tick(), 4_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [client, tokenIn, tokenOut, s.account, s.refreshKey]);

  const stale = quote !== undefined && head !== undefined && isQuoteStale(quote, head);
  const flags = quote !== undefined && head !== undefined ? quoteRiskFlags(quote, head, QUOTE_LIMITS) : [];
  const flagKey = flags.map((f) => f.code).join(',');
  useEffect(() => s.reportFlags('swap quote', flags), [flagKey]);

  // Read-only preview of the plan, built by the SAME planSwap used on submit (display only; the
  // submit path below rebuilds the plan at the latest block exactly as before).
  useEffect(() => {
    setPreview(undefined);
    if (quote === undefined || head === undefined || s.account === undefined) return;
    let live = true;
    const h = head;
    planSwap(client, cfg, s.account, quote, h)
      .then((plans) => live && setPreview({ plans, head: h }))
      .catch((e: unknown) => live && setPreview({ error: e instanceof LiqSentryError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : 'preview failed' }));
    return () => {
      live = false;
    };
  }, [client, cfg, quote, head?.number, s.account, s.refreshKey]);

  const fetchQuote = async () => {
    setQuoteErr(undefined);
    if (!amount.ok || !slip.ok) return;
    try {
      setQuote(await getQuote(client, cfg, { pool, tokenIn, mode, amount: amount.value, slippageBps: slip.value }));
    } catch (e) {
      setQuoteErr(e instanceof LiqSentryError ? `${e.code}: ${e.message}` : 'quote failed');
    }
  };

  const insufficient =
    quote !== undefined && balances !== undefined && (mode === 'EXACT_INPUT' ? quote.specifiedAmount : 'maxAmountIn' in quote.limit ? quote.limit.maxAmountIn : 0n) > balances.in;

  const swap = async () => {
    setError(undefined);
    if (quote === undefined || s.account === undefined) return;
    try {
      const b = await client.getBlock({ blockTag: 'latest' });
      const plans = await planSwap(client, cfg, s.account, quote, { number: b.number, timestamp: b.timestamp });
      await s.run(`Swap ${tin.symbol} → ${tout.symbol}`, plans);
      setQuote(undefined);
    } catch (e) {
      setError(e instanceof LiqSentryError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : 'swap failed');
    }
  };

  const canSwap = s.ready && !s.busy && quote !== undefined && !stale && !insufficient;
  const submitText = !s.ready
    ? s.wallet === 'WRONG_CHAIN'
      ? t('swap.btn.wrongChain', { chain: cfg.chainId })
      : s.wallet === 'CONNECTED' && !s.deploymentOk
        ? t('swap.btn.notVerified')
        : t('swap.btn.noWallet')
    : s.busy
      ? t('swap.btn.busy')
      : stale
        ? t('swap.btn.stale')
        : quote === undefined
          ? t('swap.btn.needQuote')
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
                  {p.name} · {p.key.fee / 10_000}%
                </option>
              ))}
            </select>
          </label>
          <div className="swap-pair">
            <div className="token-box">
              <span className="muted" data-testid="label-in">
                {t(easy ? 'swap.sell.easy' : 'swap.sell.expert')}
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
          <label className="field">
            {t(easy ? 'swap.slippage.easy' : 'swap.slippage.expert')}
            <input inputMode="decimal" value={slipText} onChange={(e) => setSlipText(e.target.value)} data-testid="slippage" />
          </label>
          <p className="fine terms">
            <Term k="slippage" />
          </p>
          {!slip.ok && (
            <div className="err" role="alert">
              {translateParseError(lang, slip.error)}
            </div>
          )}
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
              {quoteErr}
            </div>
          )}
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
          <button className="btn btn-primary" onClick={() => void swap()} disabled={!canSwap} data-testid="swap-submit">
            {submitText}
          </button>
          <p className="fine" data-testid="swap-footer">
            {t('swap.footer')} <Term k="simulation" />
          </p>
          {error !== undefined && (
            <div className="err" data-testid="swap-error" role="alert">
              {error}
            </div>
          )}
          <TxStatus tx={s.tx} onReset={s.resetTx} />
        </Card>
      </div>
      <aside className="swap-side">
        <PoolInfo cfg={cfg} pool={pool} />
        <GuardPanel pool={pool} />
      </aside>
    </div>
  );
}

function RawDetails(props: { cfg: RuntimeConfig; quote: QuoteResult; preview: Preview | undefined; account: Address | undefined }) {
  const { t } = usePrefs();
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
              {(preview.head.timestamp + DEFAULT_TTL_SECONDS).toString()}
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
            <span className="mono" data-testid="raw-calldata" title={main.data}>
              {clip(main.data)}
            </span>
            <span>{t('swap.raw.hash')}</span>
            <span className="mono" data-testid="raw-calldata-hash">
              {keccak256(main.data)}
            </span>
          </>
        )}
      </div>
      {preview !== undefined && 'error' in preview && (
        <p className="fine" data-testid="raw-unavailable">
          {t('swap.raw.unavailable', { reason: preview.error })}
        </p>
      )}
      {preview === undefined && props.account === undefined && <p className="fine">{t('swap.raw.unavailable', { reason: t('swap.raw.needWallet') })}</p>}
      <p className="fine">{t('swap.raw.note')}</p>
    </div>
  );
}

function PoolInfo({ cfg, pool }: { cfg: RuntimeConfig; pool: PoolConfig }) {
  const { mode, t } = usePrefs();
  const c0 = tokenOf(cfg, pool.key.currency0);
  const c1 = tokenOf(cfg, pool.key.currency1);
  const hooked = pool.key.hooks !== zeroAddress;
  return (
    <Card title={t('pool.title')} testId="pool-info">
      <Row label={t('pool.pair')}>
        {c0.symbol} / {c1.symbol}
      </Row>
      <Row label={t('pool.fee')}>
        {pool.key.fee / 10_000}% · <Term k="fee-tier" />
      </Row>
      <Row label={t('pool.tickSpacing')}>
        {pool.key.tickSpacing} · <Term k="tick-range" />
      </Row>
      <Row label={t('pool.hooks')} testId="pool-hooks">
        {hooked ? <span className="mono">{short(pool.key.hooks)}</span> : t('pool.noHook')}
      </Row>
      {mode === 'expert' && (
        <div className="kv" data-testid="pool-raw">
          <span>currency0</span>
          <span className="mono">{pool.key.currency0}</span>
          <span>currency1</span>
          <span className="mono">{pool.key.currency1}</span>
          <span>hooks</span>
          <span className="mono">{pool.key.hooks}</span>
        </div>
      )}
      {mode === 'easy' && <p className="fine">{t('pool.easyNote')}</p>}
    </Card>
  );
}

/** Placeholder only: the devstack pools have no hook, so nothing about TradeGuard is shown or simulated. */
function GuardPanel({ pool }: { pool: PoolConfig }) {
  const { mode, t } = usePrefs();
  const hooked = pool.key.hooks !== zeroAddress;
  return (
    <Card title={t('guard.title')} aside={<Badge tone="muted">—</Badge>} testId="guard-panel">
      <p data-testid="guard-status">{hooked ? t('guard.notWired') : t('guard.notAvailable')}</p>
      <p className="fine">{t('guard.noData')}</p>
      {mode === 'easy' && (
        <p className="fine">
          <Term k="tradeguard" /> · <Term k="oracle" /> · <Term k="deviation" /> — {t('guard.easyNote')}
        </p>
      )}
    </Card>
  );
}
