/**
 * The worker's only write path (connected as indexer_writer). One batch = ONE transaction:
 * blocks + raw_logs + fact rows + tx_meta + checkpoint (cas_checkpoint). Duplicate keys with the same content are
 * silent no-ops (database triggers); with other content the database raises LQ001 and we stop: never overwritten.
 */
import type { Client } from 'pg';
import { ConfigError, type IndexerConfig } from './config.ts';
import type { Header } from '../sync/chain-link.ts';
import type { Decoded } from './decode.ts';
import { saltFromTokenId, tokenIdFromSalt } from './token-id.ts';

/** The checkpoint changed under us (should be impossible while we hold the advisory lock). The batch was rolled back. */
export class CasLost extends Error {
  constructor() {
    super('checkpoint compare-and-set lost: another writer moved it');
    this.name = 'CasLost';
  }
}
/** LQ001: the same occurrence key already holds DIFFERENT content. Nothing was written. */
export class StoreConflict extends Error {
  constructor(detail: string) {
    super(`conflicting duplicate (LQ001): ${detail}`);
    this.name = 'StoreConflict';
  }
}

const LOCK_CLASS = 0x4c51; // 'LQ'
const TABLES = new Set(['pool_inits', 'swaps', 'liquidity_changes', 'donations', 'position_mirrors', 'nft_transfers', 'oracle_rounds']);
const COLUMN = /^[a-z0-9_]+$/;

/** Session-level advisory lock per chain id: only one worker may write for a chain; freed if the connection dies. */
export async function tryLock(c: Client, chainId: number): Promise<boolean> {
  return ((await c.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1::int, $2::int) AS ok', [LOCK_CLASS, chainId])).rows[0] as { ok: boolean }).ok;
}
export async function unlock(c: Client, chainId: number): Promise<void> {
  await c.query('SELECT pg_advisory_unlock($1::int, $2::int)', [LOCK_CLASS, chainId]);
}

const lq001 = (e: unknown) => (e as { code?: string }).code === 'LQ001';
async function rollback(c: Client): Promise<void> {
  await c.query('ROLLBACK').catch(() => undefined);
}

/**
 * Open (or re-open) the namespace of this exact deployment + manifest and store its configuration. All or nothing.
 * Another active namespace on the same chain (e.g. after an Anvil reset) is refused: retiring it is an operator step.
 */
export async function openNamespace(c: Client, cfg: IndexerConfig, codeDigests: Record<string, string>): Promise<number> {
  await c.query('BEGIN');
  try {
    const ins = await c.query<{ id: string }>(
      `INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status)
       VALUES ($1, $2, $3, $4, 'active') ON CONFLICT (chain_id, deployment_block_hash, manifest_digest) WHERE status <> 'retired' DO NOTHING RETURNING id`,
      [cfg.chainId, cfg.deploymentBlock.toString(), cfg.deploymentBlockHash, cfg.manifestDigest],
    );
    let id = ins.rows[0]?.id;
    if (id === undefined) {
      const row = (await c.query<{ id: string; status: string }>(
        'SELECT id, status FROM indexer.namespaces WHERE chain_id = $1 AND deployment_block_hash = $2 AND manifest_digest = $3 AND status <> \'retired\'',
        [cfg.chainId, cfg.deploymentBlockHash, cfg.manifestDigest],
      )).rows[0] as { id: string; status: string };
      if (row.status !== 'active') throw new ConfigError('namespace_not_active', `namespace ${row.id} is ${row.status}`);
      id = row.id;
    }
    const contracts: [string, string][] = [['pool_manager', cfg.poolManager], ['position_manager', cfg.positionManager], ...cfg.oracles.map((o): [string, string] => ['mock_oracle', o])];
    for (const [role, address] of contracts) {
      await c.query('INSERT INTO indexer.indexed_contracts (ns, role, address, start_block, code_digest) VALUES ($1,$2,$3,$4,$5)', [id, role, address, cfg.deploymentBlock.toString(), codeDigests[address]]);
    }
    for (const p of cfg.pools) {
      await c.query(
        'INSERT INTO indexer.pools (ns, pool_id, currency0, currency1, fee, tick_spacing, hooks, oracle, max_dev_bps, max_age_s, hooked) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [id, p.poolId, p.currency0, p.currency1, p.fee, p.tickSpacing, p.hooks, p.oracle, p.maxDeviationBps, p.maxAgeSeconds, p.hooked],
      );
    }
    await c.query('INSERT INTO indexer.sync_state (ns) VALUES ($1) ON CONFLICT (ns) DO NOTHING', [id]);
    await c.query('COMMIT');
    return Number(id);
  } catch (e) {
    await rollback(c);
    if ((e as { code?: string }).code === '23505' && /namespaces_one_active_per_chain/.test((e as Error).message)) {
      throw new ConfigError('namespace_conflict', `another active namespace exists for chain ${cfg.chainId}: retire it before indexing a new deployment`);
    }
    if (lq001(e)) throw new ConfigError('config_conflict', `stored configuration differs from the manifest: ${(e as Error).message}`);
    throw e;
  }
}

export type Checkpoint = { height: bigint | null; hash: string | null; revision: bigint; status: string };
export async function readCheckpoint(c: Client, ns: number): Promise<Checkpoint> {
  const r = (await c.query<{ h: string | null; hash: string | null; rev: string; status: string }>(
    'SELECT indexed_height::text AS h, indexed_hash AS hash, dataset_revision::text AS rev, status FROM indexer.sync_state WHERE ns = $1', [ns],
  )).rows[0];
  if (r === undefined) throw new Error(`no sync_state row for namespace ${ns}`);
  return { height: r.h === null ? null : BigInt(r.h), hash: r.hash, revision: BigInt(r.rev), status: r.status };
}

export type Batch = {
  blocks: { hash: string; height: bigint; parentHash: string; time: bigint }[];
  decoded: Decoded[];
  txMeta: { hash: string; from: string; to: string | null }[];
  expectHash: string | null;
  expectRevision: bigint;
  observedHead: bigint;
  observedHeadHash: string | null;
};

async function insertRow(c: Client, table: string, row: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(row);
  if (!TABLES.has(table) || !cols.every((k) => COLUMN.test(k))) throw new Error(`refusing to insert into ${table}`);
  await c.query(`INSERT INTO indexer.${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`, cols.map((k) => row[k]));
}

export async function writeBatch(c: Client, ns: number, b: Batch): Promise<void> {
  const last = b.blocks[b.blocks.length - 1];
  if (last === undefined) throw new Error('writeBatch: empty batch');
  await c.query('BEGIN');
  try {
    for (const k of b.blocks) {
      await c.query('INSERT INTO indexer.blocks (ns, hash, height, parent_hash, block_time) VALUES ($1,$2,$3,$4,$5)', [ns, k.hash, k.height.toString(), k.parentHash, k.time.toString()]);
    }
    // a block seen again after it was orphaned (the old branch came back) is canonical again; facts were no-ops above
    await c.query('UPDATE indexer.blocks SET canonical = TRUE WHERE ns = $1 AND hash = ANY($2::text[]) AND NOT canonical', [ns, b.blocks.map((k) => k.hash)]);
    for (const d of b.decoded) {
      const l = d.log;
      await c.query(
        'INSERT INTO indexer.raw_logs (ns, block_hash, log_index, height, tx_hash, tx_index, emitter, topics, data, decoded_kind) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [ns, l.blockHash, l.logIndex, l.height.toString(), l.txHash, l.txIndex, l.emitter, l.topics, l.data, l.kind],
      );
      await insertRow(c, d.table, { ns, block_hash: l.blockHash, log_index: l.logIndex, height: l.height.toString(), tx_index: l.txIndex, kind: l.kind, ...d.fact });
    }
    for (const t of b.txMeta) {
      await c.query('INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr, to_addr) VALUES ($1,$2,$3,$4)', [ns, t.hash, t.from, t.to]);
    }
    const cas = await c.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1, $2, $3, $4, $5, $3) AS ok', [ns, b.expectHash, b.expectRevision.toString(), last.height.toString(), last.hash]);
    if (cas.rows[0]?.ok !== true) throw new CasLost();
    await c.query(
      "UPDATE indexer.sync_state SET status = 'SYNCING', observed_head = $2, observed_head_hash = $3, last_error_class = NULL, updated_at = now() WHERE ns = $1",
      [ns, b.observedHead.toString(), b.observedHeadHash],
    );
    await c.query('COMMIT');
  } catch (e) {
    await rollback(c);
    if (lq001(e)) throw new StoreConflict((e as Error).message);
    throw e;
  }
}

/** Status/diagnostic columns only: the checkpoint is never touched here. */
/**
 * `observedHead` and `observedHeadHash` are ONE pair: given a head, the hash written with it is the node's block there
 * (or NULL when we do not know it), never the hash left over from another height. Without a head both stay as they were.
 */
export async function setStatus(c: Client, ns: number, status: string, errorClass: string | null, observedHead?: bigint, observedHeadHash?: string): Promise<void> {
  await c.query(
    `UPDATE indexer.sync_state SET status = $2, last_error_class = $3, observed_head = COALESCE($4::bigint, observed_head),
       observed_head_hash = CASE WHEN $4::bigint IS NULL THEN observed_head_hash ELSE $5::text END, updated_at = now() WHERE ns = $1`,
    [ns, status, errorClass, observedHead === undefined ? null : observedHead.toString(), observedHeadHash?.toLowerCase() ?? null],
  );
}

/** Which of these tokenIds already have a ModifyPosition in a CANONICAL block (so a later Transfer of theirs belongs to a manifest pool). */
export async function knownTokenIds(c: Client, ns: number, ids: bigint[]): Promise<Set<bigint>> {
  if (ids.length === 0) return new Set();
  const r = await c.query<{ salt: string }>('SELECT DISTINCT m.salt FROM indexer.position_mirrors m JOIN indexer.blocks b ON b.ns = m.ns AND b.hash = m.block_hash AND b.canonical WHERE m.ns = $1 AND m.salt = ANY($2::text[])', [ns, ids.map(saltFromTokenId)]);
  return new Set(r.rows.map((x) => tokenIdFromSalt(x.salt)));
}

/** The canonical blocks from..to (heights that are not stored are simply absent), for the common-ancestor walk. */
export async function readCanonicalHeaders(c: Client, ns: number, from: bigint, to: bigint): Promise<Map<bigint, Header>> {
  const r = await c.query<{ height: string; hash: string; parent_hash: string }>('SELECT height::text, hash, parent_hash FROM indexer.blocks WHERE ns = $1 AND canonical AND height BETWEEN $2 AND $3', [ns, from.toString(), to.toString()]);
  return new Map(r.rows.map((x) => [BigInt(x.height), { number: BigInt(x.height), hash: x.hash, parentHash: x.parent_hash }]));
}

export type RewindArgs = {
  /** highest stored block that is still on the node's chain */
  ancestor: { height: bigint; hash: string };
  /** the checkpoint the caller based its decision on */
  oldHeight: bigint;
  expectHash: string;
  expectRevision: bigint;
  /** the node's block at oldHeight when the reorg was seen (null: none, the chain got shorter) */
  newHash: string | null;
  /** why the row exists (default 'reorg'); 'head_regressed' = Anvil evm_revert on 31337, see migration 0011 */
  reason?: ReorgReason;
};
export type ReorgReason = 'reorg' | 'head_regressed';
/**
 * Everything ONE reorg changes, in ONE transaction: orphan the canonical blocks above the ancestor (flag only, no row
 * is deleted), write the reorg_log row, move the checkpoint back to the ancestor with dataset_revision + 1 (CAS), and
 * clear the error state. Any failure rolls all of it back. The caller re-ingests the new branch afterwards.
 */
export async function rewind(c: Client, ns: number, a: RewindArgs): Promise<void> {
  const reason = a.reason ?? 'reorg';
  if (reason !== 'reorg' && reason !== 'head_regressed') throw new Error(`rewind: unknown reason ${String(reason)}`);
  if (a.oldHeight <= a.ancestor.height) throw new Error(`rewind: ancestor ${a.ancestor.height} is not below the checkpoint ${a.oldHeight} (depth < 1)`);
  await c.query('BEGIN');
  try {
    const known = await c.query('SELECT 1 FROM indexer.blocks WHERE ns = $1 AND hash = $2 AND height = $3 AND canonical', [ns, a.ancestor.hash, a.ancestor.height.toString()]);
    if (known.rowCount !== 1) throw new Error(`rewind: ancestor ${a.ancestor.height} ${a.ancestor.hash} is not a canonical stored block`);
    await c.query('UPDATE indexer.blocks SET canonical = FALSE WHERE ns = $1 AND canonical AND height > $2', [ns, a.ancestor.height.toString()]);
    const revision = (a.expectRevision + 1n).toString();
    await c.query(
      'INSERT INTO indexer.reorg_log (ns, revision_after, old_hash, new_hash, ancestor_height, ancestor_hash, depth, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [ns, revision, a.expectHash, a.newHash, a.ancestor.height.toString(), a.ancestor.hash, (a.oldHeight - a.ancestor.height).toString(), reason],
    );
    const cas = await c.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1, $2, $3, $4, $5, $6) AS ok', [ns, a.expectHash, a.expectRevision.toString(), a.ancestor.height.toString(), a.ancestor.hash, revision]);
    if (cas.rows[0]?.ok !== true) throw new CasLost();
    await c.query("UPDATE indexer.sync_state SET status = 'SYNCING', last_error_class = NULL, updated_at = now() WHERE ns = $1", [ns]);
    await c.query('COMMIT');
  } catch (e) {
    await rollback(c);
    throw e;
  }
}

/**
 * The live namespace of this exact deployment, without opening or changing anything; undefined when there is none yet. For a pass that
 * failed before openNamespace (P7-E1).
 */
export async function findNamespace(c: Client, cfg: IndexerConfig): Promise<number | undefined> {
  const r = await c.query<{ id: string }>(
    "SELECT id FROM indexer.namespaces WHERE chain_id = $1 AND deployment_block_hash = $2 AND manifest_digest = $3 AND status = 'active'",
    [cfg.chainId, cfg.deploymentBlockHash, cfg.manifestDigest],
  );
  return r.rows[0] === undefined ? undefined : Number(r.rows[0].id);
}

/** "The worker is alive but cannot read the chain": DEGRADED + why. Only over SYNCING / DEGRADED: a RESYNC_REQUIRED is never cleared by an outage. */
export async function markDegraded(c: Client, ns: number, errorClass: string): Promise<void> {
  await c.query("UPDATE indexer.sync_state SET status = 'DEGRADED', last_error_class = $2, updated_at = now() WHERE ns = $1 AND status IN ('SYNCING', 'DEGRADED')", [ns, errorClass]);
}
