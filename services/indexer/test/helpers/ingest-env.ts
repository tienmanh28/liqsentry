/**
 * Shared setup of the ingest Anvil tests: one devstack (own Anvil + known activity) and one PostgreSQL per test file,
 * a fresh database + indexer_writer connection per test, the manifest (pool A + TradeGuard pool, pool B left out on
 * purpose), and a content snapshot to compare runs.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Client } from 'pg';
import { startDevStack, type DevStack } from '../../../../apps/web/scripts/devstack.ts';
import { parseManifest, type IndexerConfig } from '../../src/ingest/config.ts';
import { RpcClient } from '../../src/ingest/rpc.ts';
import { runOnce, type RunResult, type WorkerState } from '../../src/ingest/worker.ts';
import { createDb, type TestDb } from './db-fixture.ts';
import { generateActivity, type DevManifest } from './devstack-activity.ts';
import { connect, startPg, type PgServer } from './pg-harness.ts';
import { startProxy, type Proxy } from './proxy-rpc.ts';

export const FACTS = ['pool_inits', 'swaps', 'liquidity_changes', 'donations', 'nft_transfers', 'position_mirrors', 'oracle_rounds'];
export const TABLES = ['blocks', 'raw_logs', 'tx_meta', ...FACTS];
export type RunOpts = { rpc?: RpcClient; cfg?: IndexerConfig; maxRange?: number; maxBatches?: number; window?: number; maxLogRange?: number; maxReorgs?: number; stallRetries?: number; signal?: AbortSignal; state?: WorkerState; regressPolls?: number };

export type Env = Awaited<ReturnType<typeof setupEnv>>;
export async function setupEnv(fromPort: number) {
  const dir = mkdtempSync(join(tmpdir(), 'p6-ingest-'));
  const stack: DevStack = await startDevStack({ fromPort, outFiles: [join(dir, 'deployment.json')] });
  await generateActivity(stack);
  const manifest = stack.config as unknown as DevManifest;
  const cfg: IndexerConfig = parseManifest({ ...manifest, pools: [manifest.pools[0]] }, { expectedChainId: 31337 });
  const poolB = parseManifest({ ...manifest, pools: [manifest.pools[1]], hookedPools: [] }, { expectedChainId: 31337 }).pools[0]?.poolId as string;
  const pg: PgServer = await startPg();
  const admin: Client = await connect(pg.config, 'p6-admin');
  const dbs: TestDb[] = [];
  const proxies: Proxy[] = [];

  const q = async (db: TestDb, sql: string) => (await db.owner.query(sql)).rows as Record<string, unknown>[];
  const env = {
    stack, manifest, cfg, poolB, dep: cfg.deploymentBlock, q,
    num: async (db: TestDb, sql: string) => Number((await q(db, sql))[0]?.['n']),
    client: (url = stack.node.rpc, over: Record<string, unknown> = {}) => new RpcClient({ url, timeoutMs: 5_000, retries: 1, backoffMs: () => 0, sleep: async () => undefined, ...over }),
    async fresh(): Promise<{ db: TestDb; w: Client }> {
      const db = await createDb(pg, admin);
      dbs.push(db);
      return { db, w: await db.asRole('indexer_writer') };
    },
    async proxy(): Promise<Proxy> {
      const p = await startProxy(stack.node.rpc);
      proxies.push(p);
      return p;
    },
    run: (w: Client, o: RunOpts = {}): Promise<RunResult> =>
      runOnce({ cfg: o.cfg ?? cfg, rpc: o.rpc ?? env.client(), db: w, ...(o.maxRange === undefined ? {} : { maxRange: o.maxRange }), ...(o.maxBatches === undefined ? {} : { maxBatches: o.maxBatches }),
        ...(o.window === undefined ? {} : { window: o.window }), ...(o.maxLogRange === undefined ? {} : { maxLogRange: o.maxLogRange }),
        ...(o.maxReorgs === undefined ? {} : { maxReorgs: o.maxReorgs }), ...(o.stallRetries === undefined ? {} : { stallRetries: o.stallRetries }), ...(o.signal === undefined ? {} : { signal: o.signal }),
        ...(o.state === undefined ? {} : { state: o.state }), ...(o.regressPolls === undefined ? {} : { regressPolls: o.regressPolls }) }),
    /** Identical data <=> identical snapshot: row counts + content digest per table, and the checkpoint. */
    async snapshot(db: TestDb) {
      const out: Record<string, unknown> = {};
      for (const t of TABLES) out[t] = (await q(db, `SELECT count(*)::int AS n, md5(coalesce(string_agg((to_jsonb(x) - 'ns')::text, '|' ORDER BY (to_jsonb(x) - 'ns')::text), '')) AS d FROM indexer.${t} x`))[0];
      out['sync'] = (await q(db, 'SELECT indexed_height::text AS h, indexed_hash AS hash, dataset_revision::text AS rev FROM indexer.sync_state'))[0];
      return out;
    },
    sync: async (db: TestDb) => (await q(db, 'SELECT status, last_error_class AS err, indexed_height::text AS h FROM indexer.sync_state'))[0],
    /** One straight run into its own database; the yardstick for "same data". Built once. */
    reference: undefined as undefined | Promise<{ snap: Record<string, unknown>; res: RunResult }>,
    teardown: async () => {
      for (const p of proxies) await p.close().catch(() => undefined);
      for (const d of dbs) await d.drop().catch(() => undefined);
      await admin.end().catch(() => undefined);
      pg.stop();
      stack.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  env.reference = (async () => {
    const { db, w } = await env.fresh();
    const res = await env.run(w);
    return { snap: await env.snapshot(db), res };
  })();
  return env;
}
