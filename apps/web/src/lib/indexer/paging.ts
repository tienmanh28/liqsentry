/**
 * Keyset paging state (PLAN section 9): the API returns `page.nextCursor`; the cursor is only valid for the dataset revision it was
 * issued under. A later page that answers with another revision (or a 409 STALE_CURSOR) is NOT appended: the list restarts from the
 * first page, with a notice. A restart loop is capped so a flapping dataset ends in an error state, not an endless reload.
 */
import type { Failure } from './client.ts';
import type { Meta, Page } from './schema.ts';

export const MAX_RESTARTS = 2;

export type PagingStatus = 'idle' | 'loading' | 'loading_more' | 'ready' | 'restart' | 'error';
export type PagingState<T> = {
  status: PagingStatus;
  items: readonly T[];
  nextCursor: string | null;
  revision: string | null;
  meta: Meta | null;
  failure: Failure | null;
  /** the list was restarted because the data changed under the cursor (the UI tells the user) */
  restarted: boolean;
  restarts: number;
};
export type PagingAction<T> =
  | { type: 'LOAD_FIRST' }
  | { type: 'LOAD_MORE' }
  | { type: 'LOADED'; first: boolean; items: readonly T[]; page: Page | undefined; meta: Meta }
  | { type: 'FAILED'; failure: Failure }
  | { type: 'RESET' };

export const initialPaging = <T>(): PagingState<T> => ({ status: 'idle', items: [], nextCursor: null, revision: null, meta: null, failure: null, restarted: false, restarts: 0 });
export const canLoadMore = <T>(s: PagingState<T>): boolean => s.status === 'ready' && s.nextCursor !== null;

function restart<T>(s: PagingState<T>, failure: Failure): PagingState<T> {
  if (s.restarts >= MAX_RESTARTS) return { ...s, status: 'error', failure };
  return { ...s, status: 'restart', items: [], nextCursor: null, revision: null, failure: null, restarted: true, restarts: s.restarts + 1 };
}

export function pagingReducer<T>(s: PagingState<T>, a: PagingAction<T>): PagingState<T> {
  switch (a.type) {
    case 'RESET': return initialPaging();
    case 'LOAD_FIRST': {
      const keep = s.status === 'restart';
      return { ...s, status: 'loading', items: [], nextCursor: null, revision: null, failure: null, restarted: keep && s.restarted, restarts: keep ? s.restarts : 0 };
    }
    case 'LOAD_MORE': {
      const retry = s.status === 'error'; // a failed first page has no cursor, so only a failed later page can be retried
      if ((s.status !== 'ready' && !retry) || s.nextCursor === null) return s;
      return { ...s, status: 'loading_more', failure: null };
    }
    case 'LOADED': {
      if (a.first) {
        if (s.status !== 'loading') return s;
        return { ...s, status: 'ready', items: a.items, nextCursor: a.page?.nextCursor ?? null, revision: a.meta.datasetRevision, meta: a.meta, failure: null, restarts: 0 };
      }
      if (s.status !== 'loading_more') return s;
      if (a.meta.datasetRevision !== s.revision) return restart(s, { kind: 'stale_cursor' });
      return { ...s, status: 'ready', items: [...s.items, ...a.items], nextCursor: a.page?.nextCursor ?? null, meta: a.meta, failure: null };
    }
    case 'FAILED': {
      if (s.status !== 'loading' && s.status !== 'loading_more') return s;
      if (a.failure.kind === 'stale_cursor') return restart(s, a.failure);
      return { ...s, status: 'error', failure: a.failure };
    }
  }
}
