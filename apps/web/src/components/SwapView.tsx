import { useEffect, useState } from 'react';
import type { Address } from 'viem';
import { LiqSentryError, quoteRiskFlags, type QuoteResult } from '../../../../packages/sdk/src/index.ts';
import type { Shared } from '../App.tsx';
import { tokenOf, type PoolConfig } from '../config/runtime.ts';
import { balanceOf, getQuote, isQuoteStale, parseSlippage, parseTokenAmount, planSwap, QUOTE_LIMITS } from '../app/swap.ts';
import { Badge, Card, Row, TxStatus, fmt, short } from './ui.tsx';

export function SwapView({ s }: { s: Shared }) {
  const { cfg, client } = s;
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
      if (live) setHead({ number: b.number, timestamp: b.timestamp });
      if (s.account !== undefined) {
        const [bi, bo] = await Promise.all([balanceOf(client, tokenIn, s.account), balanceOf(client, tokenOut, s.account)]);
        if (live) setBalances({ in: bi, out: bo });
      } else if (live) setBalances(undefined);
    };
    void tick();
    const t = setInterval(() => void tick(), 4_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [client, tokenIn, tokenOut, s.account, s.refreshKey]);

  const stale = quote !== undefined && head !== undefined && isQuoteStale(quote, head);
  const flags = quote !== undefined && head !== undefined ? quoteRiskFlags(quote, head, QUOTE_LIMITS) : [];
  const flagKey = flags.map((f) => f.code).join(',');
  useEffect(() => s.reportFlags('swap quote', flags), [flagKey]);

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
  return (
    <div className="grid">
      <Card title="Swap" aside={<Badge tone="info">Uniswap v4 · official contracts</Badge>} testId="swap-card">
        <label className="field">
          Pool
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
            <span className="muted">You pay</span>
            <strong data-testid="token-in">{tin.symbol}</strong>
            <span className="muted" data-testid="balance-in">
              balance {balances === undefined ? '—' : fmt(balances.in, tin.decimals)}
            </span>
          </div>
          <button className="btn-ghost flip" onClick={() => setInIsCurrency0((v) => !v)} aria-label="Flip direction" data-testid="flip">
            ⇅
          </button>
          <div className="token-box">
            <span className="muted">You receive</span>
            <strong data-testid="token-out">{tout.symbol}</strong>
            <span className="muted" data-testid="balance-out">
              balance {balances === undefined ? '—' : fmt(balances.out, tout.decimals)}
            </span>
          </div>
        </div>
        <div className="seg" role="radiogroup" aria-label="Mode">
          <button className={mode === 'EXACT_INPUT' ? 'seg-on' : ''} onClick={() => setMode('EXACT_INPUT')} data-testid="mode-in">
            Exact {tin.symbol} in
          </button>
          <button className={mode === 'EXACT_OUTPUT' ? 'seg-on' : ''} onClick={() => setMode('EXACT_OUTPUT')} data-testid="mode-out">
            Exact {tout.symbol} out
          </button>
        </div>
        <label className="field">
          Amount ({amountToken.symbol})
          <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0.0" data-testid="amount" aria-invalid={amountText !== '' && !amount.ok} />
        </label>
        {amountText !== '' && !amount.ok && <div className="err" data-testid="amount-error">{amount.error}</div>}
        <label className="field">
          Max slippage (%)
          <input inputMode="decimal" value={slipText} onChange={(e) => setSlipText(e.target.value)} data-testid="slippage" />
        </label>
        {!slip.ok && <div className="err">{slip.error}</div>}
        <button className="btn" onClick={() => void fetchQuote()} disabled={!amount.ok || !slip.ok} data-testid="get-quote">
          {quote === undefined ? 'Get quote' : 'Refresh quote'}
        </button>
        {quoteErr !== undefined && <div className="err" data-testid="quote-error">{quoteErr}</div>}
        {quote !== undefined && (
          <div className="quote" data-testid="quote">
            <Row label={mode === 'EXACT_INPUT' ? 'Quoted output' : 'Quoted input'} testId="quoted-amount">
              {fmt(quote.quotedAmount, mode === 'EXACT_INPUT' ? tout.decimals : tin.decimals)} {mode === 'EXACT_INPUT' ? tout.symbol : tin.symbol}
            </Row>
            {'minAmountOut' in quote.limit && (
              <Row label="Minimum received (on-chain limit)" testId="min-received">
                {fmt(quote.limit.minAmountOut, tout.decimals)} {tout.symbol}
              </Row>
            )}
            {'maxAmountIn' in quote.limit && (
              <Row label="Maximum spent (on-chain limit)" testId="max-spent">
                {fmt(quote.limit.maxAmountIn, tin.decimals)} {tin.symbol}
              </Row>
            )}
            <Row label="Slippage tolerance">{Number(quote.slippageBps) / 100}%</Row>
            <Row label="Recipient">{s.account === undefined ? 'connected account' : `${short(s.account)} (you)`}</Row>
            <Row label="Quoted at block" testId="quote-block">
              {quote.blockNumber.toString()} {stale ? <Badge tone="bad" testId="quote-stale">STALE — refresh</Badge> : <Badge tone="ok">fresh</Badge>}
            </Row>
            <p className="fine">
              Quote from the official V4Quoter (eth_call) for block {quote.blockNumber.toString()}. Prices can move before your transaction is mined; the minimum/maximum above is enforced by the contract.
            </p>
          </div>
        )}
        {insufficient && <div className="err" data-testid="insufficient">Insufficient {tin.symbol} balance for this swap</div>}
        <button className="btn btn-primary" onClick={() => void swap()} disabled={!canSwap} data-testid="swap-submit">
          {!s.ready ? 'Connect a wallet on chain 31337' : s.busy ? 'Transaction in progress…' : stale ? 'Quote stale — refresh' : 'Review & swap'}
        </button>
        <p className="fine">
          Swaps pay you only (recipient = connected account). Approvals are exact amounts with a 10-minute Permit2 expiry. A passing simulation is not a guarantee of success.
        </p>
        {error !== undefined && <div className="err" data-testid="swap-error">{error}</div>}
        <TxStatus tx={s.tx} onReset={s.resetTx} />
      </Card>
    </div>
  );
}
