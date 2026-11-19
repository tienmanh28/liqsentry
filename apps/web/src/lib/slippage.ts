/**
 * LP slippage input (P5 L3). Pure: no display mode, no language. The result is passed to the SDK
 * plan builders (slippageBps), so calldata changes with the VALUE but never with mode/language.
 * Range 0.05 % .. 5 % (5..500 bps); above 1 % only warns; above 5 % is refused.
 */
export const LP_SLIPPAGE_DEFAULT = '0.5';
export const LP_SLIPPAGE_MIN_BPS = 5n;
export const LP_SLIPPAGE_WARN_BPS = 100n;
export const LP_SLIPPAGE_MAX_BPS = 500n;

export type LpSlippage =
  | { readonly ok: true; readonly bps: bigint; readonly pct: string; readonly high: boolean }
  | { readonly ok: false; readonly error: 'FORMAT' | 'TOO_LOW' | 'TOO_HIGH' };

/** "0.5" / "0,5" / "1" / "0.05" -> bps. At most two decimals (0.01 % = 1 bps). */
export function parseLpSlippage(text: string): LpSlippage {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false, error: 'FORMAT' };
  const [whole = '0', frac = ''] = t.split('.');
  const bps = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (bps < LP_SLIPPAGE_MIN_BPS) return { ok: false, error: 'TOO_LOW' };
  if (bps > LP_SLIPPAGE_MAX_BPS) return { ok: false, error: 'TOO_HIGH' };
  return { ok: true, bps, pct: formatBpsPct(bps), high: bps > LP_SLIPPAGE_WARN_BPS };
}

/** 50n -> "0.5", 5n -> "0.05", 100n -> "1". */
export function formatBpsPct(bps: bigint): string {
  const whole = bps / 100n;
  const frac = (bps % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return frac === '' ? whole.toString() : `${whole}.${frac}`;
}
