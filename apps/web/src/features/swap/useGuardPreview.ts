import { useEffect, useState } from 'react';
import type { Address } from 'viem';
import type { Shared } from '../../App.tsx';
import type { PoolConfig } from '../../config/runtime.ts';
import { readGuardPreview, type GuardPreview } from '../../app/guardPreview.ts';
import { errorText } from '../../lib/errors.ts';

export type GuardState =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'WAITING' }
  | { readonly kind: 'LOADING' }
  | { readonly kind: 'READY'; readonly preview: GuardPreview }
  | { readonly kind: 'ERROR'; readonly error: string };

/**
 * Read-only TradeGuard preview of the entered swap at the current head block, re-read at every new
 * block (P5 Phase 2, Gate 2). It never changes the quote, the plan or the calldata: it only reads
 * (eth_call) and reports. A changed input drops the previous result at once; a new block keeps it
 * on screen until the new read is in.
 */
export function useGuardPreview(p: {
  s: Shared;
  pool: PoolConfig;
  tokenIn: Address;
  mode: 'EXACT_INPUT' | 'EXACT_OUTPUT';
  amount: bigint | undefined;
  headNumber: bigint | undefined;
}): GuardState {
  const { s, pool, tokenIn, mode, headNumber } = p;
  const amount = p.amount === 0n ? undefined : p.amount;
  const inputKey = `${pool.key.hooks}|${pool.key.currency0}|${pool.key.currency1}|${tokenIn}|${mode}|${amount ?? '-'}|${s.refreshKey}`;
  const [state, setState] = useState<{ key: string; value: GuardState }>({ key: '', value: { kind: 'NONE' } });
  const ready = pool.guard !== undefined && s.deploymentOk && headNumber !== undefined;
  useEffect(() => {
    if (!ready || headNumber === undefined) return;
    let live = true;
    readGuardPreview(s.client, s.cfg, pool, { tokenIn, mode, amount, blockNumber: headNumber })
      .then((preview) => live && setState({ key: inputKey, value: { kind: 'READY', preview } }))
      .catch((e: unknown) => live && setState({ key: inputKey, value: { kind: 'ERROR', error: errorText(e, 'TradeGuard read failed') } }));
    return () => {
      live = false;
    };
  }, [ready, s.client, s.cfg, pool, tokenIn, mode, amount, headNumber, inputKey]);
  if (pool.guard === undefined) return { kind: 'NONE' };
  if (!s.deploymentOk) return { kind: 'WAITING' };
  return state.key === inputKey ? state.value : { kind: 'LOADING' };
}
