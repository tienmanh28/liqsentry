/**
 * Pure display logic of /activity (no React, no clock, no network): how an amount, a time, a sync state or a failure becomes text keys.
 * Rules: an amount is never rounded up and a tiny non-zero amount is never shown as 0; an unknown token keeps its raw base units and
 * says so (no guessed decimals, never USD); unknown values (lag, age) stay `null` and the page shows "unavailable", never 0.
 */
import type { StringKey } from '../../i18n/strings.ts';
import type { TokenInfo } from '../../config/runtime.ts';
import { fmt } from '../../lib/format.ts';
import type { FailureKind, FailureView, SyncKind, SyncView, Tone } from '../../lib/indexer/status.ts';

export type BadgeTone = 'ok' | 'warn' | 'bad' | 'info';
const BADGE: Readonly<Record<Tone, BadgeTone>> = { ok: 'ok', info: 'info', warn: 'warn', error: 'bad' };

export type AmountText = { text: string; exact: boolean; raw?: true };
const MAX_FRACTION = 6;

/** a signed decimal integer (base units) as a token amount; cut (never rounded up) to 6 fraction digits */
export function amountText(raw: string, token: Pick<TokenInfo, 'symbol' | 'decimals'> | undefined): AmountText {
  if (token === undefined) return { text: raw, exact: true, raw: true };
  const v = BigInt(raw);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const lost = token.decimals > MAX_FRACTION && abs % 10n ** BigInt(token.decimals - MAX_FRACTION) !== 0n;
  const shown = fmt(abs, token.decimals, MAX_FRACTION);
  // a tiny non-zero amount uses fmt's own text ("< 0.000001", "> -0.000001"), the same form as every other page (P7-6c-4)
  if (abs !== 0n && shown.startsWith('<')) return { text: `${fmt(v, token.decimals, MAX_FRACTION)} ${token.symbol}`, exact: false };
  return { text: `${neg ? '-' : ''}${shown} ${token.symbol}`, exact: !lost };
}

export const tokenFor = <T extends { readonly address: string }>(tokens: readonly T[], address: string): T | undefined => tokens.find((t) => t.address.toLowerCase() === address.toLowerCase());

const MAX_UNIX_S = 8_640_000_000_000; // the Date range
/** unix seconds as UTC text; a value outside the Date range is "—" (unavailable), never "Invalid Date" */
export function timeText(unixS: number): string {
  if (!Number.isSafeInteger(unixS) || unixS < 0 || unixS > MAX_UNIX_S) return '—';
  return `${new Date(unixS * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export const ageText = (s: number | null): string | null => (s === null ? null : String(Math.floor(s)));
export const lagText = (lag: string | null): string | null => lag;

const SYNC_KEY: Readonly<Record<SyncKind, StringKey>> = {
  synced: 'idx.sync.synced', catching_up: 'idx.sync.catching_up', waiting_for_node: 'idx.sync.waiting_for_node', node_unstable: 'idx.sync.node_unstable',
  degraded: 'idx.sync.degraded', stale: 'idx.sync.stale', blocked_config: 'idx.sync.blocked_config', resync_required: 'idx.sync.resync_required',
  not_started: 'idx.sync.not_started', unknown: 'idx.sync.unknown',
};
const SYNC_HELP: Readonly<Record<SyncKind, StringKey>> = {
  synced: 'idx.sync.synced.help', catching_up: 'idx.sync.catching_up.help', waiting_for_node: 'idx.sync.waiting_for_node.help', node_unstable: 'idx.sync.node_unstable.help',
  degraded: 'idx.sync.degraded.help', stale: 'idx.sync.stale.help', blocked_config: 'idx.sync.blocked_config.help', resync_required: 'idx.sync.resync_required.help',
  not_started: 'idx.sync.not_started.help', unknown: 'idx.sync.unknown.help',
};

export type SyncPresentation = {
  textKey: StringKey; helpKey: StringKey; tone: BadgeTone;
  /** blocks behind; null = unavailable */
  lag: string | null; age: string | null; asOfBlock: string | null;
  flagOutdated: boolean; hideData: boolean;
};
export function syncPresentation(v: SyncView): SyncPresentation {
  return {
    textKey: SYNC_KEY[v.kind], helpKey: SYNC_HELP[v.kind], tone: BADGE[v.tone], lag: lagText(v.lag), age: ageText(v.ageSeconds), asOfBlock: v.asOfBlock,
    flagOutdated: v.dataFlag === 'may_be_outdated', hideData: !v.showData,
  };
}

const FAIL_KEY: Readonly<Record<FailureKind, StringKey>> = {
  offline: 'idx.fail.offline', rate_limited: 'idx.fail.rate_limited', restart: 'idx.fail.restart', resync_required: 'idx.fail.resync_required',
  not_ready: 'idx.fail.not_ready', bad_response: 'idx.fail.bad_response', rejected: 'idx.fail.rejected', server_error: 'idx.fail.server_error',
};
export type FailurePresentation = { textKey: StringKey; tone: BadgeTone; retry: FailureView['retry']; retryAfterSec: number | null };
export const failurePresentation = (v: FailureView): FailurePresentation => ({ textKey: FAIL_KEY[v.kind], tone: BADGE[v.tone], retry: v.retry, retryAfterSec: v.retryAfterSec });

const KIND_KEY: Readonly<Record<string, StringKey>> = {
  swap: 'idx.kind.swap', modify_liquidity: 'idx.kind.modify_liquidity', modify_position: 'idx.kind.modify_position', transfer: 'idx.kind.transfer', initialize: 'idx.kind.initialize',
};
/** a translated label for a known event kind; null for anything else (the page then shows the server text as plain text) */
export const kindKey = (kind: string): StringKey | null => (Object.hasOwn(KIND_KEY, kind) ? (KIND_KEY[kind] ?? null) : null);

const OWNER = /^0x[0-9a-fA-F]{40}$/;
export const isOwnerInput = (s: string): boolean => OWNER.test(s.trim());
export const ownerQuery = (s: string): string | null => (isOwnerInput(s) ? s.trim() : null);

/**
 * Hosted build only (P7-5): the free API server sleeps after 15 minutes without traffic and needs about a minute to wake; the worker then reads the blocks it
 * missed. These are the states a user meets because of that. The hint only ADDS an explanation; the state, its warning and the hidden-data rule are untouched,
 * and it is the same in Easy and Expert.
 */
const COLD_SYNC: ReadonlySet<SyncKind> = new Set<SyncKind>(['catching_up', 'stale', 'not_started', 'unknown']);
const COLD_FAIL: ReadonlySet<FailureKind> = new Set<FailureKind>(['offline', 'not_ready', 'server_error']);
export const syncKindNeedsColdStartHint = (hosted: boolean, kind: SyncKind): boolean => hosted && COLD_SYNC.has(kind);
export const failureKindNeedsColdStartHint = (hosted: boolean, kind: FailureKind): boolean => hosted && COLD_FAIL.has(kind);
