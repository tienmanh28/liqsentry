import { useCallback, useEffect, useMemo, useState } from 'react';
import { zeroAddress } from 'viem';
import { LiqSentryError, formatRatio, priceOf, type IndexClient, type TransactionPlan } from '../../../../packages/sdk/src/index.ts';

type Plans = { approvals: readonly TransactionPlan[]; main: TransactionPlan };
import type { Shared } from '../App.tsx';
import { tokenOf, type PoolConfig } from '../config/runtime.ts';
import {
  RANGE_TEXT,
  createIndex,
  loadPortfolio,
  planBurn,
  planCollect,
  planDecrease,
  planIncrease,
  planMint,
  type PortfolioView,
  type PositionCard,
  type RangePreset,
} from '../app/positions.ts';
import { parseSlippage, parseTokenAmount } from '../app/swap.ts';
import { Badge, Card, Row, TxStatus, fmt, short } from './ui.tsx';

const RANGE_TONE = { IN_RANGE: 'ok', BELOW_RANGE: 'warn', ABOVE_RANGE: 'warn', CLOSED: 'muted', UNKNOWN: 'bad' } as const;

export function PositionsView({ s }: { s: Shared }) {
  const { cfg } = s;
  const client = s.client as unknown as IndexClient;
  const index = useMemo(() => createIndex(cfg), [cfg]);
  const [view, setView] = useState<PortfolioView | undefined>();
  const [loadErr, setLoadErr] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    if (s.account === undefined) return setView(undefined);
    try {
      setLoadErr(undefined);
      const v = await loadPortfolio(client, cfg, index, s.account);
      setView(v);
      s.reportFlags('positions', v.cards.flatMap((c) => c.risk.flags));
    } catch (e) {
      setLoadErr(e instanceof LiqSentryError ? `${e.code}: ${e.message}` : 'could not load positions');
    }
  }, [client, cfg, index, s.account]);
  useEffect(() => {
    setView(undefined);
    void load();
  }, [load, s.refreshKey]);

  const act = async (label: string, build: () => Promise<Plans>) => {
    setError(undefined);
    try {
      await s.run(label, await build());
    } catch (e) {
      setError(e instanceof LiqSentryError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : 'failed');
    }
  };

  if (s.account === undefined) {
    return (
      <Card title="Liquidity positions">
        <p className="muted">Connect a wallet to see the LP NFTs it owns.</p>
      </Card>
    );
  }
  const account = s.account;
  return (
    <div className="grid grid-2">
      <div className="stack">
        <Card
          title="Your LP NFTs"
          aside={
            <button className="btn-ghost" onClick={() => void load()} data-testid="positions-refresh">
              Refresh
            </button>
          }
          testId="positions-card"
        >
          {loadErr !== undefined && <div className="err">{loadErr}</div>}
          {view === undefined && loadErr === undefined && <p className="muted">Scanning PositionManager events…</p>}
          {view !== undefined && (
            <>
              <p className="fine" data-testid="coverage">
                Ownership from ERC-721 events in blocks {view.coverage.from.toString()}–{view.coverage.to?.toString() ?? '—'}, each confirmed with ownerOf at block {view.blockNumber.toString()}.{' '}
                {view.coverage.complete ? 'Scan starts at the deployment block: complete for this local chain.' : 'INCOMPLETE scan: NFTs outside the scanned range would be missing.'}
              </p>
              {view.cards.length === 0 && <p className="muted" data-testid="no-positions">No LP NFT owned by this account.</p>}
              {view.cards.map((c) => (
                <PositionItem key={c.position.tokenId.toString()} s={s} card={c} account={account} act={act} />
              ))}
            </>
          )}
          {error !== undefined && <div className="err" data-testid="position-error">{error}</div>}
        </Card>
      </div>
      <div className="stack">
        <MintForm s={s} act={act} />
        <Card title="Transaction">
          <TxStatus tx={s.tx} onReset={s.resetTx} />
          {s.tx.state === 'IDLE' && <p className="muted">No operation in progress.</p>}
        </Card>
      </div>
    </div>
  );
}

type Act = (label: string, build: () => Promise<Plans>) => Promise<void>;

function PositionItem({ s, card, account, act }: { s: Shared; card: PositionCard; account: `0x${string}`; act: Act }) {
  const { cfg } = s;
  const client = s.client as unknown as IndexClient;
  const p = card.position;
  const t0 = tokenOf(cfg, p.poolKey.currency0);
  const t1 = tokenOf(cfg, p.poolKey.currency1);
  const r = RANGE_TEXT[p.rangeStatus];
  const [pct, setPct] = useState('50');
  const [inc0, setInc0] = useState('');
  const [inc1, setInc1] = useState('');
  const slip = parseSlippage('0.5');
  const bps = slip.ok ? slip.value : 50n;
  const id = p.tokenId;
  const price = p.pool.initialized ? formatRatio(priceOf(p.pool, p.poolKey.currency0, { [p.poolKey.currency0]: t0.decimals, [p.poolKey.currency1]: t1.decimals }), 6) : '—';
  const busy = !s.ready || s.busy;
  const highFlags = card.risk.flags.filter((f) => f.severity !== 'INFO');
  return (
    <article className="pos" data-testid={`position-${id}`}>
      <div className="pos-head">
        <strong>
          #{id.toString()} · {t0.symbol}/{t1.symbol}
        </strong>
        <Badge tone={RANGE_TONE[p.rangeStatus]} testId={`range-${id}`}>
          {r.title}
        </Badge>
      </div>
      <p className="fine">{r.body}</p>
      <Row label="Owner (ERC-721)">{p.owner === account ? 'you' : short(p.owner)}</Row>
      <Row label="Liquidity" testId={`liquidity-${id}`}>
        {p.liquidity.toString()}
      </Row>
      <Row label="Tick range">
        [{p.tickLower}, {p.tickUpper}) · current tick {p.pool.tick}
      </Row>
      <Row label={`Price (${t1.symbol} per ${t0.symbol})`}>{price}</Row>
      <Row label="Principal at this block (est.)">
        {fmt(p.principal.amount0, t0.decimals)} {t0.symbol} + {fmt(p.principal.amount1, t1.decimals)} {t1.symbol}
      </Row>
      <Row label="Uncollected fees (at block)" testId={`fees-${id}`}>
        {fmt(p.uncollectedFees.amount0, t0.decimals, 8)} {t0.symbol} + {fmt(p.uncollectedFees.amount1, t1.decimals)} {t1.symbol}
      </Row>
      <Row label="Approved address">{p.approved === zeroAddress ? 'none' : short(p.approved)}</Row>
      {highFlags.length > 0 && (
        <div className="flags">
          {highFlags.map((f) => (
            <Badge key={f.code} tone={f.severity === 'HIGH' ? 'bad' : 'warn'}>
              {f.code}
            </Badge>
          ))}
        </div>
      )}
      <p className="fine">Read at block {p.blockNumber.toString()}. Amounts are what an immediate transaction would see, not a promise; the context is re-read from chain before every action.</p>
      <div className="actions">
        <button className="btn" disabled={busy || p.liquidity === 0n} onClick={() => void act(`Collect fees #${id}`, () => planCollect(client, cfg, account, id))} data-testid={`collect-${id}`}>
          Collect fees
        </button>
        <span className="inline">
          <input className="small" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Percent to remove" data-testid={`decrease-pct-${id}`} />%
          <button className="btn" disabled={busy || p.liquidity === 0n} onClick={() => void act(`Decrease #${id} by ${pct}%`, () => planDecrease(client, cfg, account, id, Number(pct), bps))} data-testid={`decrease-${id}`}>
            Remove
          </button>
        </span>
        <span className="inline">
          <input className="small" value={inc0} onChange={(e) => setInc0(e.target.value)} placeholder={t0.symbol} aria-label={`Add ${t0.symbol}`} />
          <input className="small" value={inc1} onChange={(e) => setInc1(e.target.value)} placeholder={t1.symbol} aria-label={`Add ${t1.symbol}`} />
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              void act(`Increase #${id}`, async () => {
                const a0 = inc0.trim() === '' ? 0n : parseOrThrow(inc0, t0.decimals);
                const a1 = inc1.trim() === '' ? 0n : parseOrThrow(inc1, t1.decimals);
                return planIncrease(client, cfg, account, id, a0, a1, bps);
              })
            }
            data-testid={`increase-${id}`}
          >
            Add
          </button>
        </span>
        <button className="btn btn-danger" disabled={busy} onClick={() => void act(`Burn #${id}`, () => planBurn(client, cfg, account, id, bps))} data-testid={`burn-${id}`}>
          {p.liquidity === 0n ? 'Burn NFT' : 'Withdraw all & burn'}
        </button>
      </div>
    </article>
  );
}

function parseOrThrow(text: string, decimals: number): bigint {
  const a = parseTokenAmount(text, decimals);
  if (!a.ok) throw new LiqSentryError('INVALID_INPUT', a.error);
  return a.value;
}

function MintForm({ s, act }: { s: Shared; act: Act }) {
  const { cfg } = s;
  const client = s.client as unknown as IndexClient;
  const [poolIdx, setPoolIdx] = useState(0);
  const pool = (cfg.pools[poolIdx] ?? cfg.pools[0]) as PoolConfig;
  const [preset, setPreset] = useState<RangePreset>('MEDIUM');
  const [b0, setB0] = useState('');
  const [b1, setB1] = useState('');
  const t0 = tokenOf(cfg, pool.key.currency0);
  const t1 = tokenOf(cfg, pool.key.currency1);
  const account = s.account;
  return (
    <Card title="Open a new position" testId="mint-card">
      <label className="field">
        Pool
        <select value={poolIdx} onChange={(e) => setPoolIdx(Number(e.target.value))} data-testid="mint-pool">
          {cfg.pools.map((p, i) => (
            <option key={p.name} value={i}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div className="seg" role="radiogroup" aria-label="Range">
        {(['NARROW', 'MEDIUM', 'WIDE'] as const).map((k) => (
          <button key={k} className={preset === k ? 'seg-on' : ''} onClick={() => setPreset(k)} data-testid={`preset-${k}`}>
            {k === 'NARROW' ? '±1%' : k === 'MEDIUM' ? '±5%' : '±20%'}
          </button>
        ))}
      </div>
      <label className="field">
        Max {t0.symbol}
        <input inputMode="decimal" value={b0} onChange={(e) => setB0(e.target.value)} data-testid="mint-amount0" />
      </label>
      <label className="field">
        Max {t1.symbol}
        <input inputMode="decimal" value={b1} onChange={(e) => setB1(e.target.value)} data-testid="mint-amount1" />
      </label>
      <p className="fine">
        Liquidity is the largest amount your budgets allow around the current price; the contract may pull up to +0.5% slippage above the computed deposit. The NFT is minted to your connected account.
      </p>
      <button
        className="btn btn-primary"
        disabled={!s.ready || s.busy || account === undefined}
        onClick={() =>
          void act(`Mint ${pool.name} (${preset.toLowerCase()})`, async () => {
            if (account === undefined) throw new LiqSentryError('MISSING_REQUIRED_DATA', 'connect a wallet');
            const a0 = b0.trim() === '' ? 0n : parseOrThrow(b0, t0.decimals);
            const a1 = b1.trim() === '' ? 0n : parseOrThrow(b1, t1.decimals);
            const r = await planMint(client, cfg, account, { pool, preset, budget0: a0, budget1: a1, slippageBps: 50n });
            return { approvals: r.approvals, main: r.main };
          })
        }
        data-testid="mint-submit"
      >
        Review & mint
      </button>
    </Card>
  );
}
