import { useCallback, useState } from 'react';

export type RowInputs = { readonly pct: string; readonly inc0: string; readonly inc1: string };
export const ROW_DEFAULTS: RowInputs = { pct: '50', inc0: '', inc1: '' };

/**
 * Input boxes of every position row, keyed by tokenId and kept ABOVE the list, so a reload of the
 * list (after a rejected or failed transaction) never wipes what the user typed (P5 L7).
 */
export function useRowInputs() {
  const [rows, setRows] = useState<Readonly<Record<string, RowInputs>>>({});
  const get = useCallback((id: bigint): RowInputs => rows[id.toString()] ?? ROW_DEFAULTS, [rows]);
  const patch = useCallback((id: bigint, p: Partial<RowInputs>) => setRows((r) => ({ ...r, [id.toString()]: { ...(r[id.toString()] ?? ROW_DEFAULTS), ...p } })), []);
  const clear = useCallback((id: bigint) => setRows((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id.toString()))), []);
  return { get, patch, clear };
}
