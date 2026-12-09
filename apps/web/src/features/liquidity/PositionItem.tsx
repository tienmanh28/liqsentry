import { useEffect, useRef, useState } from 'react';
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
import { Badge, Row, fmt, fmtCeil, short } from '../../components/ui.tsx';
import { feeDigits } from '../../lib/format.ts';
import { gateRebuilt, type AmountPair } from '../../lib/planDrift.ts';
import { useRiskConfirm } from '../../components/PlanRiskBanner.tsx';
import { RangeBar } from './RangeBar.tsx';
import { ActionPreview } from './ActionPreview.tsx';
import type { LpPreview } from '../../app/positions.ts';
import { riskKey } from '../risk/riskText.ts';
import type { Act, Plans } from './types.ts';

/** The actions whose plan carries a min / max bound from the pool price (R-09); collect has none. */
type DriftKind = 'increase' | 'decrease' | 'burn';
type RiskKind = DriftKind | 'collect';
type Built = { approvals: Plans['approvals']; main: Plans['main']; preview: LpPreview };
type Drift = { readonly shown: AmountPair; readonly rebuilt: AmountPair };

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
  const slipCan = { ...base, decrease: base.decrease && slip.ok, increase: base.increase && slip.ok, burn: base.burn && slip.ok };
  // The preview and the button run the SAME builders (the click rebuilds at the latest block).
  const buildCollect = () => planCollect(client, cfg, account, id);
  const buildDecrease = () => planDecrease(client, cfg, account, id, Number(pct), needSlip());
  const buildIncrease = async () => {
    const a0 = inc0.trim() === '' ? 0n : parseOrThrow(inc0, t0.decimals);
    const a1 = inc1.trim() === '' ? 0n : parseOrThrow(inc1, t1.decimals);
    return planIncrease(client, cfg, account, id, a0, a1, needSlip());
  };
  const buildBurn = () => planBurn(client, cfg, account, id, needSlip());
  // R-09 (B-I5 of mint, for increase / decrease / burn): the amounts the user can see in the opened preview (or in the
  // notice they are accepting) are compared with the plan rebuilt at click time. A change above the slippage stops
  // there: nothing goes to the wallet, the old and new amounts are shown and a second click is required.
  const shown = useRef<Partial<Record<DriftKind, AmountPair | undefined>>>({});
  const [drift, setDrift] = useState<Partial<Record<DriftKind, Drift>>>({});
  const [nonce, setNonce] = useState(0);
  useEffect(() => setDrift({}), [pct, inc0, inc1, slip.ok ? slip.bps : -1n]);
  // R-10 / R2-01: per action, the plan the user sees (opened preview, or the plan rebuilt at click time awaiting
  // confirmation) and its confirmation, through the shared helper (same as Swap and Mint). A HIGH plan keeps that action's
  // button locked until it is confirmed; a new preview (re-read, drift nonce), row input, account or refresh drops it.
  const [seenPlans, setSeenPlans] = useState<Partial<Record<RiskKind, Plans>>>({});
  const plansBy = (kind: RiskKind) => (v: Plans | undefined) => setSeenPlans((m) => (m[kind] === v ? m : { ...m, [kind]: v }));
  const riskScope = (kind: RiskKind) => ({ preview: seenPlans[kind], account, refreshKey: s.refreshKey, inputs: [pct, inc0, inc1, bps, slip.ok, nonce] });
  const confirm: Readonly<Record<RiskKind, ReturnType<typeof useRiskConfirm>>> = {
    collect: useRiskConfirm(riskScope('collect')),
    decrease: useRiskConfirm(riskScope('decrease')),
    increase: useRiskConfirm(riskScope('increase')),
    burn: useRiskConfirm(riskScope('burn')),
  };
  const lockedBy = (kind: RiskKind) => confirm[kind].locked;
  /** The plan actually sent is checked, not the preview: a HIGH plan the user did not confirm is held and shown. */
  const riskChecked = (kind: RiskKind, r: Plans): Plans | undefined => confirm[kind].check({ approvals: r.approvals, main: r.main });
  const can = {
    ...slipCan,
    collect: slipCan.collect && !lockedBy('collect'),
    decrease: slipCan.decrease && !lockedBy('decrease'),
    increase: slipCan.increase && !lockedBy('increase'),
    burn: slipCan.burn && !lockedBy('burn'),
  };
  const seenBy = (kind: DriftKind) => (v: AmountPair | undefined) => {
    shown.current[kind] = v;
  };
  const gated = (kind: DriftKind, build: () => Promise<Built>) => async () => {
    const r = await build();
    const d = gateRebuilt(drift[kind]?.rebuilt ?? shown.current[kind], r.preview, needSlip());
    if (d.drifted) {
      setDrift((m) => ({ ...m, [kind]: { shown: d.shown, rebuilt: d.rebuilt } }));
      setNonce((n) => n + 1); // the preview re-reads, so it shows the new amounts too
      return undefined;
    }
    setDrift(({ [kind]: _done, ...rest }) => rest);
    return riskChecked(kind, r);
  };
  const driftNotice = (kind: DriftKind) => {
    const d = drift[kind];
    if (d === undefined) return null;
    const f = kind === 'increase' ? fmtCeil : fmt;
    const tid = `lp-drift-${kind}-${id}`;
    return (
      <div className="banner banner-warn" role="alert" data-testid={tid} key={kind}>
        <strong>{t(kind === 'increase' ? 'lp.drift.title.max' : 'lp.drift.title.min')}</strong>
        <p className="fine">
          {t('lp.drift.body', {
            old0: f(d.shown.amount0, t0.decimals),
            old1: f(d.shown.amount1, t1.decimals),
            new0: f(d.rebuilt.amount0, t0.decimals),
            new1: f(d.rebuilt.amount1, t1.decimals),
            t0: t0.symbol,
            t1: t1.symbol,
          })}
        </p>
        {!easy && (
          <p className="fine mono" data-testid={`${tid}-raw`}>
            {t('lp.drift.raw', {
              raw_old0: d.shown.amount0.toString(),
              raw_old1: d.shown.amount1.toString(),
              raw_new0: d.rebuilt.amount0.toString(),
              raw_new1: d.rebuilt.amount1.toString(),
              slip: slip.ok ? slip.pct : '—',
            })}
          </p>
        )}
      </div>
    );
  };
  const label = (kind: DriftKind, normal: string) => (lockedBy(kind) ? t('plan.risk.locked') : drift[kind] !== undefined ? t('lp.act.confirmDrift') : normal);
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
        {fmt(p.uncollectedFees.amount0, t0.decimals, feeDigits(t0.decimals))} {t0.symbol} + {fmt(p.uncollectedFees.amount1, t1.decimals, feeDigits(t1.decimals))} {t1.symbol}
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
        <button className="btn" disabled={!can.collect} onClick={() => void act(t('lp.op.collect', { id }), async () => riskChecked('collect', await buildCollect()))} data-testid={`collect-${id}`}>
          {lockedBy('collect') ? t('plan.risk.locked') : t('lp.act.collect')}
        </button>
        <span className="inline">
          <input className="small" value={pct} onChange={(e) => setPct(e.target.value)} aria-label={t('lp.act.pct')} data-testid={`decrease-pct-${id}`} />%
          <button
            className="btn"
            disabled={!can.decrease}
            onClick={() => void clearIfOk(act(t('lp.op.decrease', { id, pct }), gated('decrease', buildDecrease)))}
            data-testid={`decrease-${id}`}
          >
            {label('decrease', t('lp.act.decrease'))}
          </button>
        </span>
        {/* P7-6c-4: this row may wrap (the button drops below) so nothing sticks out past the card at 320/360 px;
            the two labels stay side by side in their own non-wrapping group and shrink as before */}
        <span className="inline inline-wrap">
          <span className="inline">
            {/* P7-6c-3: a visible label tied by htmlFor/id; the placeholder is a hint only, never the label */}
            <label className="field" htmlFor={`increase-amount0-${id}`}>
              {t('lp.act.addTo', { symbol: t0.symbol })}
              <input id={`increase-amount0-${id}`} className="small" value={inc0} onChange={(e) => setInc0(e.target.value)} placeholder={t0.symbol} />
            </label>
            <label className="field" htmlFor={`increase-amount1-${id}`}>
              {t('lp.act.addTo', { symbol: t1.symbol })}
              <input id={`increase-amount1-${id}`} className="small" value={inc1} onChange={(e) => setInc1(e.target.value)} placeholder={t1.symbol} />
            </label>
          </span>
          <button
            className="btn"
            disabled={!can.increase}
            onClick={() => void clearIfOk(act(t('lp.op.increase', { id }), gated('increase', buildIncrease)))}
            data-testid={`increase-${id}`}
          >
            {label('increase', t('lp.act.increase'))}
          </button>
        </span>
        <button className="btn btn-danger" disabled={!can.burn} onClick={() => void act(t('lp.op.burn', { id }), gated('burn', buildBurn))} data-testid={`burn-${id}`}>
          {label('burn', p.liquidity === 0n ? t('lp.act.burnEmpty') : t('lp.act.burn'))}
        </button>
      </div>
      {(['increase', 'decrease', 'burn'] as const).map(driftNotice)}
      <ActionPreview risk={confirm.collect.risk} riskAck={confirm.collect.ack} onPlans={plansBy('collect')} onAck={confirm.collect.onAck} s={s} kind="collect" id={id} t0={t0} t1={t1} build={buildCollect} inputsOk deps={[]} slipPct={slip.ok ? slip.pct : '—'} />
      <ActionPreview risk={confirm.decrease.risk} riskAck={confirm.decrease.ack} onPlans={plansBy('decrease')} onAck={confirm.decrease.onAck} s={s} kind="decrease" id={id} t0={t0} t1={t1} build={buildDecrease} inputsOk={pctOk} deps={[pct, bps, nonce]} slipPct={slip.ok ? slip.pct : '—'} onShown={seenBy('decrease')} />
      <ActionPreview risk={confirm.increase.risk} riskAck={confirm.increase.ack} onPlans={plansBy('increase')} onAck={confirm.increase.onAck} s={s} kind="increase" id={id} t0={t0} t1={t1} build={buildIncrease} inputsOk={incOk} deps={[inc0, inc1, bps, nonce]} slipPct={slip.ok ? slip.pct : '—'} onShown={seenBy('increase')} />
      <ActionPreview risk={confirm.burn.risk} riskAck={confirm.burn.ack} onPlans={plansBy('burn')} onAck={confirm.burn.onAck} s={s} kind="burn" id={id} t0={t0} t1={t1} build={buildBurn} inputsOk={slip.ok} deps={[bps, nonce]} slipPct={slip.ok ? slip.pct : '—'} onShown={seenBy('burn')} />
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
