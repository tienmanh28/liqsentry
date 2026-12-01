import { useCallback, useEffect, useReducer, useRef } from 'react';
import { initialPaging, pagingReducer, type PagingState } from '../../lib/indexer/paging.ts';
import type { Failure } from '../../lib/indexer/client.ts';
import type { Meta, Page } from '../../lib/indexer/schema.ts';

export type Loaded<T> = { ok: true; data: readonly T[]; page: Page | undefined; meta: Meta } | { ok: false; failure: Failure };
export type Loader<T> = (cursor: string | undefined) => Promise<Loaded<T>>;

/**
 * Drives the keyset paging reducer: first page on mount, "load more" on request, and a restart (not an append) when the dataset
 * revision changes under the cursor. The list is keyed by its owner with the React `key` prop, so a new pool/tab/owner is a new list.
 */
export function usePagedList<T>(load: Loader<T>): { state: PagingState<T>; more: () => void; reload: () => void } {
  const [state, dispatch] = useReducer(pagingReducer<T>, undefined, () => initialPaging<T>());
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    dispatch({ type: 'LOAD_FIRST' });
  }, []);
  useEffect(() => {
    if (state.status === 'restart') {
      dispatch({ type: 'LOAD_FIRST' });
      return;
    }
    if (state.status !== 'loading' && state.status !== 'loading_more') return;
    const first = state.status === 'loading';
    let cancelled = false;
    void loadRef.current(first ? undefined : (state.nextCursor ?? undefined)).then((r) => {
      if (cancelled) return;
      dispatch(r.ok ? { type: 'LOADED', first, items: r.data, page: r.page, meta: r.meta } : { type: 'FAILED', failure: r.failure });
    });
    return () => {
      cancelled = true;
    };
    // only a change of status starts a request; the cursor is read from the same render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);
  const more = useCallback(() => dispatch({ type: 'LOAD_MORE' }), []);
  const reload = useCallback(() => dispatch({ type: 'LOAD_FIRST' }), []);
  return { state, more, reload };
}
