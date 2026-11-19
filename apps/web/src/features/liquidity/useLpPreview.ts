import { useEffect, useState } from 'react';
import { errorText } from '../../lib/errors.ts';
import type { LpPreview } from '../../app/positions.ts';
import type { Plans } from './types.ts';

export type LpPreviewState = { readonly plans: Plans; readonly info: LpPreview } | { readonly error: string } | 'loading';
type Built = { approvals: Plans['approvals']; main: Plans['main']; preview: LpPreview };

/**
 * Read-only preview of an LP action. `build` is the SAME function the action button calls (planCollect,
 * planDecrease, planIncrease or planBurn): nothing is computed separately. Display only: the click
 * rebuilds at the latest block. Runs only while `enabled` (details open + inputs valid), debounced.
 */
export function useLpPreview(build: () => Promise<Built>, enabled: boolean, deps: readonly unknown[]): LpPreviewState | undefined {
  const [state, setState] = useState<LpPreviewState | undefined>();
  useEffect(() => {
    setState(undefined);
    if (!enabled) return;
    let live = true;
    const timer = setTimeout(() => {
      setState('loading');
      build()
        .then((r) => live && setState({ plans: { approvals: r.approvals, main: r.main }, info: r.preview }))
        .catch((e: unknown) => live && setState({ error: errorText(e, 'preview failed') }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
