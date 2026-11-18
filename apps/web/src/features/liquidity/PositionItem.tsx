import { zeroAddress } from 'viem';
import { LiqSentryError } from '../../../../../packages/sdk/src/index.ts';
import { parseOrThrow } from '../../lib/amounts.ts';
import { asIndexClient } from '../../lib/indexClient.ts';
import { formatRatio, priceOf, type RangeStatus } from '../../../../../packages/sdk/src/index.ts';
import type { Shared } from '../../App.tsx';
import { tokenOf } from '../../config/runtime.ts';
import { planBurn, planCollect, planDecrease, planIncrease, type PositionCard } from '../../app/positions.ts';
import { lpActions } from '../../app/lpView.ts';
import { parseTokenAmount } from '../../app/swap.ts';
import type { LpSlippage } from '../../lib/slippage.ts';
import type { useRowInputs } from './useRowInputs.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import type { StringKey } from '../../i18n/strings.ts';
import { Fold } from '../../components/Fold.tsx';
import { Term } from '../../components/Term.tsx';
import { Badge, Row, fmt, short } from '../../components/ui.tsx';
import { RangeBar } from './RangeBar.tsx';
import { ActionPreview } from './ActionPreview.tsx';
import { riskKey } from '../risk/riskText.ts';
import type { Act } from './types.ts';

const RANGE_TONE = { IN_RANGE: 'ok', BELOW_RANGE: 'warn', ABOVE_RANGE: 'warn', CLOSED: 'muted', UNKNOWN: 'bad' } as const;
const RANGE_TITLE: Readonly<Record<RangeStatus, StringKey>> = {
  IN_RANGE: 'range.title.IN_RANGE',
  BELOW_RANGE: 'range.title.BELOW_RANGE',
  ABOVE_RANGE: 'range.title.ABOVE_RANGE',
  CLOSED: 'range.title.CLOSED',
  UNKNOWN: 'range.title.UNKNOWN',
};
const RANGE_BODY: Readonly<Record<RangeStatus, StringKey>> = {
  IN_RANGE: 'range.body.IN_RANGE',
  BELOW_RANGE: 'range.body.BELOW_RANGE',
  ABOVE_RANGE: 'range.body.ABOVE_RANGE',
  CLOSED: 'range.body.CLOSED',
  UNKNOWN: 'range.body.UNKNOWN',
};

/**
 * One LP NFT. Both modes show the same status, warnings and buttons; Easy adds explanations and
 * Expert adds raw values. Collect / remove / burn are enabled by lpActions() only, which has no
 * oracle or TradeGuard input (FR-010/011).
 */
export function PositionItem({ s, card, account, act, slip, rows }: { s: Shared; card: PositionCard; account: `0x${string}`; act: Act; slip: LpSlippage; rows: ReturnType<typeof useRowInputs> }) {
  const { cfg } = s;
  const { mode, t } = usePrefs();
  const easy = mode === 'easy';
  const client = asIndexClient(s.client);
  const p = card.position;
  const t0 = tokenOf(cfg, p.poolKey.currency0);
  const t1 = tokenOf(cfg, p.poolKey.currency1);
  const id = p.tokenId;
  // Typed values live above the list (keyed by tokenId): a list reload never wipes them.
  const { pct, inc0, inc1 } = rows.get(id);
  const setPct = (v: string) => rows.patch(id, { pct: v });
  const setInc0 = (v: string) => rows.patch(id, { inc0: v });
  const setInc1 = (v: string) => rows.patch(id, { inc1: v });
  const bps = slip.ok ? slip.bps : 0n;
  const needSlip = (): bigint => {
    if (!slip.ok) throw new LiqSentryError('INVALID_INPUT', 'slippage is not valid');
    return slip.bps;
  };
  const price = p.pool.initialized ? formatRatio(priceOf(p.pool, p.poolKey.currency0, { [p.poolKey.currency0]: t0.decimals, [p.poolKey.currency1]: t1.decimals }), 6) : '—';
  const base = lpActions({ ready: s.ready, busy: s.busy, liquidity: p.liquidity });
  // Only the actions that take a slippage are gated by it; collect never is (FR-010/011).
  const can = { ...base, decrease: base.decrease && slip.ok, increase: base.increase && slip.ok, burn: base.burn && slip.ok };
  // The preview and the button run the SAME builders (the click rebuilds at the latest block).
  const buildCollect = () => planCollect(client, cfg, account, id);
  const buildDecrease = () => planDecrease(client, cfg, account, id, Number(pct), needSlip());
  const buildIncrease = async () => {
    const a0 = inc0.trim() === '' ? 0n : parseOrThrow(inc0, t0.decimals);
    const a1 = inc1.trim() === '' ? 0n : parseOrThrow(inc1, t1.decimals);
    return planIncrease(client, cfg, account, id, a0, a1, needSlip());
  };
  const buildBurn = () => planBurn(client, cfg, account, id, needSlip());
  const pctOk = slip.ok && /^\d+$/.test(pct.trim()) && Number(pct) >= 1 && Number(pct) <= 100;
  const q0 = inc0.trim() === '' ? undefined : parseTokenAmount(inc0, t0.decimals);
  const q1 = inc1.trim() === '' ? undefined : parseTokenAmount(inc1, t1.decimals);
  const incOk = slip.ok && (q0 !== undefined || q1 !== undefined) && q0?.ok !== false && q1?.ok !== false;
  // Secondary facts: folded in Easy, plain rows in Expert (same information, same values).
  const detailRows = (
    <>
      <Row label={t('lp.pos.approved')}>{p.approved === zeroAddress ? t('lp.pos.none') : short(p.approved)}</Row>
      <Row label={t('lp.pos.owner')}>{p.owner === account ? t('lp.pos.you') : short(p.owner)}</Row>
      <Row label={t(easy ? 'lp.pos.liquidity.easy' : 'lp.pos.liquidity.expert')} testId={`liquidity-${id}`}>
        {p.liquidity.toString()}
      </Row>
      <Row label={t('lp.pos.price', { quote: t1.symbol, base: t0.symbol })}>{price}</Row>
      <p className="fine">{t('lp.pos.readAt', { block: p.blockNumber })}</p>
    </>
  );
  const details = easy ? (
    <Fold title={t('fold.posDetails')} testId={`position-details-${id}`}>
      {detailRows}
    </Fold>
  ) : (
    detailRows
  );
  // A confirmed transaction resets the row; a rejected / failed one keeps what the user typed.
  const clearIfOk = async (run: Promise<boolean>) => {
    if (await run) rows.clear(id);
  };
  const highFlags = card.risk.flags.filter((f) => f.severity !== 'INFO');
  return (
    <article className="pos" data-testid={`position-${id}`} data-range={p.rangeStatus}>
      <div className="pos-head">
        <strong>
          #{id.toString()} · {t0.symbol}/{t1.symbol}
        </strong>
        <Badge tone={RANGE_TONE[p.rangeStatus]} testId={`range-${id}`}>
          {t(RANGE_TITLE[p.rangeStatus])}
        </Badge>
      </div>
      <p className="fine">{t(RANGE_BODY[p.rangeStatus])}</p>
      {p.pool.initialized && (
        <RangeBar
          tick={p.pool.tick}
          tickLower={p.tickLower}
          tickUpper={p.tickUpper}
          decimals0={t0.decimals}
          decimals1={t1.decimals}
          base={t0.symbol}
          quote={t1.symbol}
          testId={`rangebar-${id}`}
        />
      )}
      <Row label={t('lp.pos.principal')}>
        {fmt(p.principal.amount0, t0.decimals)} {t0.symbol} + {fmt(p.principal.amount1, t1.decimals)} {t1.symbol}
      </Row>
      <Row label={t('lp.pos.fees')} testId={`fees-${id}`}>
        {fmt(p.uncollectedFees.amount0, t0.decimals, 8)} {t0.symbol} + {fmt(p.uncollectedFees.amount1, t1.decimals)} {t1.symbol}
      </Row>
      {details}
      {easy ? (
        <p className="fine terms">
          <Term k="lp-nft" /> · <Term k="tick-range" /> · <Term k="liquidity" />
        </p>
      ) : (
        <div className="kv" data-testid={`position-raw-${id}`}>
          <span>tokenId</span>
          <span className="mono">{id.toString()}</span>
          <span>{t('lp.raw.tickLower')}</span>
          <span className="mono">{p.tickLower}</span>
          <span>{t('lp.raw.tickUpper')}</span>
          <span className="mono">{p.tickUpper}</span>
          <span>{t('lp.raw.tick')}</span>
          <span className="mono">{p.pool.tick}</span>
          <span>{t('lp.raw.poolId')}</span>
          <span className="mono">{p.pool.poolId}</span>
          <span>{t('lp.raw.owner')}</span>
          <span className="mono">{p.owner}</span>
          <span>{t('lp.raw.approved')}</span>
          <span className="mono">{p.approved}</span>
        </div>
      )}
      {highFlags.length > 0 && (
        <>
          <div className="flags">
            {highFlags.map((f) => (
              <Badge key={f.code} tone={f.severity === 'HIGH' ? 'bad' : 'warn'} testId={`pos-flag-${id}-${f.code}`}>
                {mode === 'easy' ? t(riskKey('name', f.code)) : f.code}
              </Badge>
            ))}
          </div>
          <p className="fine">{t('lp.pos.flagsNote')}</p>
        </>
      )}
      <div className="actions">
        <button className="btn" disabled={!can.collect} onClick={() => void act(t('lp.op.collect', { id }), buildCollect)} data-testid={`collect-${id}`}>
          {t('lp.act.collect')}
        </button>
        <span className="inline">
          <input className="small" value={pct} onChange={(e) => setPct(e.target.value)} aria-label={t('lp.act.pct')} data-testid={`decrease-pct-${id}`} />%
          <button
            className="btn"
            disabled={!can.decrease}
            onClick={() => void clearIfOk(act(t('lp.op.decrease', { id, pct }), buildDecrease))}
            data-testid={`decrease-${id}`}
          >
            {t('lp.act.decrease')}
          </button>
        </span>
        <span className="inline">
          <input className="small" value={inc0} onChange={(e) => setInc0(e.target.value)} placeholder={t0.symbol} aria-label={t('lp.act.add', { symbol: t0.symbol })} />
          <input className="small" value={inc1} onChange={(e) => setInc1(e.target.value)} placeholder={t1.symbol} aria-label={t('lp.act.add', { symbol: t1.symbol })} />
          <button
            className="btn"
            disabled={!can.increase}
            onClick={() => void clearIfOk(act(t('lp.op.increase', { id }), buildIncrease))}
            data-testid={`increase-${id}`}
          >
            {t('lp.act.increase')}
          </button>
        </span>
        <button className="btn btn-danger" disabled={!can.burn} onClick={() => void act(t('lp.op.burn', { id }), buildBurn)} data-testid={`burn-${id}`}>
          {p.liquidity === 0n ? t('lp.act.burnEmpty') : t('lp.act.burn')}
        </button>
      </div>
      <ActionPreview s={s} kind="collect" id={id} t0={t0} t1={t1} build={buildCollect} inputsOk deps={[]} slipPct={slip.ok ? slip.pct : '—'} />
      <ActionPreview s={s} kind="decrease" id={id} t0={t0} t1={t1} build={buildDecrease} inputsOk={pctOk} deps={[pct, bps]} slipPct={slip.ok ? slip.pct : '—'} />
      <ActionPreview s={s} kind="increase" id={id} t0={t0} t1={t1} build={buildIncrease} inputsOk={incOk} deps={[inc0, inc1, bps]} slipPct={slip.ok ? slip.pct : '—'} />
      <ActionPreview s={s} kind="burn" id={id} t0={t0} t1={t1} build={buildBurn} inputsOk={slip.ok} deps={[bps]} slipPct={slip.ok ? slip.pct : '—'} />
      {easy && (
        <Fold title={t('fold.actionsHelp')} testId={`actions-help-fold-${id}`}>
          <p className="fine" data-testid={`actions-help-${id}`}>
            <Term k="collect" /> · <Term k="decrease" /> · <Term k="burn" /> — {t('lp.act.help')}
          </p>
        </Fold>
      )}
    </article>
  );
}
