import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { CopyValue } from '../../components/CopyValue.tsx';
import { Badge } from '../../components/ui.tsx';
import type { TokenInfo } from '../../config/runtime.ts';
import type { DataOf } from '../../lib/indexer/schema.ts';
import { amountText, timeText } from './model.ts';

export type SwapRow = DataOf<'poolSwaps'>[number];
export type LiquidityRow = DataOf<'poolLiquidity'>[number];
export type PositionRow = DataOf<'positions'>[number];
type Tok = Pick<TokenInfo, 'symbol' | 'decimals'> | undefined;

function Unavailable() {
  const { t } = usePrefs();
  return <span className="muted" data-unavailable="true">{t('idx.unavailable')}</span>;
}

/** a token amount: exact when nothing was cut; an unknown token stays in raw units and says so (never USD) */
function Amount({ raw, token }: { raw: string; token: Tok }) {
  const { t } = usePrefs();
  const a = amountText(raw, token);
  return (
    <span className="mono" data-exact={String(a.exact)} data-raw={a.raw === true ? 'true' : undefined}>
      {a.text}
      {a.raw === true && <span className="fine"> ({t('idx.raw')})</span>}
      {!a.exact && <span title={t('idx.cutNote')}> *</span>}
    </span>
  );
}

const Hash = ({ value, id }: { value: string; id: string }) => <CopyValue value={value} what="tx hash" testId={id} head={10} tail={6} />;
const Addr = ({ value, id }: { value: string; id: string }) => <CopyValue value={value} what="address" testId={id} head={8} tail={6} />;

function Notes({ tokens }: { tokens: readonly Tok[] }) {
  const { t } = usePrefs();
  return (
    <>
      {tokens.some((k) => k === undefined) && <p className="fine" data-testid="note-raw">{t('idx.rawNote')}</p>}
      <p className="fine">* {t('idx.cutNote')}</p>
    </>
  );
}

export function SwapsTable({ rows, token0, token1 }: { rows: readonly SwapRow[]; token0: Tok; token1: Tok }) {
  const { t, mode } = usePrefs();
  const expert = mode === 'expert';
  const c = { time: t('idx.col.time'), tx: t('idx.col.tx'), a0: t('idx.col.amount0'), a1: t('idx.col.amount1'), block: t('idx.col.block'), log: t('idx.col.logIndex'), tick: t('idx.col.tick'), liq: t('idx.col.liquidity'), fee: t('idx.col.fee'), sender: t('idx.col.sender'), from: t('idx.col.txFrom') };
  return (
    <>
      <div className="table-wrap">
        <table className="table table-stack" data-testid="swaps-table">
          <thead>
            <tr>
              <th>{c.time}</th><th>{c.a0}</th><th>{c.a1}</th><th>{c.tx}</th>
              {expert && <><th>{c.block}</th><th>{c.log}</th><th>{c.tick}</th><th>{c.liq}</th><th>{c.fee}</th><th>{c.sender}</th><th>{c.from}</th></>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.txHash}-${r.logIndex}`} data-testid="swap-row">
                <td data-label={c.time}>{timeText(r.block.time)}</td>
                <td data-label={c.a0}><Amount raw={r.amount0} token={token0} /></td>
                <td data-label={c.a1}><Amount raw={r.amount1} token={token1} /></td>
                <td data-label={c.tx}><Hash value={r.txHash} id={`swap-hash-${i}`} /></td>
                {expert && (
                  <>
                    <td data-label={c.block} className="mono">{r.block.number}</td>
                    <td data-label={c.log} className="mono">{r.logIndex}</td>
                    <td data-label={c.tick} className="mono">{r.tick}</td>
                    <td data-label={c.liq} className="mono">{r.liquidity}</td>
                    <td data-label={c.fee} className="mono">{r.fee}</td>
                    <td data-label={c.sender}><Addr value={r.eventSender} id={`swap-sender-${i}`} /></td>
                    <td data-label={c.from}>{r.txFrom === null ? <Unavailable /> : <Addr value={r.txFrom} id={`swap-from-${i}`} />}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Notes tokens={[token0, token1]} />
    </>
  );
}

export function LiquidityTable({ rows }: { rows: readonly LiquidityRow[] }) {
  const { t, mode } = usePrefs();
  const expert = mode === 'expert';
  const c = { time: t('idx.col.time'), range: t('idx.col.range'), delta: t('idx.col.delta'), tx: t('idx.col.tx'), id: t('idx.col.tokenId'), block: t('idx.col.block'), log: t('idx.col.logIndex'), sender: t('idx.col.sender') };
  return (
    <div className="table-wrap">
      <table className="table table-stack" data-testid="liquidity-table">
        <thead>
          <tr>
            <th>{c.time}</th><th>{c.range}</th><th>{c.delta}</th><th>{c.id}</th><th>{c.tx}</th>
            {expert && <><th>{c.block}</th><th>{c.log}</th><th>{c.sender}</th></>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.txHash}-${r.logIndex}`} data-testid="liquidity-row">
              <td data-label={c.time}>{timeText(r.block.time)}</td>
              <td data-label={c.range} className="mono">{r.tickLower} … {r.tickUpper}</td>
              <td data-label={c.delta} className="mono">{r.liquidityDelta}</td>
              <td data-label={c.id} className="mono">{r.tokenId ?? <Unavailable />}</td>
              <td data-label={c.tx}><Hash value={r.txHash} id={`liq-hash-${i}`} /></td>
              {expert && (
                <>
                  <td data-label={c.block} className="mono">{r.block.number}</td>
                  <td data-label={c.log} className="mono">{r.logIndex}</td>
                  <td data-label={c.sender}><Addr value={r.eventSender} id={`liq-sender-${i}`} /></td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PositionsTable({ rows }: { rows: readonly PositionRow[] }) {
  const { t, mode } = usePrefs();
  const expert = mode === 'expert';
  const c = { id: t('idx.col.tokenId'), owner: t('idx.col.owner'), range: t('idx.col.range'), liq: t('idx.col.liquidity'), status: t('idx.col.status'), block: t('idx.col.block') };
  return (
    <>
      <div className="table-wrap">
        <table className="table table-stack" data-testid="positions-table">
          <thead>
            <tr>
              <th>{c.id}</th><th>{c.owner}</th><th>{c.range}</th><th>{c.liq}</th><th>{c.status}</th>
              {expert && <th>{c.block}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.tokenId} data-testid="position-row">
                <td data-label={c.id} className="mono">{r.tokenId}</td>
                <td data-label={c.owner}>{r.owner === null ? <Unavailable /> : <Addr value={r.owner} id={`pos-owner-${i}`} />}</td>
                <td data-label={c.range} className="mono">{r.tickLower === null || r.tickUpper === null ? <Unavailable /> : `${r.tickLower} … ${r.tickUpper}`}</td>
                <td data-label={c.liq} className="mono">{r.liquidity ?? <Unavailable />}</td>
                <td data-label={c.status}><Badge tone={r.burned ? 'muted' : 'info'}>{r.burned ? t('idx.pos.burned') : t('idx.pos.active')}</Badge></td>
                {expert && <td data-label={c.block} className="mono">{r.lastBlock ?? <Unavailable />}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fine" data-testid="note-revalidate">{t('idx.pos.revalidate')}</p>
    </>
  );
}
