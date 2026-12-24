/**
 * ONE runOnce = one pass from the stored checkpoint to the node's head, in batches of at most `maxRange` blocks, each
 * batch committed atomically by the store. Before every batch the stored tip is checked against the node. Rules:
 *  - another worker holds the chain lock         -> LOCK_HELD, nothing touched;
 *  - config / manifest does not match the node   -> BLOCKED_CONFIG, nothing written;
 *  - RPC lost (after the client's retries), a malformed or self-contradicting answer, an undecodable log, a lost
 *    checkpoint race (cas_lost), a node that will not make up its mind (parent_hash_mismatch, reorg_storm)
 *                                                -> DEGRADED, checkpoint stays where it was, the next run retries;
 *  - the stored tip left the node's chain         -> repaired (reorg.ts: rewind to the common ancestor, one
 *    transaction) when the fork is at most `window` blocks deep; deeper, or the database refuses a conflicting
 *    duplicate                                    -> RESYNC_REQUIRED, nothing repaired, later runs refuse until the
 *    namespace is retired (src/bin/retire-namespace.ts).
 */
import type { Client } from 'pg';
import { checkLink } from '../sync/chain-link.ts';
import { ANVIL_CHAIN_ID, classifyBehind } from './node-behind.ts';
import { repairReorg } from './reorg.ts';
import { fetchHeader, fetchHeaders, fetchLogs, fetchTxMeta, IntegrityError } from './chain-fetch.ts';
import { ConfigError, verifyChain, type IndexerConfig } from './config.ts';
import { DecodeError, decodeLogs } from './decode.ts';
import { failureDetail, type FailureDetail } from './error-detail.ts';
import { RpcError, type RpcClient } from './rpc.ts';
import { CasLost, StoreConflict, findNamespace, knownTokenIds, markDegraded, openNamespace, readCheckpoint, rewind, setStatus, tryLock, unlock, writeBatch } from './store.ts';

export type RunStatus = 'SYNCING' | 'DEGRADED' | 'RESYNC_REQUIRED' | 'BLOCKED_CONFIG' | 'LOCK_HELD';
export type RunResult = {
  status: RunStatus;
  errorClass?: string;
  message?: string;
  /** reached the node's head in this run (false when stopped by maxBatches or by a failure) */
  caughtUp: boolean;
  ns: number | null;
  indexedHeight: bigint | null;
  indexedHash: string | null;
  batches: number;
  logsKept: number;
  logsDropped: number;
  /** reorgs repaired in this run: REAL ones only (a node that is merely behind, or answers differently once, is not counted) */
  reorgs: number;
  /** P7-6a: set when an RpcError or an IntegrityError ended the pass (method, kind, status/code, block, sanitized detail) */
  failure?: FailureDetail;
};
/**
 * Memory of ONE worker process between passes (the loop owns one). `behindPolls`: passes in a row that saw a node behind
 * our tip WITHOUT its head rising since the previous one; `behindHead`: the node head seen by the last of them.
 * B1-01: a slow node that is catching up (head below ours but rising) is not an evm_revert, so a poll whose head rose
 * starts the streak over (0). A revert leaves the head where it is (or lower) until we see it K times.
 */
export type WorkerState = { behindPolls: number; behindHead?: bigint };
export const newWorkerState = (): WorkerState => ({ behindPolls: 0 });
export type RunOptions = {
  cfg: IndexerConfig; rpc: RpcClient; db: Client;
  /** blocks per batch */
  maxRange?: number; maxBatches?: number;
  /** reorg window W: the deepest reorg that is repaired (default 64) */
  window?: number;
  /** largest block span of one eth_getLogs call; wider batches are split in half (default: unlimited) */
  maxLogRange?: number;
  /** reorgs repaired inside one run before it gives up as DEGRADED 'reorg_storm' (default 8) */
  maxReorgs?: number;
  /** consecutive "next block does not extend the stored tip" answers tolerated before DEGRADED (default 3) */
  stallRetries?: number;
  /** checked at every batch boundary: once aborted the run returns what it has (a consistent prefix), never mid-batch */
  signal?: AbortSignal;
  /** shared by the passes of one worker process; without it a node that is behind is never treated as a revert */
  state?: WorkerState;
  /** chain 31337 only: consecutive passes with a node behind our tip (same hash at its head) and its head NOT rising before it counts as evm_revert (default 3) */
  regressPolls?: number;
};

export async function runOnce(o: RunOptions): Promise<RunResult> {
  const res: RunResult = { status: 'SYNCING', caughtUp: false, ns: null, indexedHeight: null, indexedHash: null, batches: 0, logsKept: 0, logsDropped: 0, reorgs: 0 };
  if (!(await tryLock(o.db, o.cfg.chainId))) return { ...res, status: 'LOCK_HELD' };
  try {
    return await pass(o, res);
  } catch (e) {
    return await fail(o, res, e);
  } finally {
    await unlock(o.db, o.cfg.chainId).catch(() => undefined);
  }
}

async function pass(o: RunOptions, res: RunResult): Promise<RunResult> {
  const { cfg, rpc, db } = o;
  const maxRange = BigInt(o.maxRange ?? 500);
  const { head: head0, codeDigests } = await verifyChain(rpc, cfg);
  let head = head0;
  const [window, maxReorgs, stallRetries] = [BigInt(o.window ?? 64), o.maxReorgs ?? 8, o.stallRetries ?? 3];
  const regressPolls = o.regressPolls ?? 3;
  let [stalls, flaps] = [0, 0];
  const ns = await openNamespace(db, cfg, codeDigests);
  res.ns = ns;
  const start = await readCheckpoint(db, ns);
  res.indexedHeight = start.height;
  res.indexedHash = start.hash;
  if (start.status === 'RESYNC_REQUIRED') return { ...res, status: 'RESYNC_REQUIRED', errorClass: 'resync_pending', message: 'a previous run asked for a resync: retire the namespace (retire-namespace --confirm) to start a new one' };

  for (;;) {
    if (o.signal?.aborted) return res;
    const cp = await readCheckpoint(db, ns);
    const from = cp.height === null ? cfg.deploymentBlock : cp.height + 1n;
    // The stored tip must still be on the node's chain, even when there is nothing new to read.
    if (cp.height !== null && cp.hash !== null) {
      const tip = await fetchHeader(rpc, cp.height);
      const v = checkLink({ number: cp.height, hash: cp.hash, parentHash: '' }, tip);
      if (v.kind === 'linked') {
        if (o.state) resetStreak(o.state);
      } else {
        const why = v.kind === 'head-behind' ? 'head_behind' : 'tip_hash_changed';
        const behind = v.kind === 'head-behind' ? await classifyBehind(db, rpc, ns, cp.height) : undefined;
        if (behind?.kind === 'behind') {
          // A node that is behind (not forked): never repaired, never counted as a reorg, never RESYNC_REQUIRED, however far behind.
          const polls = o.state === undefined ? 0 : countBehind(o.state, behind.nodeHead);
          const revert = o.state !== undefined && cfg.chainId === ANVIL_CHAIN_ID && behind.ancestor !== undefined && polls >= regressPolls;
          if (!revert) return await stop(o, res, 'DEGRADED', 'node_behind', `node head ${behind.nodeHead} is below the stored tip ${cp.height} and its chain agrees with ours: waiting for the node${o.state && cfg.chainId === ANVIL_CHAIN_ID ? ` (${polls}/${regressPolls} polls without the head rising)` : ''}`, behind.nodeHead, behind.nodeHeadHash);
          if (res.reorgs >= maxReorgs) return await stop(o, res, 'DEGRADED', 'reorg_storm', `${res.reorgs} reorgs repaired in one run and the node's chain still moves (head_regressed)`, head);
          resetStreak(o.state as WorkerState);
          await rewind(db, ns, { ancestor: behind.ancestor as { height: bigint; hash: string }, oldHeight: cp.height, expectHash: cp.hash, expectRevision: cp.revision, newHash: null, reason: 'head_regressed' });
          res.reorgs++;
          res.indexedHeight = behind.ancestor?.height ?? null;
          res.indexedHash = behind.ancestor?.hash ?? null;
          head = BigInt(await rpc.call<string>('eth_blockNumber', []));
          continue;
        }
        if (res.reorgs >= maxReorgs) return await stop(o, res, 'DEGRADED', 'reorg_storm', `${res.reorgs} reorgs repaired in one run and the node's chain still moves (${why})`, head);
        if (flaps > maxReorgs) return await stop(o, res, 'DEGRADED', 'node_flapping', `the node's answer about the stored tip ${cp.height} keeps changing (${flaps} times); nothing repaired`, head);
        const rep = await repairReorg(db, rpc, ns, { height: cp.height, hash: cp.hash, revision: cp.revision }, tip, window);
        if (rep.kind === 'too_deep') return await stop(o, res, 'RESYNC_REQUIRED', 'reorg_too_deep', `stored tip ${cp.height} left the node's chain (${why}) and no common ancestor within ${window} blocks; a resync is required`, head);
        if (rep.kind === 'unchanged') flaps++;
        else { res.reorgs++; res.indexedHeight = rep.ancestor.number; res.indexedHash = rep.ancestor.hash; }
        head = BigInt(await rpc.call<string>('eth_blockNumber', []));
        continue;
      }
    }
    if (from > head) return { ...res, caughtUp: true };
    if (o.maxBatches !== undefined && res.batches >= o.maxBatches) return res;
    const to = from + maxRange - 1n > head ? head : from + maxRange - 1n;

    const headers = await fetchHeaders(rpc, from, to);
    const first = headers[0];
    if (first === undefined) throw new IntegrityError('header_missing', `no headers for ${from}..${to}`, { method: 'eth_getBlockByNumber', blockNumber: from });
    if (cp.hash === null && first.hash !== cfg.deploymentBlockHash) return await stop(o, res, 'RESYNC_REQUIRED', 'deployment_hash_changed', 'deployment block hash changed under us', head);
    // The tip was just confirmed, yet the next block does not extend it (or the batch is not a chain): a node that
    // contradicts itself. Ask again a few times (a real reorg shows up as a changed tip next iteration), then give up.
    const broken = (cp.hash !== null && first.parentHash !== cp.hash ? `block ${first.number} does not extend the stored tip ${cp.hash}` : undefined)
      ?? headers.slice(1).map((cur, i) => (cur.parentHash !== (headers[i] as typeof cur).hash ? `block ${cur.number} does not extend block ${cur.number - 1n}` : undefined)).find((m) => m !== undefined);
    if (broken !== undefined) {
      if (++stalls > stallRetries) return await stop(o, res, 'DEGRADED', 'parent_hash_mismatch', broken, head);
      continue;
    }
    stalls = 0;

    const logs = await fetchLogs(rpc, cfg, headers, o.maxLogRange === undefined ? undefined : BigInt(o.maxLogRange));
    const ids = logs.flatMap((l) => (l.topics.length === 4 && String(l.address).toLowerCase() === cfg.positionManager ? [BigInt(l.topics[3] as string)] : []));
    const { kept, dropped } = decodeLogs(logs, cfg, await knownTokenIds(db, ns, ids));
    const txMeta = await fetchTxMeta(rpc, kept.map((d) => d.log.txHash));
    const last = headers[headers.length - 1] as (typeof headers)[number];
    head = await headNow(rpc, head);
    await writeBatch(db, ns, {
      blocks: headers.map((h) => ({ hash: h.hash, height: h.number, parentHash: h.parentHash, time: h.time })),
      decoded: kept, txMeta, expectHash: cp.hash, expectRevision: cp.revision, observedHead: head, observedHeadHash: last.number === head ? last.hash : null,
    });
    res.batches++;
    res.logsKept += kept.length;
    res.logsDropped += dropped;
    res.indexedHeight = last.number;
    res.indexedHash = last.hash;
  }
}

/**
 * P7-E2: the node's head as of NOW, asked before every batch is written. A catch-up can run for minutes; measured against the head of its
 * first second the last batch said "lag 0" while the chain was 49 blocks further (24/12/2026). Only ever raised: a balanced endpoint may
 * answer from a node a little behind, and the blocks up to the known head still have to be read.
 */
async function headNow(rpc: RpcClient, known: bigint): Promise<bigint> {
  const now = BigInt(await rpc.call<string>('eth_blockNumber', []));
  return now > known ? now : known;
}

async function stop(o: RunOptions, res: RunResult, status: RunStatus, errorClass: string, message: string, head?: bigint, headHash?: string): Promise<RunResult> {
  endStreak(o, errorClass);
  if (res.ns !== null) await setStatus(o.db, res.ns, status, errorClass, head, headHash);
  return { ...res, status, errorClass, message };
}

/** "K node_behind polls IN A ROW": a pass that ends for any other reason (outage, rate limit, config, ...) breaks the row. */
function endStreak(o: RunOptions, errorClass: string): void {
  if (o.state !== undefined && errorClass !== 'node_behind') resetStreak(o.state);
}

function resetStreak(st: WorkerState): void {
  st.behindPolls = 0;
  delete st.behindHead;
}

/** B1-01: one more "node behind" poll. A head above the previous poll's is a node syncing: the streak starts over (0). */
function countBehind(st: WorkerState, nodeHead: bigint): number {
  const rose = st.behindHead !== undefined && nodeHead > st.behindHead;
  st.behindHead = nodeHead;
  st.behindPolls = rose ? 0 : st.behindPolls + 1;
  return st.behindPolls;
}

/** Failure mapping. The checkpoint is never touched here. Anything unexpected is rethrown (no class). */
async function fail(o: RunOptions, res: RunResult, e: unknown): Promise<RunResult> {
  const msg = (e as Error).message;
  if (e instanceof RpcError && e.kind === 'aborted') return res; // shutdown while waiting for the node: not an error, nothing written
  if (e instanceof ConfigError) { endStreak(o, e.code); return { ...res, status: 'BLOCKED_CONFIG', errorClass: e.code, message: msg }; }
  if (e instanceof CasLost) return await stop(o, res, 'DEGRADED', 'cas_lost', msg);
  if (e instanceof StoreConflict) return await stop(o, res, 'RESYNC_REQUIRED', 'lq001_conflict', msg);
  const errorClass = e instanceof RpcError ? (e.kind === 'unavailable' ? 'rpc_unavailable' : e.kind === 'rate_limited' ? 'rpc_rate_limited' : 'rpc_error') : e instanceof IntegrityError ? e.errorClass : e instanceof DecodeError ? 'decode_error' : undefined;
  if (errorClass === undefined) throw e;
  endStreak(o, errorClass);
  if (res.ns !== null) await setStatus(o.db, res.ns, 'DEGRADED', errorClass);
  else {
    // P7-E1: the node failed before the namespace was opened (verifyChain is the first thing a pass does). Without this the row kept its old
    // time and the API could only say STALE ("the worker is silent"), which is not what happened.
    const ns = await findNamespace(o.db, o.cfg);
    if (ns !== undefined) await markDegraded(o.db, ns, errorClass);
  }
  const failure = failureDetail(e);
  return { ...res, status: 'DEGRADED', errorClass, message: msg, ...(failure === undefined ? {} : { failure }) };
}
