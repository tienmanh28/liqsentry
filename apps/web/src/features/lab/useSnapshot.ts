import { useCallback, useEffect, useState } from 'react';
import { SchemaError } from '../../lib/indexer/schema.ts';
import { parseSnapshot, type Snapshot } from '../../lib/lab/snapshot.ts';

export const SNAPSHOT_URL = '/lab-snapshot.json';
const MAX_CHARS = 1_000_000;

export type SnapshotState = { status: 'loading' } | { status: 'ready'; snapshot: Snapshot } | { status: 'error'; reason: string };

/** reads the ONE sanitized snapshot shipped with the web build; anything that fails the strict check is an error, never a partial view */
export function useSnapshot(url: string = SNAPSHOT_URL): { state: SnapshotState; retry: () => void } {
  const [state, setState] = useState<SnapshotState>({ status: 'loading' });
  const [kick, setKick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    const done = (s: SnapshotState) => {
      if (!cancelled) setState(s);
    };
    void (async () => {
      try {
        const res = await fetch(url, { cache: 'no-store', credentials: 'omit' });
        if (!res.ok) return done({ status: 'error', reason: `HTTP ${res.status}` });
        const text = await res.text();
        if (text.length > MAX_CHARS) return done({ status: 'error', reason: 'snapshot too large' });
        done({ status: 'ready', snapshot: parseSnapshot(JSON.parse(text)) });
      } catch (e) {
        done({ status: 'error', reason: e instanceof SchemaError || e instanceof SyntaxError ? e.message.slice(0, 200) : 'could not be read' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, kick]);
  return { state, retry: useCallback(() => setKick((k) => k + 1), []) };
}
