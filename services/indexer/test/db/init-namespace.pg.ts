/**
 * P7-5 G1: `initNamespace` (the first step of a hosted start and the Owner's check before it) against real PostgreSQL with a scripted
 * node: it creates the live namespace once, a second run changes nothing, and it REFUSES (never retires, never writes) when another
 * deployment is live, when the start block hash is wrong, when the chain lock is held, or when the role cannot write.
 *
 * P7-6a A5: the lock-free fast path (namespace of exactly this deployment already there, active, stored config equal to the manifest):
 * ready while another session holds the chain lock, read-only, same answer as the locked path; every other case takes the locked path
 * unchanged (proved by "lock held -> lock_held" next to "lock free -> the old answer").
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { ConfigError, parseManifest, verifyChain, type IndexerConfig } from '../../src/ingest/config.ts';
import { FAST_PATH_BEGIN, InitError, initNamespace, type InitResult } from '../../src/ingest/init.ts';
import { retireAndReopen } from '../../src/ingest/retire.ts';
import { RpcClient } from '../../src/ingest/rpc.ts';
import { openNamespace, readCheckpoint, tryLock, unlock, writeBatch } from '../../src/ingest/store.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { byMethod, startFakeRpc, type FakeRpc } from '../helpers/fake-rpc.ts';
import { a20, h32 } from '../helpers/fixtures.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { batchOf, cfg, manifest } from '../helpers/synthetic.ts';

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

// ---------------------------------------------------------------------------------------------------------------------------------
// P7-6a A5: lock-free fast path
// ---------------------------------------------------------------------------------------------------------------------------------

type Env = { fresh: TestDb; holder: Client; writer: Client };
async function withFresh(fn: (e: Env) => Promise<void>): Promise<void> {
  const fresh = await createDb(pg, admin);
  const holder = await fresh.asRole('indexer_writer');
  const writer = await fresh.asRole('indexer_writer');
  try {
    await fn({ fresh, holder, writer });
  } finally {
    await holder.end().catch(() => undefined);
    await writer.end().catch(() => undefined);
    await fresh.drop().catch(() => undefined);
  }
}
/** Every row of the tables an init could touch, as one comparable value. */
const dump = async (d: TestDb): Promise<string> => JSON.stringify(await Promise.all(
  ['namespaces', 'indexed_contracts', 'pools', 'sync_state', 'blocks', 'raw_logs'].map(async (t) => (await d.owner.query(`SELECT * FROM indexer.${t} ORDER BY 1, 2`)).rows),
));
/** init with the lock held by `holder`: the answer, or the error's code. */
const held = async (e: Env, c: IndexerConfig, node2?: FakeRpc): Promise<InitResult | string> => {
  assert.equal(await tryLock(e.holder, cfg.chainId), true);
  try {
    return await initNamespace(e.writer, node2 === undefined ? rpc() : new RpcClient({ url: node2.url, retries: 0 }), c);
  } catch (err) {
    return err instanceof InitError || err instanceof ConfigError ? err.code : `other:${(err as Error).name}`;
  } finally {
    await unlock(e.holder, cfg.chainId);
  }
};
const free = async (e: Env, c: IndexerConfig, node2?: FakeRpc): Promise<InitResult | string> => {
  try {
    return await initNamespace(e.writer, node2 === undefined ? rpc() : new RpcClient({ url: node2.url, retries: 0 }), c);
  } catch (err) {
    return err instanceof InitError || err instanceof ConfigError ? err.code : `other:${(err as Error).name}`;
  }
};
const nodeWith = (over: Record<string, unknown>) => startFakeRpc([byMethod({
  eth_chainId: '0x7a69', eth_blockNumber: '0x40', eth_getBlockByNumber: { hash: h32(0x10), number: '0xa' }, eth_getCode: '0x600160005260206000f3', ...over,
})]);
/** The sequence of 788a9d5 (always lock, always openNamespace), kept here as the reference the fast path must answer like. */
async function legacyInit(db: Client, c: IndexerConfig): Promise<InitResult> {
  const { head, codeDigests } = await verifyChain(rpc(), c);
  if (!(await tryLock(db, c.chainId))) throw new InitError('lock_held', 'held');
  try {
    const ns = await openNamespace(db, c, codeDigests);
    const cp = await readCheckpoint(db, ns);
    return { ns, created: false, status: cp.status, indexedHeight: cp.height, head };
  } finally {
    await unlock(db, c.chainId).catch(() => undefined);
  }
}
const seeded = async (e: Env, c: IndexerConfig = cfg): Promise<InitResult> => {
  const r = await initNamespace(e.writer, rpc(), c);
  assert.equal(r.created, true);
  return r;
};

test('A5-1 namespace of this deployment exists and the chain lock is held by another session: ready at once, created=false, no lock asked, no row changes', async () => {
  await withFresh(async (e) => {
    const first = await seeded(e);
    const before = await dump(e.fresh);
    const sql: string[] = [];
    const orig = e.writer.query.bind(e.writer) as (...a: unknown[]) => Promise<unknown>;
    (e.writer as unknown as { query: unknown }).query = (...a: unknown[]) => { sql.push(typeof a[0] === 'string' ? a[0] : String((a[0] as { text: string }).text)); return orig(...a); };
    assert.equal(await tryLock(e.holder, cfg.chainId), true);
    try {
      const r = await initNamespace(e.writer, rpc(), cfg) as InitResult;
      assert.deepEqual(r, { ns: first.ns, created: false, status: 'SYNCING', indexedHeight: null, head: 0x40n });
    } finally {
      await unlock(e.holder, cfg.chainId);
    }
    assert.equal(sql[0], FAST_PATH_BEGIN);
    assert.equal(sql[sql.length - 1], 'ROLLBACK');
    assert.ok(!sql.some((q) => /advisory|INSERT|UPDATE|DELETE|COMMIT/i.test(q)), `the fast path asks no lock and writes nothing: ${sql.join(' | ')}`);
    assert.equal(await dump(e.fresh), before, 'no row of any table changed');
    // the connection is usable and not left inside a transaction
    assert.equal((await e.writer.query('SELECT 1 AS one')).rows.length, 1);
    assert.equal(((await e.writer.query("SELECT current_setting('transaction_read_only') AS ro")).rows[0] as { ro: string }).ro, 'off');
  });
});

test('A5-1 the fast path answers exactly like the locked path (SYNCING and indexed, DEGRADED), and does not wait for the lock', async () => {
  await withFresh(async (e) => {
    const first = await seeded(e);
    for (const step of ['empty', 'indexed', 'degraded']) {
      if (step === 'indexed') await writeBatch(e.writer, first.ns, batchOf(11, 13, 0, null, 0n));
      if (step === 'degraded') await e.writer.query("UPDATE indexer.sync_state SET status = 'DEGRADED' WHERE ns = $1", [first.ns]);
      const reference = await legacyInit(e.writer, cfg);
      const t0 = Date.now();
      const fast = await held(e, cfg);
      assert.ok(Date.now() - t0 < 3000, 'no waiting');
      assert.deepEqual(fast, reference, step);
      assert.equal((fast as InitResult).indexedHeight, step === 'empty' ? null : 13n);
      assert.equal((fast as InitResult).status, step === 'degraded' ? 'DEGRADED' : 'SYNCING');
    }
  });
});

test('A5-1 READ ONLY: a write attempted inside the fast path transaction is refused by Postgres (25006)', async () => {
  await withFresh(async (e) => {
    const first = await seeded(e);
    const orig = e.writer.query.bind(e.writer) as (...a: unknown[]) => Promise<unknown>;
    let probe: Promise<unknown> | null = null;
    (e.writer as unknown as { query: unknown }).query = (...a: unknown[]) => {
      const out = orig(...a);
      // queued right behind the last read of the fast path, i.e. inside its transaction, before its ROLLBACK
      if (typeof a[0] === 'string' && /FROM indexer\.sync_state/.test(a[0])) probe = sqlState(orig('INSERT INTO indexer.sync_state (ns) VALUES (-1)'));
      return out;
    };
    assert.equal(await tryLock(e.holder, cfg.chainId), true);
    let r: InitResult;
    try {
      r = await initNamespace(e.writer, rpc(), cfg);
    } finally {
      await unlock(e.holder, cfg.chainId);
    }
    assert.equal(r.created, false);
    assert.equal(r.ns, first.ns);
    assert.ok(probe !== null, 'the probe ran inside the fast path');
    assert.equal(await probe, '25006');
    assert.equal(Number(((await e.fresh.owner.query('SELECT count(*)::text AS n FROM indexer.sync_state')).rows[0] as { n: string }).n), 1);
  });
});

test('A5-1 no namespace yet and the lock is held: still lock_held (the locked path), nothing written; free: creates', async () => {
  await withFresh(async (e) => {
    assert.equal(await held(e, cfg), 'lock_held');
    assert.equal(Number(((await e.fresh.owner.query('SELECT count(*)::text AS n FROM indexer.namespaces')).rows[0] as { n: string }).n), 0);
    assert.equal(((await free(e, cfg)) as InitResult).created, true);
  });
});

test('A5-1 another deployment (other start block hash, or other digest with everything stored equal) is refused as before, also while the lock is free', async () => {
  await withFresh(async (e) => {
    await seeded(e);
    const before = await dump(e.fresh);
    // other start block hash (the node agrees with it, so verifyChain passes and the database decides)
    const hashed = parseManifest(manifest({ deploymentBlockHash: h32(0x99) }), { expectedChainId: 31337 });
    const nodeB = await nodeWith({ eth_getBlockByNumber: { hash: h32(0x99), number: '0xa' } });
    try {
      assert.equal(await held(e, hashed, nodeB), 'lock_held');
      assert.equal(await free(e, hashed, nodeB), 'namespace_conflict');
    } finally {
      await nodeB.close();
    }
    assert.equal(await dump(e.fresh), before);
  });
  await withFresh(async (e) => {
    // stored: pools A + B; asked: pool A only. The digest differs although every stored contract and the asked pools are present and equal.
    const wide = parseManifest(manifest({ pools: [{ name: 'A', tokenA: a20(2), tokenB: a20(1), fee: 3000, tickSpacing: 60 }, { name: 'B', tokenA: a20(4), tokenB: a20(3), fee: 500, tickSpacing: 10 }] }), { expectedChainId: 31337 });
    assert.notEqual(wide.manifestDigest, cfg.manifestDigest);
    await seeded(e, wide);
    const before = await dump(e.fresh);
    assert.equal(await held(e, cfg), 'lock_held');
    assert.equal(await free(e, cfg), 'namespace_conflict');
    assert.equal(await dump(e.fresh), before);
  });
});

test('A5-1 only a retired namespace of this identity: the locked path (lock held -> lock_held; free -> opens a new one)', async () => {
  await withFresh(async (e) => {
    const first = await seeded(e);
    await e.writer.query('SELECT indexer.retire_namespace($1, $2)', [first.ns, 'test']);
    const before = await dump(e.fresh);
    assert.equal(await held(e, cfg), 'lock_held');
    assert.equal(await dump(e.fresh), before);
    const r = await free(e, cfg) as InitResult;
    assert.equal(r.created, true);
    assert.notEqual(r.ns, first.ns);
  });
});

test('A5-1 a retired namespace with the same identity next to the live one does not hide it: fast path answers with the live one', async () => {
  await withFresh(async (e) => {
    const first = await seeded(e);
    const { codeDigests } = await verifyChain(rpc(), cfg);
    const re = await retireAndReopen(e.writer, cfg, codeDigests, 'test', { evenIfHealthy: true });
    assert.deepEqual(re.retired, [first.ns]);
    const before = await dump(e.fresh);
    const r = await held(e, cfg) as InitResult;
    assert.deepEqual(r, { ns: re.opened, created: false, status: 'SYNCING', indexedHeight: null, head: 0x40n });
    assert.equal(await dump(e.fresh), before);
  });
});

test('A5-1 a namespace that is not active (staging) goes the locked path: refused namespace_not_active, lock held -> lock_held', async () => {
  await withFresh(async (e) => {
    // a complete namespace (contracts, pools, sync row all equal to the manifest) whose only difference is the status
    const first = await seeded(e);
    await e.fresh.owner.query('ALTER TABLE indexer.namespaces DISABLE TRIGGER namespaces_update');
    await e.fresh.owner.query("UPDATE indexer.namespaces SET status = 'staging' WHERE id = $1", [first.ns]);
    assert.equal(((await e.fresh.owner.query('SELECT status FROM indexer.namespaces')).rows[0] as { status: string }).status, 'staging');
    const before = await dump(e.fresh);
    assert.equal(await held(e, cfg), 'lock_held');
    assert.equal(await free(e, cfg), 'namespace_not_active');
    assert.equal(await dump(e.fresh), before);
  });
});

test('A5-1 stored contracts differ from the node (code digest): locked path, config_conflict as before; lock held -> lock_held', async () => {
  await withFresh(async (e) => {
    await seeded(e);
    const other = await nodeWith({ eth_getCode: '0x6002600055' });
    try {
      const before = await dump(e.fresh);
      assert.equal(await held(e, cfg, other), 'lock_held');
      assert.equal(await free(e, cfg, other), 'config_conflict');
      assert.equal(await dump(e.fresh), before);
    } finally {
      await other.close();
    }
    assert.equal(((await free(e, cfg)) as InitResult).created, false, 'the same node still works');
  });
});

test('A5-1 a stored pool differs from the manifest: locked path, config_conflict; a stored pool or contract missing: locked path repairs it', async () => {
  await withFresh(async (e) => {
    const first = await seeded(e);
    const pools = Number(((await e.fresh.owner.query('SELECT count(*)::text AS n FROM indexer.pools')).rows[0] as { n: string }).n);
    assert.ok(pools >= 2);
    await e.fresh.owner.query('ALTER TABLE indexer.pools DISABLE TRIGGER pools_append_only');
    await e.fresh.owner.query('ALTER TABLE indexer.indexed_contracts DISABLE TRIGGER indexed_contracts_append_only');
    // differing: fee of the first pool changed in storage
    const pid = ((await e.fresh.owner.query('SELECT pool_id FROM indexer.pools WHERE ns = $1 ORDER BY pool_id LIMIT 1', [first.ns])).rows[0] as { pool_id: string }).pool_id;
    await e.fresh.owner.query('UPDATE indexer.pools SET fee = fee + 1 WHERE pool_id = $1', [pid]);
    const before = await dump(e.fresh);
    assert.equal(await held(e, cfg), 'lock_held');
    assert.equal(await free(e, cfg), 'config_conflict');
    assert.equal(await dump(e.fresh), before);
    await e.fresh.owner.query('UPDATE indexer.pools SET fee = fee - 1 WHERE pool_id = $1', [pid]);
    // missing pool: the fast path must not answer (it cannot repair); the locked path inserts it
    await e.fresh.owner.query('DELETE FROM indexer.pools WHERE pool_id = $1', [pid]);
    assert.equal(await held(e, cfg), 'lock_held');
    const repaired = await free(e, cfg) as InitResult;
    assert.equal(repaired.created, false);
    assert.equal(Number(((await e.fresh.owner.query('SELECT count(*)::text AS n FROM indexer.pools')).rows[0] as { n: string }).n), pools);
    // missing contract
    await e.fresh.owner.query("DELETE FROM indexer.indexed_contracts WHERE role = 'position_manager'");
    assert.equal(await held(e, cfg), 'lock_held');
    assert.equal(((await free(e, cfg)) as InitResult).created, false);
    assert.equal(Number(((await e.fresh.owner.query("SELECT count(*)::text AS n FROM indexer.indexed_contracts WHERE role = 'position_manager'")).rows[0] as { n: string }).n), 1);
    // and now everything is equal again: fast path while the lock is held
    assert.equal(((await held(e, cfg)) as InitResult).created, false);
  });
});

test('A5-1 a namespace without a sync row (cannot be answered read-only): locked path creates the row', async () => {
  await withFresh(async (e) => {
    await seeded(e);
    await e.fresh.owner.query('ALTER TABLE indexer.sync_state DISABLE TRIGGER USER');
    await e.fresh.owner.query('DELETE FROM indexer.sync_state');
    assert.equal(await held(e, cfg), 'lock_held');
    const r = await free(e, cfg) as InitResult;
    assert.equal(r.created, false);
    assert.equal(r.status, 'SYNCING');
  });
});
