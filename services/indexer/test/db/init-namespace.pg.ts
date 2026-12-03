/**
 * P7-5 G1: `initNamespace` (the first step of a hosted start and the Owner's check before it) against real PostgreSQL with a scripted
 * node: it creates the live namespace once, a second run changes nothing, and it REFUSES (never retires, never writes) when another
 * deployment is live, when the start block hash is wrong, when the chain lock is held, or when the role cannot write.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { ConfigError, parseManifest } from '../../src/ingest/config.ts';
import { InitError, initNamespace } from '../../src/ingest/init.ts';
import { RpcClient } from '../../src/ingest/rpc.ts';
import { tryLock, unlock } from '../../src/ingest/store.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { byMethod, startFakeRpc, type FakeRpc } from '../helpers/fake-rpc.ts';
import { a20, h32 } from '../helpers/fixtures.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { cfg, manifest } from '../helpers/synthetic.ts';

let pg: PgServer, admin: Client, db: TestDb, w: Client, node: FakeRpc;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p75-admin');
  db = await createDb(pg, admin);
  w = await db.asRole('indexer_writer');
  node = await startFakeRpc([byMethod({
    eth_chainId: '0x7a69', eth_blockNumber: '0x40', eth_getBlockByNumber: { hash: h32(0x10), number: '0xa' }, eth_getCode: '0x600160005260206000f3',
  })]);
});
after(async () => {
  await w?.end().catch(() => undefined);
  await node?.close();
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

const rpc = () => new RpcClient({ url: node.url, retries: 0, rateLimitRetries: 0 });
const count = async (table: string): Promise<number> => Number(((await db.owner.query(`SELECT count(*)::text AS n FROM ${table}`)).rows[0] as { n: string }).n);
const state = async () => ({ namespaces: await count('indexer.namespaces'), blocks: await count('indexer.blocks'), logs: await count('indexer.raw_logs'), swaps: await count('indexer.swaps'), active: (await db.owner.query("SELECT id::int AS id FROM indexer.namespaces WHERE status = 'active' ORDER BY id")).rows.map((r) => (r as { id: number }).id) });

test('first run creates the live namespace without reading a block; the second run finds it and changes nothing', async () => {
  const before = await state();
  assert.equal(before.namespaces, 0);
  const first = await initNamespace(w, rpc(), cfg);
  assert.equal(first.created, true);
  assert.equal(first.indexedHeight, null, 'nothing is indexed by an init');
  assert.equal(first.head, 0x40n);
  const afterFirst = await state();
  assert.deepEqual({ ...afterFirst, active: afterFirst.active.length }, { namespaces: 1, blocks: 0, logs: 0, swaps: 0, active: 1 });
  const second = await initNamespace(w, rpc(), cfg);
  assert.equal(second.created, false);
  assert.equal(second.ns, first.ns);
  assert.equal(second.status, first.status);
  assert.deepEqual(await state(), afterFirst, 'a repeated init writes nothing');
  assert.ok(!node.bodies().some((b) => b.method === 'eth_getLogs'), 'it never reads logs');
});

test('another deployment on the same chain: refused with namespace_conflict, and the live namespace is untouched (no automatic retire)', async () => {
  const other = parseManifest(manifest({ pools: [{ name: 'B', tokenA: a20(4), tokenB: a20(3), fee: 500, tickSpacing: 10 }] }), { expectedChainId: 31337 });
  assert.notEqual(other.manifestDigest, cfg.manifestDigest);
  const before = await state();
  await assert.rejects(initNamespace(w, rpc(), other), (e: Error) => e instanceof ConfigError && e.code === 'namespace_conflict');
  assert.deepEqual(await state(), before);
  assert.equal((await initNamespace(w, rpc(), cfg)).created, false, 'the original deployment still works');
});

test('a wrong start block hash is refused before the database is touched (deployment_hash_mismatch)', async () => {
  const wrong = parseManifest(manifest({ deploymentBlockHash: h32(0x99) }), { expectedChainId: 31337 });
  const before = await state();
  await assert.rejects(initNamespace(w, rpc(), wrong), (e: Error) => e instanceof ConfigError && e.code === 'deployment_hash_mismatch');
  assert.deepEqual(await state(), before);
});

test('a node on another chain is refused (chain_id_mismatch)', async () => {
  const sepolia = await startFakeRpc([byMethod({ eth_chainId: '0xaa36a7' })]);
  try {
    await assert.rejects(initNamespace(w, new RpcClient({ url: sepolia.url, retries: 0 }), cfg), (e: Error) => e instanceof ConfigError && e.code === 'chain_id_mismatch');
  } finally {
    await sepolia.close();
  }
});

test('a contract without code is refused (no_code)', async () => {
  const empty = await startFakeRpc([byMethod({ eth_chainId: '0x7a69', eth_blockNumber: '0x40', eth_getBlockByNumber: { hash: h32(0x10) }, eth_getCode: '0x' })]);
  try {
    await assert.rejects(initNamespace(w, new RpcClient({ url: empty.url, retries: 0 }), cfg), (e: Error) => e instanceof ConfigError && e.code === 'no_code');
  } finally {
    await empty.close();
  }
});

test('while a worker pass holds the chain lock: InitError lock_held and nothing is written; afterwards it works', async () => {
  const fresh = await createDb(pg, admin);
  const holder = await fresh.asRole('indexer_writer');
  const writer = await fresh.asRole('indexer_writer');
  try {
    assert.equal(await tryLock(holder, cfg.chainId), true);
    await assert.rejects(initNamespace(writer, rpc(), cfg), (e: Error) => e instanceof InitError && e.code === 'lock_held');
    assert.equal(Number(((await fresh.owner.query('SELECT count(*)::text AS n FROM indexer.namespaces')).rows[0] as { n: string }).n), 0);
    await unlock(holder, cfg.chainId);
    assert.equal((await initNamespace(writer, rpc(), cfg)).created, true);
    assert.equal(await tryLock(holder, cfg.chainId), true, 'init released the lock it took');
    await unlock(holder, cfg.chainId);
  } finally {
    await holder.end().catch(() => undefined);
    await writer.end().catch(() => undefined);
    await fresh.drop().catch(() => undefined);
  }
});

test('the read-only API role cannot initialise: permission denied (42501) and nothing created', async () => {
  const fresh = await createDb(pg, admin);
  const reader = await fresh.asRole('api_reader');
  try {
    assert.equal(await sqlState(initNamespace(reader, rpc(), cfg)), '42501');
    assert.equal(Number(((await fresh.owner.query('SELECT count(*)::text AS n FROM indexer.namespaces')).rows[0] as { n: string }).n), 0);
  } finally {
    await reader.end().catch(() => undefined);
    await fresh.drop().catch(() => undefined);
  }
});
