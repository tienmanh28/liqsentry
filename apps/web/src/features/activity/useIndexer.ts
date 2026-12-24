import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfigError, createClient, resolveBaseUrl, resolveScope, type Failure, type IndexerClient } from '../../lib/indexer/client.ts';
import type { Meta } from '../../lib/indexer/schema.ts';
import { describeSync, type SyncView } from '../../lib/indexer/status.ts';

export const SYNC_POLL_MS = 10_000;
const TICK_MS = 5_000;

export type IndexerLink = {
  baseUrl: string | null;
  configError: string | null;
  /** latest meta (from /v1/sync, or the meta of a 503); null until the first answer */
  meta: Meta | null;
  failure: Failure | null;
  loaded: boolean;
  view: SyncView;
  chainMismatch: { got: string; want: string } | null;
  /** a client bound to the chain/deployment of the sync answer; null while unknown or on a chain mismatch */
  client: IndexerClient | null;
  scopeKey: string;
  refresh: () => void;
};

/** Polls /v1/sync, keeps the age of the answer (so a silent API turns into "not in sync"), and binds the data client to its scope. */
export function useIndexer(expectedChainId: string | undefined): IndexerLink {
  const base = useMemo((): { url: string | null; error: string | null } => {
    try {
      return { url: resolveBaseUrl(import.meta.env), error: null };
    } catch (e) {
      if (e instanceof ConfigError) return { url: null, error: e.message };
      throw e;
    }
  }, []);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [kick, setKick] = useState(0);

  useEffect(() => {
    if (base.url === null) return;
    const probe = createClient({ baseUrl: base.url });
    let cancelled = false;
    const poll = async () => {
      const r = await probe.sync();
      if (cancelled) return;
      setLoaded(true);
      setNow(Date.now());
      // The age belongs to the meta on screen: a poll that brought no new meta must not make the old one look fresh (P7-E1).
      const fresh = r.ok ? r.meta : r.failure.kind === 'resync_required' ? r.failure.meta : null;
      if (fresh !== null) {
        setMeta(fresh);
        setReceivedAt(Date.now());
      }
      setFailure(r.ok ? null : r.failure);
    };
    void poll();
    const id = setInterval(() => void poll(), SYNC_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [base.url, kick]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const view = useMemo(() => describeSync(meta, { elapsedS: Math.max(0, (now - receivedAt) / 1000) }), [meta, now, receivedAt]);
  const scope = meta === null ? null : resolveScope(meta, expectedChainId);
  const chainId = scope?.ok === true ? scope.scope.chainId : '';
  const deploymentId = scope?.ok === true ? scope.scope.deploymentId : '';
  const client = useMemo(() => (base.url === null || chainId === '' ? null : createClient({ baseUrl: base.url, scope: { chainId, deploymentId } })), [base.url, chainId, deploymentId]);
  const chainMismatch = meta !== null && scope?.ok === false && expectedChainId !== undefined ? { got: meta.chainId, want: expectedChainId } : null;
  const refresh = useCallback(() => setKick((k) => k + 1), []);
  return { baseUrl: base.url, configError: base.error, meta, failure, loaded, view, chainMismatch, client, scopeKey: `${chainId}/${deploymentId}`, refresh };
}
