import { useEffect, useState } from 'react';
import type { Shared } from '../../App.tsx';
import type { PoolConfig } from '../../config/runtime.ts';
import { planMint, type CustomTicks, type RangePreset } from '../../app/positions.ts';
import type { parseTokenAmount } from '../../app/swap.ts';
import { errorText } from '../../lib/errors.ts';
import { asIndexClient } from '../../lib/indexClient.ts';
import type { Plans } from './types.ts';

type MintResult = Awaited<ReturnType<typeof planMint>>;
export type MintPreview = { readonly plans: Plans; readonly info: MintResult['preview']; /** Browser time (ms) the preview was built; see lib/quoteClock.ts. */ readonly builtAt: number } | { readonly error: string } | 'loading';
type Parsed = ReturnType<typeof parseTokenAmount> | undefined;

type Inputs = {
  s: Shared;
  pool: PoolConfig;
  preset: RangePreset | CustomTicks;
  p0: Parsed;
  p1: Parsed;
  inputsOk: boolean;
  slippageBps: bigint;
  /** Raw field state; any change rebuilds the preview. */
  deps: readonly unknown[];
};

/**
 * Read-only mint preview built by the SAME planMint used on submit (debounced 250 ms). Display
 * only: submit rebuilds the plan at the latest block, so this cannot change what is signed.
 */
export function useMintPreview({ s, pool, preset, p0, p1, inputsOk, slippageBps, deps }: Inputs): MintPreview | undefined {
  const { cfg, account } = s;
  const client = asIndexClient(s.client);
  const [preview, setPreview] = useState<MintPreview | undefined>();
  useEffect(() => {
    setPreview(undefined);
    if (account === undefined || !inputsOk) return;
    let live = true;
    const timer = setTimeout(() => {
      setPreview('loading');
      const budget0 = p0?.ok === true ? p0.value : 0n;
      const budget1 = p1?.ok === true ? p1.value : 0n;
      planMint(client, cfg, account, { pool, preset, budget0, budget1, slippageBps })
        .then((r) => live && setPreview({ plans: { approvals: r.approvals, main: r.main }, info: r.preview, builtAt: Date.now() }))
        .catch((e: unknown) => live && setPreview({ error: errorText(e, 'preview failed') }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, cfg, account, ...deps, s.refreshKey]);
  return preview;
}
