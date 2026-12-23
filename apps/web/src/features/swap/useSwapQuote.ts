import { useEffect, useState } from 'react';
import type { Address } from 'viem';
import { quoteRiskFlags, type QuoteResult } from '../../../../../packages/sdk/src/index.ts';
import type { Shared } from '../../App.tsx';
import type { PoolConfig } from '../../config/runtime.ts';
import { QUOTE_SOURCE } from '../../app/riskSignals.ts';
import { balanceOf, getQuote, headForQuote, isQuoteStale, parseTokenAmount, planSwap, QUOTE_LIMITS } from '../../app/swap.ts';
import type { Slippage } from '../../lib/slippage.ts';
import { errorText, sdkErrorText } from '../../lib/errors.ts';
import { isQuoteOutdated, useQuoteOutdated } from '../../lib/quoteClock.ts';
import { findHookRevert, type HookRevert } from '../../lib/tradeguardErrors.ts';
import type { Plans } from '../liquidity/types.ts';

export type Head = { number: bigint; timestamp: bigint };
export type SwapPreview = { readonly plans: Plans; readonly head: Head; readonly deadline: bigint } | { readonly error: string };

type Inputs = {
  s: Shared;
  pool: PoolConfig;
  tokenIn: Address;
  tokenOut: Address;
  mode: 'EXACT_INPUT' | 'EXACT_OUTPUT';
  amount: ReturnType<typeof parseTokenAmount>;
  slip: Slippage;
  /** Any change invalidates the quote (it would no longer match the plan). */
  resetKey: readonly unknown[];
};

/** Quote, chain head, balances, risk flags and the read-only plan preview for the swap page. No UI. */
export function useSwapQuote({ s, pool, tokenIn, tokenOut, mode, amount, slip, resetKey }: Inputs) {
  const { cfg, client } = s;
  const [quote, setQuote] = useState<QuoteResult | undefined>();
  const [quoteErr, setQuoteErr] = useState<string | undefined>();
  const [quoteRevert, setQuoteRevert] = useState<HookRevert | undefined>();
  /** Browser time (ms) at which the quote was fetched; see lib/quoteClock.ts. */
  const [quotedAt, setQuotedAt] = useState<number | undefined>();
  const [polledHead, setPolledHead] = useState<Head | undefined>();
  const [balances, setBalances] = useState<{ in: bigint; out: bigint } | undefined>();
  const [preview, setPreview] = useState<SwapPreview | undefined>();

  // Any input or account change invalidates the quote (it would no longer match the plan).
  useEffect(() => {
    setQuote(undefined);
    setQuotedAt(undefined);
    setQuoteErr(undefined);
    setQuoteRevert(undefined);
  }, resetKey);

  useEffect(() => {
    let live = true;
    const tick = async () => {
      const b = await client.getBlock({ blockTag: 'latest' });
      if (live) setPolledHead((h) => (h !== undefined && h.number === b.number ? h : { number: b.number, timestamp: b.timestamp }));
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

  const head = quote !== undefined && polledHead !== undefined ? headForQuote(quote, polledHead) : polledHead;
  const chainStale = quote !== undefined && head !== undefined && isQuoteStale(quote, head);
  const clockStale = useQuoteOutdated(quote === undefined ? undefined : quotedAt);
  const stale = chainStale || clockStale;
  const flags = quote !== undefined && head !== undefined ? quoteRiskFlags(quote, head, QUOTE_LIMITS) : [];
  const flagKey = flags.map((f) => f.code).join(',');
  useEffect(() => s.reportFlags(QUOTE_SOURCE, flags), [flagKey]);

  // Read-only preview of the plan, built by the SAME planSwap used on submit (display only; the
  // submit path rebuilds the plan at the latest block exactly as before).
  useEffect(() => {
    setPreview(undefined);
    if (quote === undefined || head === undefined || s.account === undefined) return;
    let live = true;
    const h = head;
    planSwap(client, cfg, s.account, quote, h)
      .then((plans) => live && setPreview({ plans, head: h, deadline: plans.deadline }))
      .catch((e: unknown) => live && setPreview({ error: errorText(e, 'preview failed') }));
    return () => {
      live = false;
    };
  }, [client, cfg, quote, head?.number, s.account, s.refreshKey]);

  const fetchQuote = async () => {
    setQuoteErr(undefined);
    setQuoteRevert(undefined);
    if (!amount.ok || !slip.ok) return;
    try {
      const q = await getQuote(client, cfg, { pool, tokenIn, mode, amount: amount.value, slippageBps: slip.bps });
      setQuote(q);
      setQuotedAt(Date.now());
    } catch (e) {
      setQuoteErr(sdkErrorText(e, 'quote failed'));
      setQuoteRevert(findHookRevert(e));
    }
  };

  /** Click-time check: the timer-driven `stale` can lag by a render. */
  const isOutdatedNow = () => stale || (quote !== undefined && isQuoteOutdated(quotedAt));

  return { quote, setQuote, quoteErr, quoteRevert, head, balances, preview, stale, isOutdatedNow, fetchQuote };
}
