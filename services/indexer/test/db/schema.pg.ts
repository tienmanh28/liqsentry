/** P6 G2: schema constraints, append-only facts, canonical VIEWs and checkpoint CAS on real PostgreSQL 17. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { createDb, sqlState, type TestDb } from '../helpers/db-fixture.ts';
import { a20, addBlock, addLog, addNamespace, addSwap, addSwapFact, h32 } from '../helpers/fixtures.ts';

let pg: PgServer;
let admin: Client;
let db: TestDb;
let ns: number;
before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p6-admin');
  db = await createDb(pg, admin);
  ns = await addNamespace(db.owner);
  await addBlock(db.owner, ns, { hash: 100, height: 10, parent: 99 });
});
after(async () => {
  await db?.drop().catch(() => undefined);
  await admin?.end().catch(() => undefined);
  pg?.stop();
});
const count = async (table: string, where = 'TRUE') =>
  Number((await db.owner.query<{ n: string }>(`SELECT count(*) AS n FROM indexer.${table} WHERE ${where}`)).rows[0]?.n);

test('duplicate key, same content: idempotent (no error, no second row) for block, log, fact and tx_meta', async () => {
  await addSwap(db.owner, ns, { block: 100, height: 10, logIndex: 1 });
  const again = await Promise.all([
    addBlock(db.owner, ns, { hash: 100, height: 10, parent: 99 }),
    addSwap(db.owner, ns, { block: 100, height: 10, logIndex: 1 }),
  ]).catch((e: unknown) => e);
  assert.ok(Array.isArray(again), `replay must not fail: ${String(again)}`);
  assert.equal(await count('blocks'), 1);
  assert.equal(await count('raw_logs', 'log_index = 1'), 1);
  assert.equal(await count('swaps', 'log_index = 1'), 1);
  const meta = 'INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr, to_addr) VALUES ($1,$2,$3,$4)';
  await db.owner.query(meta, [ns, h32(900), a20(1), a20(2)]);
  await db.owner.query(meta, [ns, h32(900), a20(1), a20(2)]);
  assert.equal(await count('tx_meta'), 1);
});

test('duplicate key, different content: rejected with LQ001, original row untouched, ON CONFLICT DO UPDATE cannot overwrite', async () => {
  await addSwap(db.owner, ns, { block: 100, height: 10, logIndex: 2, amount0: '-5' });
  assert.equal(await sqlState(addBlock(db.owner, ns, { hash: 100, height: 10, parent: 98 })), 'LQ001', 'block');
  assert.equal(await sqlState(addLog(db.owner, ns, { block: 100, height: 10, logIndex: 2, kind: 'swap', data: '0x01' })), 'LQ001', 'raw log');
  assert.equal(await sqlState(addSwapFact(db.owner, ns, { block: 100, height: 10, logIndex: 2, amount0: '-6' })), 'LQ001', 'fact');
  const meta = 'INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr, to_addr) VALUES ($1,$2,$3,$4)';
  assert.equal(await sqlState(db.owner.query(meta, [ns, h32(900), a20(9), a20(2)])), 'LQ001', 'tx_meta');
  const upsert = db.owner.query(
    "INSERT INTO indexer.swaps (ns, block_hash, log_index, height, tx_index, pool_id, sender, amount0, amount1, sqrt_price_x96, liquidity, tick, fee) VALUES ($1,$2,2,10,0,$3,$4,'-7','1','1','1',0,1) ON CONFLICT (ns, block_hash, log_index) DO UPDATE SET amount0 = EXCLUDED.amount0",
    [ns, h32(100), h32(5), a20(8)],
  );
  assert.equal(await sqlState(upsert), 'LQ001', 'ON CONFLICT DO UPDATE');
  const r = await db.owner.query<{ amount0: string }>('SELECT amount0::text FROM indexer.swaps WHERE log_index = 2');
  assert.equal(r.rows[0]?.amount0, '-5');
});

test('facts are append-only: UPDATE and DELETE are rejected (LQ002); a block only ever changes its canonical flag', async () => {
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.swaps SET fee = 1')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.swaps')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.raw_logs SET data = $1', ['0x00'])), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.raw_logs')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.tx_meta SET to_addr = NULL')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.blocks SET height = height + 1')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('DELETE FROM indexer.blocks')), 'LQ002');
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.blocks SET canonical = canonical')), null);
});

test('foreign keys tie every fact to its log, block, height, tx_index and event kind', async () => {
  await addBlock(db.owner, ns, { hash: 101, height: 11, parent: 100 });
  assert.equal(await sqlState(addSwapFact(db.owner, ns, { block: 101, height: 11, logIndex: 0 })), '23503', 'fact without raw log');
  assert.equal(await sqlState(addLog(db.owner, ns, { block: 101, height: 12, logIndex: 0, kind: 'swap' })), '23503', 'log height != block height');
  await addLog(db.owner, ns, { block: 101, height: 11, logIndex: 0, kind: 'donate' });
  assert.equal(await sqlState(addSwapFact(db.owner, ns, { block: 101, height: 11, logIndex: 0 })), '23503', 'swap fact on a donate log');
  await addLog(db.owner, ns, { block: 101, height: 11, logIndex: 1, kind: 'swap', txIndex: 3 });
  assert.equal(await sqlState(addSwapFact(db.owner, ns, { block: 101, height: 11, logIndex: 1, txIndex: 4 })), '23503', 'tx_index copy differs');
});

const META = 'INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr) VALUES ($1, $2, $3)';
const NS_INS = 'INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES ($1,1,$2,$2,$3)';
const BAD_INPUT = (n: number): Array<[string, string, unknown[]]> => [
  ['uppercase address', META, [n, h32(1), `0x${'AB'.repeat(20)}`]],
  ['address without 0x', META, [n, h32(1), 'ab'.repeat(20)]],
  ['short address', META, [n, h32(1), '0x1234']],
  ['non-hex address', META, [n, h32(1), `0x${'g'.repeat(40)}`]],
  ['uppercase hash', META, [n, `0x${'AB'.repeat(32)}`, a20(1)]],
  ['hash of 63 digits', META, [n, `0x${'a'.repeat(63)}`, a20(1)]],
  ['negative block height', 'INSERT INTO indexer.blocks (ns, hash, height, parent_hash, block_time) VALUES ($1,$2,-1,$2,1)', [n, h32(1)]],
  ['namespace status', NS_INS, [1, h32(1), 'weird']],
  ['namespace chain id 0', NS_INS, [0, h32(1), 'active']],
  ['sync status', "INSERT INTO indexer.sync_state (ns, status) VALUES ($1, 'READY')", [n]],
];

test('CHECK / domain constraints reject malformed input (23514)', async () => {
  for (const [label, sql, params] of BAD_INPUT(ns)) assert.equal(await sqlState(db.owner.query(sql, params)), '23514', label);
});

test('raw log shape: 1..4 lowercase 32-byte topics, even-length hex data, known kind, non-negative indexes', async () => {
  const ins = (topics: unknown, data: string, kind = 'swap', logIndex = 50, txIndex = 0) =>
    db.owner.query(
      'INSERT INTO indexer.raw_logs (ns, block_hash, log_index, height, tx_hash, tx_index, emitter, topics, data, decoded_kind) VALUES ($1,$2,$3,10,$4,$5,$6,$7,$8,$9)',
      [ns, h32(100), logIndex, h32(1), txIndex, a20(7), topics, data, kind],
    );
  assert.equal(await sqlState(ins([], '0x')), '23514', 'no topics');
  assert.equal(await sqlState(ins([h32(1), h32(2), h32(3), h32(4), h32(5)], '0x')), '23514', 'five topics');
  assert.equal(await sqlState(ins(['0x12'], '0x')), '23514', 'short topic');
  assert.equal(await sqlState(ins(['0x' + 'AB'.repeat(32)], '0x')), '23514', 'uppercase topic');
  assert.equal(await sqlState(ins([h32(1)], '0xabc')), '23514', 'odd-length data');
  assert.equal(await sqlState(ins([h32(1)], '0xZZ')), '23514', 'non-hex data');
  assert.equal(await sqlState(ins([h32(1)], '0x', 'burn')), '23514', 'unknown kind');
  assert.equal(await sqlState(ins([h32(1)], '0x', 'swap', -1)), '23514', 'negative log index');
  assert.equal(await sqlState(ins([h32(1), h32(2)], '0xabcd', 'swap', 51)), null, 'valid log is accepted');
});

test('chain values: int24 tick, uint24 fee and 256-bit bounds are enforced', async () => {
  const swap = (logIndex: number, tick: number, fee: number) =>
    db.owner.query(
      'INSERT INTO indexer.swaps (ns, block_hash, log_index, height, tx_index, pool_id, sender, amount0, amount1, sqrt_price_x96, liquidity, tick, fee) SELECT ns, block_hash, log_index, height, tx_index, $2, $3, 1, 1, 1, 1, $4, $5 FROM indexer.raw_logs WHERE log_index = $1',
      [logIndex, h32(5), a20(8), tick, fee],
    );
  await addLog(db.owner, ns, { block: 100, height: 10, logIndex: 60, kind: 'swap' });
  await addLog(db.owner, ns, { block: 100, height: 10, logIndex: 61, kind: 'swap' });
  await addLog(db.owner, ns, { block: 100, height: 10, logIndex: 62, kind: 'swap' });
  assert.equal(await sqlState(swap(60, 8388608, 1)), '23514', 'tick > int24 max');
  assert.equal(await sqlState(swap(61, 0, 16777216)), '23514', 'fee > uint24 max');
  assert.equal(await sqlState(swap(62, -8388608, 16777215)), null, 'int24 min / uint24 max accepted');
});

const U256 = (1n << 256n) - 1n;
const I256_MAX = (1n << 255n) - 1n;
const I256_MIN = -(1n << 255n);

test('NUMERIC(78,0) keeps -2^255, 2^255-1 and 2^256-1 exactly and rejects values one step outside', async () => {
  await addBlock(db.owner, ns, { hash: 102, height: 12, parent: 101 });
  let i = 0;
  const liq = async (delta: bigint) => {
    i += 1;
    await addLog(db.owner, ns, { block: 102, height: 12, logIndex: i, kind: 'modify_liquidity' });
    return db.owner.query(
      'INSERT INTO indexer.liquidity_changes (ns, block_hash, log_index, height, tx_index, pool_id, sender, tick_lower, tick_upper, liquidity_delta, salt) VALUES ($1,$2,$3,12,0,$4,$5,-60,60,$6,$7)',
      [ns, h32(102), i, h32(5), a20(8), delta.toString(), h32(1)],
    );
  };
  const don = async (amount: bigint) => {
    i += 1;
    await addLog(db.owner, ns, { block: 102, height: 12, logIndex: i, kind: 'donate' });
    return db.owner.query(
      'INSERT INTO indexer.donations (ns, block_hash, log_index, height, tx_index, pool_id, sender, amount0, amount1) VALUES ($1,$2,$3,12,0,$4,$5,$6,0)',
      [ns, h32(102), i, h32(5), a20(8), amount.toString()],
    );
  };
  assert.equal(await sqlState(liq(I256_MIN)), null);
  assert.equal(await sqlState(liq(I256_MAX)), null);
  assert.equal(await sqlState(don(U256)), null);
  assert.equal(await sqlState(liq(I256_MAX + 1n)), '23514', '+2^255 is not an int256');
  assert.equal(await sqlState(liq(I256_MIN - 1n)), '23514', '-2^255-1 is not an int256');
  assert.equal(await sqlState(don(U256 + 1n)), '23514', '2^256 is not a uint256');
  assert.equal(await sqlState(don(-1n)), '23514', 'negative uint256');
  const back = await db.owner.query<{ d: string }>('SELECT liquidity_delta::text AS d FROM indexer.liquidity_changes ORDER BY liquidity_delta');
  assert.deepEqual(back.rows.map((r) => BigInt(r.d)), [I256_MIN, I256_MAX]);
  const don0 = await db.owner.query<{ a: string }>('SELECT amount0::text AS a FROM indexer.donations WHERE amount0 > 0');
  assert.equal(BigInt(don0.rows[0]?.a ?? '0'), U256);
  const raw = await db.owner.query<{ p: string }>('SELECT (2::numeric ^ 255)::numeric(78,0)::text AS p');
  assert.equal(BigInt(raw.rows[0]?.p ?? '0'), 1n << 255n, 'the column type itself holds +2^255');
});

test('views return canonical blocks only: an orphan at the same height is invisible until it becomes canonical', async () => {
  await addBlock(db.owner, ns, { hash: 200, height: 20, parent: 100, canonical: true });
  await addBlock(db.owner, ns, { hash: 201, height: 20, parent: 100, canonical: false });
  await addSwap(db.owner, ns, { block: 200, height: 20, logIndex: 0, tx: 7001, amount0: '-1' });
  await addSwap(db.owner, ns, { block: 201, height: 20, logIndex: 0, tx: 7002, amount0: '-2' });
  await db.owner.query('INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr) VALUES ($1,$2,$3), ($1,$4,$3)', [ns, h32(7001), a20(1), h32(7002)]);
  const read = async () => ({
    swaps: (await db.owner.query<{ a: string }>('SELECT amount0::text AS a FROM indexer.v_swaps WHERE height = 20')).rows.map((r) => r.a),
    logs: (await db.owner.query<{ h: string }>('SELECT block_hash AS h FROM indexer.v_logs WHERE height = 20')).rows.map((r) => r.h),
    blocks: (await db.owner.query<{ h: string }>('SELECT hash AS h FROM indexer.v_blocks WHERE height = 20')).rows.map((r) => r.h),
    meta: (await db.owner.query<{ t: string }>('SELECT tx_hash AS t FROM indexer.v_tx_meta WHERE tx_hash IN ($1,$2)', [h32(7001), h32(7002)])).rows.map((r) => r.t),
  });
  assert.deepEqual(await read(), { swaps: ['-1'], logs: [h32(200)], blocks: [h32(200)], meta: [h32(7001)] });
  assert.equal(await sqlState(db.owner.query('UPDATE indexer.blocks SET canonical = TRUE WHERE hash = $1', [h32(201)])), '23505', 'two canonical blocks at one height');
  await db.owner.query('UPDATE indexer.blocks SET canonical = FALSE WHERE hash = $1', [h32(200)]);
  await db.owner.query('UPDATE indexer.blocks SET canonical = TRUE WHERE hash = $1', [h32(201)]);
  assert.deepEqual(await read(), { swaps: ['-2'], logs: [h32(201)], blocks: [h32(201)], meta: [h32(7002)] });
  assert.equal(await count('swaps', 'height = 20'), 2, 'the orphan rows are kept as evidence');
});

test('checkpoint CAS: advances only when the expected hash and revision match', async () => {
  const w = await db.asRole('indexer_writer');
  await w.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns]);
  const cas = async (c: Client, expectHash: string | null, expectRev: number, height: number, hash: string, rev: number) =>
    (await c.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1,$2,$3,$4,$5,$6) AS ok', [ns, expectHash, expectRev, height, hash, rev])).rows[0]?.ok;
  const state = async () => (await db.owner.query<{ h: string | null; r: string }>('SELECT indexed_hash AS h, dataset_revision::text AS r FROM indexer.sync_state WHERE ns = $1', [ns])).rows[0];
  assert.deepEqual(await state(), { h: null, r: '0' });
  assert.equal(await cas(w, h32(100), 0, 10, h32(100), 0), false, 'expected hash is not the current (null) one');
  assert.equal(await cas(w, null, 0, 10, h32(100), 0), true);
  assert.deepEqual(await state(), { h: h32(100), r: '0' });
  assert.equal(await cas(w, null, 0, 11, h32(101), 0), false, 'stale writer: expects the old null checkpoint');
  assert.equal(await cas(w, h32(100), 5, 11, h32(101), 5), false, 'wrong revision');
  assert.deepEqual(await state(), { h: h32(100), r: '0' }, 'refused CAS changed nothing');
  assert.equal(await sqlState(cas(w, h32(100), 0, 11, h32(101), 2)), '23514', 'revision may only stay or grow by one');
  assert.equal(await cas(w, h32(100), 0, 10, h32(100), 1), true, 'reorg bumps the revision');
  assert.deepEqual(await state(), { h: h32(100), r: '1' });
  assert.equal(await sqlState(cas(w, h32(100), 1, 99, h32(9999), 1)), '23503', 'checkpoint must point at a stored block of that height');
});

test('two writers racing on the same expected checkpoint: exactly one wins', async () => {
  // an ACTIVE namespace (cas_checkpoint refuses staging/retired since 0013, LQ006); one active per chain, so another chain id
  const ns2 = Number((await db.owner.query<{ id: string }>(
    "INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES (31338, 1, $1, $2, 'active') RETURNING id",
    [h32(11), h32(0x5eed)],
  )).rows[0]?.id);
  await addBlock(db.owner, ns2, { hash: 300, height: 30, parent: 1 });
  await addBlock(db.owner, ns2, { hash: 301, height: 31, parent: 300 });
  await db.owner.query('INSERT INTO indexer.sync_state (ns) VALUES ($1)', [ns2]);
  const a = await db.asRole('indexer_writer');
  const b = await db.asRole('indexer_writer');
  const go = (c: Client, hash: number, height: number) =>
    c.query<{ ok: boolean }>('SELECT indexer.cas_checkpoint($1,NULL,0,$2,$3,0) AS ok', [ns2, height, h32(hash)]).then((r) => r.rows[0]?.ok);
  const results = await Promise.all([go(a, 300, 30), go(b, 301, 31)]);
  assert.deepEqual([...results].sort(), [false, true]);
});
