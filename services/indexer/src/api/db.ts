/**
 * The API's one door to PostgreSQL. One request = one REPEATABLE READ READ ONLY transaction on a connection of the api_reader
 * role (VIEWs only): the sync row, the scope checks, the cursor checks and every row of the answer come from the same snapshot.
 * A slow, down or restarting database is a retryable NOT_READY (503), never a hang and never a crash; a bug in a query is NOT
 * mapped (it stays a raw error and becomes INTERNAL at the top). Nothing here can write: the role has no write privilege and
 * the transaction is READ ONLY as well.
 */
import { Pool, type PoolClient } from 'pg';
import type { DbSsl } from '../db/tls.ts';
import type { CursorBody } from './cursor.ts';
import { ApiError, type Meta } from './errors.ts';
import { buildMeta, classifySync, deploymentIdOf, type Classified, type SyncRow } from './meta.ts';

export type Row = Record<string, unknown>;
export type ApiDbOptions = { url: string; ssl?: DbSsl; chainId: bigint; confirmations: bigint; staleAfterS: number; statementTimeoutMs: number; connectTimeoutMs: number; poolSize: number };

export type Snapshot = {
  q: (sql: string, params?: unknown[]) => Promise<Row[]>;
  row: SyncRow;
  cls: Classified;
  chainId: string;
  deploymentId: string;
  asOf: { height: bigint; hash: string } | null;
  /** 503 RESYNC_REQUIRED / NOT_READY unless the checkpoint can be served; returns the as-of block otherwise */
  requireAsOf: () => { height: bigint; hash: string };
  checkScope: (s: { chainId: string; deploymentId: string }) => void;
  checkCursor: (c: CursorBody) => Promise<void>;
  meta: (methodology?: Record<string, unknown>) => Meta;
};

const NODE_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);
const TRANSIENT_MSG = /connection terminated|timeout exceeded when trying to connect|query read timeout|connection error|cannot use a pool after calling end|server closed the connection/i;
/** connection / resource / operator-intervention / auth classes of SQLSTATE (incl. 57014 statement_timeout, 57P01 shutdown), network errors */
export function isTransientDbError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const code = (e as { code?: unknown }).code;
  if (typeof code === 'string' && NODE_CODES.has(code)) return true;
  if (typeof code === 'string' && /^[0-9]{2}[0-9A-Z]{3}$/.test(code)) return /^(08|28|53|57)/.test(code);
  return TRANSIENT_MSG.test(e.message);
}
const notReady = (): ApiError => new ApiError('NOT_READY', 'the database is not available right now, try again shortly');

const SYNC_SQL = `SELECT s.ns::text AS ns, s.chain_id::text AS chain_id, n.manifest_digest, s.status, s.indexed_height::text AS indexed_height, s.indexed_hash,
       s.indexed_is_canonical, s.dataset_revision::text AS dataset_revision, s.observed_head::text AS observed_head, s.observed_head_hash,
       s.last_error_class, s.updated_at, floor(extract(epoch FROM clock_timestamp() - s.updated_at))::float8 AS age
  FROM indexer.v_sync_state s JOIN indexer.v_namespaces n ON n.ns = s.ns WHERE s.chain_id = $1`;

export class ApiDb {
  private readonly pool: Pool;
  private readonly o: ApiDbOptions;

  private constructor(pool: Pool, o: ApiDbOptions) {
    this.pool = pool;
    this.o = o;
  }

  static open(o: ApiDbOptions): ApiDb {
    const pool = new Pool({
      connectionString: o.url, ssl: o.ssl ?? false, max: o.poolSize, connectionTimeoutMillis: o.connectTimeoutMs, idleTimeoutMillis: 10_000,
      statement_timeout: o.statementTimeoutMs, query_timeout: o.statementTimeoutMs + 2_000, idle_in_transaction_session_timeout: 15_000, application_name: 'liqsentry-api',
    });
    pool.on('error', () => undefined); // an idle connection that dies must not crash the process; the next request opens a new one
    return new ApiDb(pool, o);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  /** `SELECT 1` through the pool: the database answers and the role can log in */
  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async withSnapshot<T>(fn: (s: Snapshot) => Promise<T>): Promise<T> {
    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch (e) {
      throw isTransientDbError(e) ? notReady() : e;
    }
    // a connection that dies between two statements emits 'error' on the client: without a listener that is an uncaught exception
    const onError = (): void => undefined;
    client.on('error', onError);
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      return await fn(await this.load(client));
    } catch (e) {
      throw isTransientDbError(e) ? notReady() : e;
    } finally {
      client.removeListener('error', onError);
      try {
        await client.query('ROLLBACK');
        client.release();
      } catch {
        client.release(true);
      }
    }
  }

  private async load(client: PoolClient): Promise<Snapshot> {
    const q = async (sql: string, params: unknown[] = []): Promise<Row[]> => (await client.query(sql, params)).rows as Row[];
    const x = (await q(SYNC_SQL, [this.o.chainId.toString()]))[0];
    if (x === undefined) throw new ApiError('NOT_READY', 'no active namespace for this chain yet: the indexer has not started');
    const row: SyncRow = {
      ns: Number(x['ns']), chainId: String(x['chain_id']), status: String(x['status']), indexedHeight: (x['indexed_height'] as string | null), indexedHash: (x['indexed_hash'] as string | null),
      indexedIsCanonical: (x['indexed_is_canonical'] as boolean | null), datasetRevision: String(x['dataset_revision']), observedHead: (x['observed_head'] as string | null),
      observedHeadHash: (x['observed_head_hash'] as string | null), lastErrorClass: (x['last_error_class'] as string | null),
      updatedAt: (x['updated_at'] as Date).toISOString(), ageSeconds: Math.max(0, Number(x['age'])),
    };
    const cls = classifySync(row, { confirmations: this.o.confirmations, staleAfterS: this.o.staleAfterS });
    const deploymentId = deploymentIdOf(String(x['manifest_digest']));
    const asOf = row.indexedHeight === null || row.indexedHash === null ? null : { height: BigInt(row.indexedHeight), hash: row.indexedHash };
    const confirmations = this.o.confirmations;
    return {
      q, row, cls, chainId: row.chainId, deploymentId, asOf,
      requireAsOf: () => {
        if (cls.syncStatus === 'RESYNC_REQUIRED') throw new ApiError('RESYNC_REQUIRED', 'the index must be rebuilt (operator action needed)');
        if (!cls.serving || asOf === null) throw new ApiError('NOT_READY', 'the index has no checkpoint yet');
        return asOf;
      },
      checkScope: (s) => {
        if (s.chainId !== row.chainId) throw new ApiError('SCOPE_MISMATCH', 'chainId is not the chain this API serves', { field: 'chainId', reason: 'mismatch' });
        if (s.deploymentId !== deploymentId) throw new ApiError('SCOPE_MISMATCH', 'deploymentId is not the deployment this API serves', { field: 'deploymentId', reason: 'mismatch' });
      },
      checkCursor: async (c) => {
        const stale = (): never => {
          throw new ApiError('STALE_CURSOR', 'the data changed since this cursor was issued: start again from the first page', { field: 'cursor', reason: 'stale' });
        };
        if (c.rev !== row.datasetRevision) return stale();
        if (asOf === null || BigInt(c.asOfHeight) > asOf.height) return stale();
        const ok = await q('SELECT 1 FROM indexer.v_blocks WHERE ns = $1 AND hash = $2 AND height = $3', [row.ns, c.asOfHash, c.asOfHeight]);
        if (ok.length === 0) return stale();
      },
      meta: (methodology = {}) => buildMeta({ row, cls, deploymentId, confirmations, generatedAt: new Date(), methodology }),
    };
  }
}
