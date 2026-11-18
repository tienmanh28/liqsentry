import { formatUnits } from 'viem';

/** Exact base-unit -> decimal display (string math via viem), trimmed to `max` fraction digits (rounded DOWN). */
export function fmt(value: bigint, decimals: number, max = 6): string {
  const s = formatUnits(value, decimals);
  const [i, f = ''] = s.split('.');
  const frac = f.slice(0, max).replace(/0+$/, '');
  return frac === '' ? (i ?? '0') : `${i}.${frac}`;
}

/** Like fmt, but rounds UP: use for maxima so a displayed "at most" is never below the real limit. */
export function fmtCeil(value: bigint, decimals: number, max = 6): string {
  if (decimals <= max) return fmt(value, decimals, max);
  const step = 10n ** BigInt(decimals - max);
  const up = ((value + step - 1n) / step) * step;
  return fmt(up, decimals, max);
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Keeps the first `head` and last `tail` characters of a long value (calldata, hashes) for display only. */
export function clipMiddle(value: string, head = 18, tail = 16): string {
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** Static fee tier as a percent ("0.3%"); undefined for a dynamic-fee key (fee = DYNAMIC_FEE_FLAG 0x800000). */
export const feePercent = (fee: number): string | undefined => ((fee & 0x800000) !== 0 ? undefined : `${fee / 10_000}%`);
