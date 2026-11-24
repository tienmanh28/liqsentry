/**
 * P6 G3-C: the ingest store on real PostgreSQL, connected as indexer_writer (the role the worker really uses).
 * One batch = one transaction: blocks + raw_logs + facts + tx_meta + checkpoint (CAS). Duplicate keys with the same
 * content are idempotent, with other content LQ001 (nothing overwritten). One advisory lock per chain.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { ConfigError, parseManifest, type IndexerConfig } from '../../src/ingest/config.ts';
import type { Decoded } from '../../src/ingest/decode.ts';
import { CasLost, StoreConflict, knownTokenIds, openNamespace, readCheckpoint, setStatus, tryLock, unlock, writeBatch, type Batch } from '../../src/ingest/store.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, type TestDb } from '../helpers/db-fixture.ts';
import { a20, h32 } from '../helpers/fixtures.ts';

const manifest = (over: Record<string, unknown> = {}) => ({
  version: 1, chainId: 31337, rpcUrl: 'http://127.0.0.1:8545',
  deployment: { poolManager: a20(0xa1), positionManager: a20(0xa2) },
  deploymentBlock: '10', deploymentBlockHash: h32(0x10),
  pools: [{ name: 'A', tokenA: a20(2), tokenB: a20(1), fee: 3000, tickSpacing: 60 }],
  hookedPools: [{ name: 'H', poolKey: { currency0: a20(1), currency1: a20(2), fee: 3000, tickSpacing: 60, hooks: a20(0xb1) }, hook: a20(0xb1), oracle: a20(0xc1), maxDeviationBps: 200, maxAgeSeconds: 3600 }],
  ...over,
});
const cfg: IndexerConfig = parseManifest(manifest(), { expectedChainId: 31337 });
const digests = { [a20(0xa1)]: h32(0xd1), [a20(0xa2)]: h32(0xd2), [a20(0xc1)]: h32(0xd3) } as Record<string, `0x${string}`>;

let pg: PgServer, admin: Client, db: TestDb, w: Client, w2: Client;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  w = await db.asRole('indexer_writer');
  w2 = await db.asRole('indexer_writer');
});
after(async () => {
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const count = async (table: string, ns: number) => Number(((await db.owner.query(`SELECT count(*) AS n FROM indexer.${table} WHERE ns = $1`, [ns])).rows[0] as { n: string }).n);
async function snapshot(ns: number) {
  const out: Record<string, unknown> = {};
  for (const t of ['blocks', 'raw_logs', 'tx_meta', 'swaps']) {
    out[t] = (await db.owner.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS d FROM indexer.${t} x WHERE ns = $1`, [ns])).rows[0];
  }
  return out;
}

const swap = (height: number, logIndex: number, amount0 = '-1000'): Decoded => ({
  log: { blockHash: h32(height) as `0x${string}`, logIndex, height: BigInt(height), txHash: h32(0x900 + height) as `0x${string}`, txIndex: 0, emitter: a20(0xa1) as `0x${string}`, topics: [h32(11), h32(12)] as `0x${string}`[], data: '0x', kind: 'swap' },
  table: 'swaps',
  fact: { pool_id: h32(5), sender: a20(8), amount0, amount1: '2000', sqrt_price_x96: '79228162514264337593543950336', liquidity: '1000000', tick: 0, fee: 3000 },
});
const blk = (height: number) => ({ hash: h32(height), height: BigInt(height), parentHash: h32(height - 1), time: 1000n + BigInt(height) });
const batch = (from: number, to: number, expectHash: string | null, decoded: Decoded[] = []): Batch => ({
  blocks: Array.from({ length: to - from + 1 }, (_, i) => blk(from + i)),
  decoded,
  txMeta: [...new Set(decoded.map((d) => d.log.txHash))].map((hash) => ({ hash, from: a20(0x77), to: a20(0xa1) })),
  expectHash, expectRevision: 0n, observedHead: BigInt(to), observedHeadHash: h32(to),
});

let ns = 0;

test('openNamespace stores the namespace, contracts, pools and the sync row; opening again is an idempotent no-op', async () => {
  ns = await openNamespace(w, cfg, digests);
  const again = await openNamespace(w, cfg, digests);
  assert.equal(again, ns);
  assert.equal(await count('indexed_contracts', ns), 3);
  assert.equal(await count('pools', ns), 2);
  assert.equal(await count('sync_state', ns), 1);
  const roles = (await db.owner.query('SELECT role, address, start_block::text AS sb, code_digest FROM indexer.indexed_contracts WHERE ns = $1 ORDER BY role', [ns])).rows;
  assert.deepEqual(roles, [
    { role: 'mock_oracle', address: a20(0xc1), sb: '10', code_digest: h32(0xd3) },
    { role: 'pool_manager', address: a20(0xa1), sb: '10', code_digest: h32(0xd1) },
    { role: 'position_manager', address: a20(0xa2), sb: '10', code_digest: h32(0xd2) },
  ]);
  const cp = await readCheckpoint(w, ns);
  assert.deepEqual([cp.height, cp.hash, cp.revision, cp.status], [null, null, 0n, 'SYNCING']);
  const row = (await db.owner.query('SELECT status, manifest_digest FROM indexer.namespaces WHERE id = $1', [ns])).rows[0];
  assert.deepEqual(row, { status: 'active', manifest_digest: cfg.manifestDigest });
});

test('a different manifest for the same chain while one namespace is active is a ConfigError and writes nothing', async () => {
  const other = parseManifest(manifest({ deploymentBlockHash: h32(0x11) }), { expectedChainId: 31337 });
  await assert.rejects(openNamespace(w, other, digests), (e: unknown) => e instanceof ConfigError && e.code === 'namespace_conflict');
  assert.equal(Number(((await db.owner.query('SELECT count(*) AS n FROM indexer.namespaces')).rows[0] as { n: string }).n), 1);
  assert.equal(await count('pools', ns), 2);
});

test('a namespace that is not active is never silently reused: staging -> ConfigError; after retire_namespace a NEW namespace opens and the old one keeps its data', async () => {
  const other = parseManifest(manifest({ chainId: 31339 }), { expectedChainId: 31339 });
  const staged = Number(((await db.owner.query(
    "INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES ($1,$2,$3,$4,'staging') RETURNING id",
    [other.chainId, other.deploymentBlock.toString(), other.deploymentBlockHash, other.manifestDigest],
  )).rows[0] as { id: string }).id);
  await assert.rejects(openNamespace(w, other, digests), (e: unknown) => e instanceof ConfigError && e.code === 'namespace_not_active');
  await w.query('SELECT indexer.retire_namespace($1, $2)', [staged, 'operator']);
  const fresh = await openNamespace(w, other, digests);
  assert.notEqual(fresh, staged);
  assert.equal(await openNamespace(w, other, digests), fresh, 'a second open of the same live identity returns the same namespace');
  assert.equal((await db.owner.query('SELECT status FROM indexer.namespaces WHERE id = $1', [staged])).rows[0]?.['status'], 'retired');
});

test('stored configuration that differs from the manifest (same namespace, same pool id, other content) is ConfigError config_conflict and writes nothing new', async () => {
  const other = parseManifest(manifest({ chainId: 31338 }), { expectedChainId: 31338 });
  const nsId = Number(((await db.owner.query(
    "INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES ($1,$2,$3,$4,'active') RETURNING id",
    [other.chainId, other.deploymentBlock.toString(), other.deploymentBlockHash, other.manifestDigest],
  )).rows[0] as { id: string }).id);
  const p = other.pools[0] as (typeof other.pools)[number];
  await db.owner.query(
    'INSERT INTO indexer.pools (ns, pool_id, currency0, currency1, fee, tick_spacing, hooks, oracle, max_dev_bps, max_age_s, hooked) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [nsId, p.poolId, p.currency0, p.currency1, p.fee + 1, p.tickSpacing, p.hooks, p.oracle, p.maxDeviationBps, p.maxAgeSeconds, p.hooked],
  );
  await assert.rejects(openNamespace(w, other, digests), (e: unknown) => e instanceof ConfigError && e.code === 'config_conflict');
  assert.equal(await count('indexed_contracts', nsId), 0, 'contracts inserted before the conflict were rolled back');
  assert.equal(await count('sync_state', nsId), 0);
  assert.equal(await count('pools', nsId), 1);
});

test('advisory lock: one holder per chain; released when its connection ends', async () => {
  assert.equal(await tryLock(w, 31337), true);
  assert.equal(await tryLock(w2, 31337), false, 'second worker on the same chain is refused');
  assert.equal(await tryLock(w2, 1), true, 'another chain id is independent');
  await unlock(w2, 1);
  await unlock(w, 31337);
  assert.equal(await tryLock(w2, 31337), true, 'free after unlock');
  await unlock(w2, 31337);
  const w3 = await db.asRole('indexer_writer');
  assert.equal(await tryLock(w3, 77), true);
  assert.equal(await tryLock(w, 77), false);
  await w3.end();
  assert.equal(await tryLock(w, 77), true, 'a crashed worker (connection gone) releases its lock');
  await unlock(w, 77);
});

test('one batch = one transaction: blocks, raw_logs, facts, tx_meta and the checkpoint move together', async () => {
  await writeBatch(w, ns, batch(10, 12, null, [swap(11, 0), swap(12, 3)]));
  assert.deepEqual([await count('blocks', ns), await count('raw_logs', ns), await count('swaps', ns), await count('tx_meta', ns)], [3, 2, 2, 2]);
  const cp = await readCheckpoint(w, ns);
  assert.deepEqual([cp.height, cp.hash, cp.revision, cp.status], [12n, h32(12), 0n, 'SYNCING']);
  const s = (await db.owner.query('SELECT observed_head::text AS h, observed_head_hash AS hh, last_error_class AS e FROM indexer.sync_state WHERE ns = $1', [ns])).rows[0];
  assert.deepEqual(s, { h: '12', hh: h32(12), e: null });
});

test('a failure inside the batch rolls EVERYTHING back (checkpoint, blocks, logs, facts)', async () => {
  const before = await snapshot(ns);
  const bad = swap(14, 1);
  bad.fact['sqrt_price_x96'] = '-1'; // violates the u160 domain at the LAST insert of the transaction
  await assert.rejects(writeBatch(w, ns, batch(13, 14, h32(12), [swap(13, 0), bad])), (e: unknown) => (e as { code?: string }).code === '23514');
  assert.deepEqual(await snapshot(ns), before);
  assert.equal((await readCheckpoint(w, ns)).height, 12n);
});

test('a stale checkpoint view (CAS) is CasLost and rolls the batch back', async () => {
  const before = await snapshot(ns);
  await assert.rejects(writeBatch(w, ns, batch(13, 13, h32(0xbad), [swap(13, 0)])), CasLost);
  assert.deepEqual(await snapshot(ns), before);
  assert.equal((await readCheckpoint(w, ns)).hash, h32(12));
});

test('replaying a committed batch is a no-op with identical data', async () => {
  const before = await snapshot(ns);
  await writeBatch(w, ns, batch(10, 12, h32(12), [swap(11, 0), swap(12, 3)]));
  assert.deepEqual(await snapshot(ns), before);
  const cp = await readCheckpoint(w, ns);
  assert.deepEqual([cp.height, cp.hash, cp.revision], [12n, h32(12), 0n]);
});

test('same key with different content is StoreConflict (LQ001): nothing is overwritten and nothing else is written', async () => {
  const before = await snapshot(ns);
  await assert.rejects(writeBatch(w, ns, batch(12, 13, h32(12), [swap(12, 3, '-999'), swap(13, 0)])), StoreConflict);
  assert.deepEqual(await snapshot(ns), before, 'block 13 and its swap were rolled back with the conflicting one');
  const kept = (await db.owner.query("SELECT amount0::text AS a FROM indexer.swaps WHERE ns = $1 AND height = 12", [ns])).rows[0];
  assert.deepEqual(kept, { a: '-1000' });
});

test('knownTokenIds returns the tokenIds (salts) already stored in position_mirrors', async () => {
  const salt = `0x${(7n).toString(16).padStart(64, '0')}`;
  const mirror: Decoded = { ...swap(12, 9), table: 'position_mirrors', fact: { pool_id: h32(5), sender: a20(8), tick_lower: -60, tick_upper: 60, liquidity_delta: '5', salt } };
  mirror.log = { ...mirror.log, kind: 'modify_position' };
  await writeBatch(w, ns, batch(10, 12, h32(12), [mirror]));
  assert.deepEqual([...(await knownTokenIds(w, ns, [7n, 8n]))], [7n]);
  assert.deepEqual([...(await knownTokenIds(w, ns, []))], []);
});

test('setStatus records the status and error class without touching the checkpoint', async () => {
  await setStatus(w, ns, 'DEGRADED', 'rpc_unavailable', 99n);
  const s = (await db.owner.query('SELECT status, last_error_class AS e, observed_head::text AS h, indexed_height::text AS i FROM indexer.sync_state WHERE ns = $1', [ns])).rows[0];
  assert.deepEqual(s, { status: 'DEGRADED', e: 'rpc_unavailable', h: '99', i: '12' });
});
