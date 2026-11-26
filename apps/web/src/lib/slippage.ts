/**
 * Slippage input for Swap and Liquidity (P5 L3, R-08). Pure: no display mode, no language. The result is passed to the SDK
 * (slippageBps), so calldata changes with the VALUE but never with mode/language. ONE parser for both pages: same format
 * (percent, at most 2 decimals, "," accepted), same ceiling (5 %, above it refused), same warning (above 1 %).
 * Only the floor differs: Swap 0.1 % (Master Spec: custom range 0.1 %..5 %, 0 forbidden), Liquidity 0.05 % (P5 L3).
 */
export const SLIPPAGE_DEFAULT = '0.5';
export const SLIPPAGE_WARN_BPS = 100n;
export const SLIPPAGE_MAX_BPS = 500n;
export const SWAP_SLIPPAGE_MIN_BPS = 10n;
export const LP_SLIPPAGE_MIN_BPS = 5n;
export const LP_SLIPPAGE_DEFAULT = SLIPPAGE_DEFAULT;
export const LP_SLIPPAGE_WARN_BPS = SLIPPAGE_WARN_BPS;
export const LP_SLIPPAGE_MAX_BPS = SLIPPAGE_MAX_BPS;

export type Slippage =
  | { readonly ok: true; readonly bps: bigint; readonly pct: string; readonly high: boolean }
  | { readonly ok: false; readonly error: 'FORMAT' | 'TOO_LOW' | 'TOO_HIGH' };
export type LpSlippage = Slippage;

/** "0.5" / "0,5" / "1" / "0.05" -> bps. At most two decimals (0.01 % = 1 bps). `minBps` is the page's floor. */
function parseSlippagePct(text: string, minBps: bigint): Slippage {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false, error: 'FORMAT' };
  const [whole = '0', frac = ''] = t.split('.');
  const bps = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (bps < minBps) return { ok: false, error: 'TOO_LOW' };
  if (bps > SLIPPAGE_MAX_BPS) return { ok: false, error: 'TOO_HIGH' };
  return { ok: true, bps, pct: formatBpsPct(bps), high: bps > SLIPPAGE_WARN_BPS };
}

export const parseLpSlippage = (text: string): Slippage => parseSlippagePct(text, LP_SLIPPAGE_MIN_BPS);
export const parseSwapSlippage = (text: string): Slippage => parseSlippagePct(text, SWAP_SLIPPAGE_MIN_BPS);

/** 50n -> "0.5", 5n -> "0.05", 100n -> "1". */
export function formatBpsPct(bps: bigint): string {
  const whole = bps / 100n;
  const frac = (bps % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return frac === '' ? whole.toString() : `${whole}.${frac}`;
}
