/**
 * P7-3a (S2): pure statistics for Chainlink round history. No I/O, no network, no viem.
 * Used by scripts/measure-oracle.ts; unit-tested with synthetic rounds in test/unit/oracle-stats.test.ts.
 *
 * Conventions (stated once, used everywhere):
 * - Rounds are ordered OLDEST -> NEWEST. N rounds give N-1 gaps and N-1 jumps.
 * - Percentile = nearest-rank on the sorted sample: the smallest value with at least p percent of the
 *   sample at or below it (rank = ceil(p/100 * n)). No interpolation.
 * - A jump is |p_i - p_(i-1)| / p_(i-1) in basis points (1 bp = 0.01 percent), computed in bigint and
 *   returned with 6 decimals. Rounds with answer <= 0 are skipped for jumps and counted as invalid.
 * - "share above X" is STRICT (> X), over the number of gaps / jumps.
 */

export const PHASE_SHIFT = 64n;
export const AGG_ROUND_MASK = (1n << PHASE_SHIFT) - 1n;

export interface Round {
  /** Proxy roundId: (phaseId << 64) | aggregatorRoundId. */
  readonly roundId: bigint;
  readonly answer: bigint;
  /** Unix seconds. */
  readonly updatedAt: number;
}

export function phaseOf(roundId: bigint): bigint {
  return roundId >> PHASE_SHIFT;
}

export function aggregatorRoundOf(roundId: bigint): bigint {
  return roundId & AGG_ROUND_MASK;
}

/**
 * Round ids to request, NEWEST first: the latest round and up to n-1 earlier ones, never leaving the
 * latest round's phase (aggregator round ids start at 1 inside a phase, so 0 is a phase boundary).
 */
export function planRoundIds(latestRoundId: bigint, n: number): bigint[] {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
  const phase = phaseOf(latestRoundId);
  const out: bigint[] = [];
  let id = latestRoundId;
  while (out.length < n && aggregatorRoundOf(id) >= 1n && phaseOf(id) === phase) {
    out.push(id);
    id -= 1n;
  }
  return out;
}

/** nearest-rank percentile of an already ascending-sorted sample; undefined for an empty sample. */
export function percentileSorted(sortedAsc: readonly number[], p: number): number | undefined {
  if (sortedAsc.length === 0) return undefined;
  if (!(p >= 0 && p <= 100)) throw new RangeError('p must be within [0, 100]');
  const rank = Math.max(1, Math.ceil((p / 100) * sortedAsc.length));
  return sortedAsc[rank - 1];
}

function sortedCopy(xs: readonly number[]): number[] {
  return [...xs].sort((a, b) => a - b);
}

export function shareAbove(xs: readonly number[], threshold: number): number {
  if (xs.length === 0) return 0;
  let c = 0;
  for (const x of xs) if (x > threshold) c++;
  return c / xs.length;
}

/** Seconds between consecutive updatedAt values (oldest -> newest). */
export function gapsSeconds(rounds: readonly Round[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < rounds.length; i++) {
    out.push(rounds[i]!.updatedAt - rounds[i - 1]!.updatedAt);
  }
  return out;
}

export interface GapSummary {
  readonly count: number;
  readonly median: number | undefined;
  readonly p95: number | undefined;
  readonly max: number | undefined;
  readonly heartbeat: number;
  /** share of gaps strictly longer than 1x / 2x heartbeat */
  readonly shareAbove1x: number;
  readonly shareAbove2x: number;
  /**
   * Share of the observed wall time during which the feed's age would have exceeded k x heartbeat:
   * sum(max(0, gap - k*H)) / sum(gap). This is the part of time a maxAge of k x heartbeat would block.
   */
  readonly timeAbove1x: number;
  readonly timeAbove2x: number;
  /** gaps that were negative (updatedAt going backwards): must be 0 on a healthy feed */
  readonly negativeGaps: number;
}

export function timeShareAbove(gaps: readonly number[], limit: number): number {
  let total = 0;
  let over = 0;
  for (const g of gaps) {
    if (g > 0) total += g;
    if (g > limit) over += g - limit;
  }
  return total === 0 ? 0 : over / total;
}

export function summarizeGaps(gaps: readonly number[], heartbeat: number): GapSummary {
  if (!(heartbeat > 0)) throw new RangeError('heartbeat must be positive');
  const s = sortedCopy(gaps);
  return {
    count: gaps.length,
    median: percentileSorted(s, 50),
    p95: percentileSorted(s, 95),
    max: s.length ? s[s.length - 1] : undefined,
    heartbeat,
    shareAbove1x: shareAbove(gaps, heartbeat),
    shareAbove2x: shareAbove(gaps, 2 * heartbeat),
    timeAbove1x: timeShareAbove(gaps, heartbeat),
    timeAbove2x: timeShareAbove(gaps, 2 * heartbeat),
    negativeGaps: gaps.filter((g) => g < 0).length,
  };
}

/** |delta| between consecutive answers in bps with 6 decimals; entries for invalid pairs are skipped. */
export function jumpsBps(rounds: readonly Round[]): { jumps: number[]; invalid: number } {
  const jumps: number[] = [];
  let invalid = 0;
  for (let i = 1; i < rounds.length; i++) {
    const prev = rounds[i - 1]!.answer;
    const cur = rounds[i]!.answer;
    if (prev <= 0n || cur <= 0n) {
      invalid++;
      continue;
    }
    const diff = cur > prev ? cur - prev : prev - cur;
    jumps.push(Number((diff * 10_000_000_000n) / prev) / 1_000_000);
  }
  return { jumps, invalid };
}

/**
 * |price change| in bps between each round and the latest EARLIER round that is at least windowSeconds
 * older (by updatedAt; assumed non-decreasing). It shows how far the price drifts while nothing
 * re-anchors a pool to it. Rounds with no such earlier round, or an answer <= 0, are skipped.
 */
export function windowMovesBps(rounds: readonly Round[], windowSeconds: number): number[] {
  if (!(windowSeconds > 0)) throw new RangeError('windowSeconds must be positive');
  const out: number[] = [];
  let j = -1;
  for (let i = 0; i < rounds.length; i++) {
    const cutoff = rounds[i]!.updatedAt - windowSeconds;
    while (j + 1 < i && rounds[j + 1]!.updatedAt <= cutoff) j++;
    if (j < 0) continue;
    const base = rounds[j]!.answer;
    const cur = rounds[i]!.answer;
    if (base <= 0n || cur <= 0n) continue;
    const diff = cur > base ? cur - base : base - cur;
    out.push(Number((diff * 10_000_000_000n) / base) / 1_000_000);
  }
  return out;
}

export interface MoveSummary {
  readonly windowSeconds: number;
  readonly count: number;
  readonly p50: number | undefined;
  readonly p95: number | undefined;
  readonly max: number | undefined;
  readonly shareAbove200: number;
}

export function summarizeMoves(moves: readonly number[], windowSeconds: number): MoveSummary {
  const s = sortedCopy(moves);
  return {
    windowSeconds,
    count: moves.length,
    p50: percentileSorted(s, 50),
    p95: percentileSorted(s, 95),
    max: s.length ? s[s.length - 1] : undefined,
    shareAbove200: shareAbove(moves, 200),
  };
}

export const DAY_SECONDS = 86_400;

export const DEFAULT_M_GRID: readonly number[] = [50, 100, 150, 200, 300, 500];

export interface JumpSummary {
  readonly count: number;
  readonly invalid: number;
  readonly p50: number | undefined;
  readonly p95: number | undefined;
  readonly p99: number | undefined;
  readonly max: number | undefined;
  /** strict share of jumps above each M (bps), in grid order */
  readonly shareAboveM: ReadonlyArray<{ readonly m: number; readonly share: number; readonly count: number }>;
  /** the fee-tier boundary used by the hook (50 bps) */
  readonly shareAbove50: number;
}

export function summarizeJumps(
  jumps: readonly number[],
  invalid: number,
  grid: readonly number[] = DEFAULT_M_GRID,
): JumpSummary {
  const s = sortedCopy(jumps);
  return {
    count: jumps.length,
    invalid,
    p50: percentileSorted(s, 50),
    p95: percentileSorted(s, 95),
    p99: percentileSorted(s, 99),
    max: s.length ? s[s.length - 1] : undefined,
    shareAboveM: grid.map((m) => ({ m, share: shareAbove(jumps, m), count: jumps.filter((j) => j > m).length })),
    shareAbove50: shareAbove(jumps, 50),
  };
}

export interface FeedReport {
  readonly label: string;
  readonly chainId: number;
  readonly decimals: number;
  readonly heartbeat: number;
  readonly phaseId: bigint;
  readonly requestedRounds: number;
  readonly fetchedRounds: number;
  /** why fewer than requested rounds were fetched, if so */
  readonly stoppedBecause: string | undefined;
  readonly firstUpdatedAt: number | undefined;
  readonly lastUpdatedAt: number | undefined;
  readonly gaps: GapSummary;
  readonly jumps: JumpSummary;
  /** drift over a 24 h window (see windowMovesBps) */
  readonly moves24h: MoveSummary;
  /** oldest -> newest */
  readonly rounds: readonly Round[];
}

export function buildReport(args: {
  label: string;
  chainId: number;
  decimals: number;
  heartbeat: number;
  phaseId: bigint;
  requestedRounds: number;
  rounds: readonly Round[];
  stoppedBecause?: string | undefined;
  grid?: readonly number[];
}): FeedReport {
  const { jumps, invalid } = jumpsBps(args.rounds);
  const first = args.rounds[0];
  const last = args.rounds[args.rounds.length - 1];
  return {
    label: args.label,
    chainId: args.chainId,
    decimals: args.decimals,
    heartbeat: args.heartbeat,
    phaseId: args.phaseId,
    requestedRounds: args.requestedRounds,
    fetchedRounds: args.rounds.length,
    stoppedBecause: args.stoppedBecause,
    firstUpdatedAt: first?.updatedAt,
    lastUpdatedAt: last?.updatedAt,
    gaps: summarizeGaps(gapsSeconds(args.rounds), args.heartbeat),
    jumps: summarizeJumps(jumps, invalid, args.grid),
    moves24h: summarizeMoves(windowMovesBps(args.rounds, DAY_SECONDS), DAY_SECONDS),
    rounds: args.rounds,
  };
}

const pct = (x: number): string => `${(x * 100).toFixed(2)} %`;
const num = (x: number | undefined, d = 2): string => (x === undefined ? 'n/a' : x.toFixed(d));
const iso = (t: number | undefined): string => (t === undefined ? 'n/a' : new Date(t * 1000).toISOString().replace('.000Z', 'Z'));

export function formatAnswer(answer: bigint, decimals: number): string {
  const neg = answer < 0n;
  const a = neg ? -answer : answer;
  const base = 10n ** BigInt(decimals);
  const whole = a / base;
  const frac = (a % base).toString().padStart(decimals, '0').slice(0, 4);
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

/** Markdown for one feed: summary tables + the 10 newest and 10 oldest rows (never the full list). */
export function renderFeedMarkdown(r: FeedReport, headTail = 10): string {
  const L: string[] = [];
  L.push(`Rounds lấy được: **${r.fetchedRounds}** / ${r.requestedRounds} yêu cầu (phase ${r.phaseId}, decimals ${r.decimals}); ` +
    `${r.gaps.count} khoảng cách, ${r.jumps.count} độ nhảy hợp lệ (${r.jumps.invalid} cặp bị bỏ vì answer <= 0).`);
  if (r.stoppedBecause) L.push(`Dừng sớm: ${r.stoppedBecause}`);
  L.push(`Khoảng thời gian phủ: ${iso(r.firstUpdatedAt)} → ${iso(r.lastUpdatedAt)} (UTC).`);
  L.push('');
  L.push(`**Khoảng cách giữa hai lần cập nhật** (giây; heartbeat công bố = ${r.heartbeat} s)`);
  L.push('');
  L.push('| median | p95 | max | khoảng cách âm |');
  L.push('|---:|---:|---:|---:|');
  L.push(`| ${num(r.gaps.median, 0)} | ${num(r.gaps.p95, 0)} | ${num(r.gaps.max, 0)} | ${r.gaps.negativeGaps} |`);
  L.push('');
  L.push('| ngưỡng | tỷ lệ khoảng cách vượt ngưỡng | tỷ lệ THỜI GIAN feed già hơn ngưỡng |');
  L.push('|---|---:|---:|');
  L.push(`| 1 × heartbeat (${r.heartbeat} s) | ${pct(r.gaps.shareAbove1x)} | ${pct(r.gaps.timeAbove1x)} |`);
  L.push(`| 2 × heartbeat (${2 * r.heartbeat} s) | ${pct(r.gaps.shareAbove2x)} | ${pct(r.gaps.timeAbove2x)} |`);
  L.push('');
  L.push('**Độ nhảy giữa hai round liên tiếp** (bps; 1 bps = 0,01 %)');
  L.push('');
  L.push('| p50 | p95 | p99 | max | tỷ lệ > 50 bps (biên tier fee 10 → 30 bps) |');
  L.push('|---:|---:|---:|---:|---:|');
  L.push(`| ${num(r.jumps.p50)} | ${num(r.jumps.p95)} | ${num(r.jumps.p99)} | ${num(r.jumps.max)} | ${pct(r.jumps.shareAbove50)} |`);
  L.push('');
  L.push('| M (bps) | số round có \\|Δ\\| > M | tỷ lệ |');
  L.push('|---:|---:|---:|');
  for (const e of r.jumps.shareAboveM) L.push(`| ${e.m} | ${e.count} | ${pct(e.share)} |`);
  L.push('');
  L.push('**Dịch chuyển giá tuyệt đối trong cửa sổ 24 giờ** (bps; so mỗi round với round gần nhất cũ hơn ≥ 24 h; đây là mức một pool KHÔNG được kéo giá sẽ lệch dần so với oracle)');
  L.push('');
  L.push('| số mẫu | p50 | p95 | max | tỷ lệ > 200 bps |');
  L.push('|---:|---:|---:|---:|---:|');
  L.push(`| ${r.moves24h.count} | ${num(r.moves24h.p50)} | ${num(r.moves24h.p95)} | ${num(r.moves24h.max)} | ${pct(r.moves24h.shareAbove200)} |`);
  L.push('');
  const rows = (rs: readonly Round[], prev: (i: number) => Round | undefined): string[] =>
    rs.map((x, i) => {
      const p = prev(i);
      const gap = p ? String(x.updatedAt - p.updatedAt) : '-';
      let jump = '-';
      if (p && p.answer > 0n && x.answer > 0n) {
        const d = x.answer > p.answer ? x.answer - p.answer : p.answer - x.answer;
        jump = (Number((d * 10_000_000_000n) / p.answer) / 1_000_000).toFixed(2);
      }
      return `| ${aggregatorRoundOf(x.roundId)} | ${iso(x.updatedAt)} | ${formatAnswer(x.answer, r.decimals)} | ${gap} | ${jump} |`;
    });
  const n = r.rounds.length;
  const k = Math.min(headTail, n);
  const header = ['| round (trong phase) | updatedAt (UTC) | answer (USD) | gap tới round trước (s) | Δ (bps) |', '|---:|---|---:|---:|---:|'];
  const newest = r.rounds.slice(n - k).reverse(); // newest first
  L.push(`**${k} round mới nhất** (mới → cũ)`);
  L.push('');
  L.push(...header);
  L.push(...rows(newest, (i) => r.rounds[n - 1 - i - 1]));
  L.push('');
  L.push(`**${k} round cũ nhất trong mẫu** (cũ → mới; gap/Δ của dòng đầu để trống vì round trước nằm ngoài mẫu)`);
  L.push('');
  L.push(...header);
  L.push(...rows(r.rounds.slice(0, k), (i) => r.rounds[i - 1]));
  return L.join('\n');
}
