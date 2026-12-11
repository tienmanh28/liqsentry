import { tokenOf, type PoolConfig, type RuntimeConfig } from '../../config/runtime.ts';
import type { GuardPreview, GuardVerdict } from '../../app/guardPreview.ts';
import { usePrefs } from '../../i18n/PrefsContext.tsx';
import { guardOracleSourceKey } from '../../i18n/strings-guard.ts';
import { NETWORK } from '../../config/currentNetwork.ts';
import { Badge, Card, Row, fmt } from '../../components/ui.tsx';
import { Term } from '../../components/Term.tsx';
import { Fold } from '../../components/Fold.tsx';
import type { GuardState } from './useGuardPreview.ts';
import { GuardRevert } from './GuardRevert.tsx';

const TONE: Record<GuardVerdict, 'ok' | 'bad' | 'warn' | 'muted'> = {
  ALLOWED: 'ok',
  BLOCKED: 'bad',
  ORACLE_FAIL_CLOSED: 'bad',
  OTHER_REVERT: 'warn',
  NO_AMOUNT: 'muted',
};

/**
 * TradeGuard pre-swap check (P5 Phase 2, Gate 2): facts with their source and block, and the verdict
 * of the V4Quoter simulation. Display only: the mode changes explanations and detail, never the
 * verdict, the warnings or the transaction.
 */
export function GuardPanel({ cfg, pool, state, now }: { cfg: RuntimeConfig; pool: PoolConfig; state: GuardState; now: bigint | undefined }) {
  const { mode, t } = usePrefs();
  const easy = mode === 'easy';
  const terms = (
    <p className="fine terms">
      <Term k="tradeguard" /> · <Term k="oracle" /> · <Term k="deviation" />
    </p>
  );
  if (pool.guard === undefined || state.kind === 'NONE') {
    return (
      <Card title={t('guard.title')} aside={<Badge tone="muted">—</Badge>} testId="guard-panel">
        <p data-testid="guard-status">{t('guard.none')}</p>
        {terms}
      </Card>
    );
  }
  if (state.kind !== 'READY') {
    return (
      <Card title={t('guard.title')} aside={<Badge tone="muted">…</Badge>} testId="guard-panel">
        <p data-testid="guard-status" className={state.kind === 'ERROR' ? 'err' : undefined}>
          {state.kind === 'ERROR' ? t('guard.readError', { error: state.error }) : state.kind === 'WAITING' ? t('guard.waitDeployment') : t('guard.loading')}
        </p>
        {terms}
      </Card>
    );
  }
  const g: GuardPreview = state.preview;
  const weth = cfg.tokens.find((x) => x.symbol === 'WETH');
  const quoteSym = tokenOf(cfg, pool.key.currency0 === weth?.address ? pool.key.currency1 : pool.key.currency0).symbol;
  const verdictText = t(`guard.verdict.${g.verdict}`);
  return (
    <Card
      title={t('guard.title')}
      aside={
        <Badge tone={TONE[g.verdict]} testId="guard-verdict-badge">
          {verdictText}
        </Badge>
      }
      testId="guard-panel"
    >
      <div data-testid="guard-preview" data-verdict={g.verdict} data-block={g.block.toString()}>
        <Row label={t('guard.verdict')} testId="guard-verdict">
          {/* Easy: the badge and the sentence below already state the verdict; Expert keeps the explicit row. */}
          {!easy && <strong>{verdictText} · </strong>}
          <span className="fine">{t('guard.verdict.src', { block: g.block })}</span>
        </Row>
        {easy && <p className="summary" data-testid="guard-easy">{t(`guard.easy.${g.verdict}`)}</p>}
        {g.revert !== undefined && <GuardRevert revert={g.revert} />}
        <Row label={t('guard.oracle')} testId="guard-oracle">
          {g.oracle.ok
            ? t('guard.oracle.value', { price: fmt(g.oracle.price18, 18, 2), quote: quoteSym, age: now === undefined ? '?' : (now - g.oracle.updatedAt).toString() })
            : t('guard.oracle.err', { name: g.oracle.revert?.name ?? g.oracle.revert?.selector ?? '?' })}
          <span className="fine"> · {t(guardOracleSourceKey(NETWORK.name))}</span>
        </Row>
        <Row label={t('guard.spot')} testId="guard-spot">
          {t('guard.spot.value', { price: fmt(g.spot.price18, 18, 2), quote: quoteSym })}
          <span className="fine"> · {t('guard.src.spot')}</span>
        </Row>
        <Row label={t('guard.dev')} testId="guard-deviation">
          {g.deviationBpsEstimate === undefined
            ? t('guard.dev.none', { max: g.maxDeviationBps })
            : t('guard.dev.value', { bps: g.deviationBpsEstimate, max: g.maxDeviationBps })}{' '}
          <Term k="max-deviation">M</Term>
        </Row>
        <Row label={t('guard.dir')} testId="guard-direction">
          {g.sellsWeth ? t('guard.dir.sell') : t('guard.dir.buy')} ·{' '}
          {g.improving === undefined ? t('guard.dir.unknown') : g.improving ? t('guard.dir.improving') : t('guard.dir.worsening')}
        </Row>
        <Row label={t('guard.fee')} testId="guard-fee">
          {g.feePips === undefined ? t('guard.fee.unreadable') : t('guard.fee.value', { bps: g.feePips / 100 })}
        </Row>
        <p className="fine">
          {t('guard.atBlock', { block: g.block })} {t('guard.dev.note')}
        </p>
        {/* Easy: the plain-words limits are folded (closed, keyboard-operable); Expert shows its own text unfolded. */}
        {easy ? (
          <Fold title={t('fold.guardLimits')} testId="guard-limits-fold">
            <p className="fine" data-testid="guard-limits">
              {t('guard.limits.easy')}
            </p>
          </Fold>
        ) : (
          <p className="fine" data-testid="guard-limits">
            {t('guard.limits')}
          </p>
        )}
        {!easy && (
          <div className="kv" data-testid="guard-raw">
            <span>hook</span>
            <span className="mono">{pool.guard.hook}</span>
            <span>oracle</span>
            <span className="mono">{pool.guard.oracle}</span>
            <span>oracle price18</span>
            <span className="mono">{g.oracle.ok ? g.oracle.price18.toString() : '—'}</span>
            <span>sqrtPriceX96</span>
            <span className="mono">{g.spot.sqrtPriceX96.toString()}</span>
            <span>spot price18</span>
            <span className="mono">{g.spot.price18.toString()}</span>
            <span>lpFee (pips)</span>
            <span className="mono">{g.feePips === undefined ? '—' : g.feePips}</span>
            <span>maxAge / M</span>
            <span className="mono">
              {pool.guard.maxAgeSeconds.toString()} s / {g.maxDeviationBps.toString()} bps
            </span>
          </div>
        )}
        {terms}
      </div>
    </Card>
  );
}
