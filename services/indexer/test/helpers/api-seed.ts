/**
 * A small deterministic world for the API tests, written through the OWNER connection straight into the tables
 * (raw log + fact, the pair the ingest always writes). Hashes/addresses come from small integers.
 *
 *  blocks 1..6 canonical (1-3 on day D0, 4-6 on day D1), plus an ORPHAN block at height 4 holding a swap.
 *  pool P1 (plain) and P2 (TradeGuard, oracle + limits). PositionManager = PM, router = ROUTER, locker = LOCKER.
 *  token 7: minted to U1 (h2, +1000), transferred to U2 (h4), -400 (h5), and a NON-PM +999 at h6 that must not count.
 *  token 8: transfers only (no liquidity events): minted to U1 and moved to U2 in the same block. token 9: +5, -5, then burned (transfer to the zero address).
 */
import type { Client } from 'pg';
import { a20, addBlock, addNamespace, h32 } from './fixtures.ts';

export const PM = a20(0xa2);
export const POOL_MANAGER = a20(0xa1);
export const ORACLE = a20(0xa3);
export const ROUTER = a20(0xd1);
export const LOCKER = a20(0xc1);
export const U1 = a20(0xb1);
export const U2 = a20(0xb2);
export const ZERO = a20(0);
export const P1 = h32(0x51);
export const P2 = h32(0x52);
export const DAY = 86_400;
export const D0 = 20_000 * DAY; // block times of heights 1..3 are D0 + 100 + height
export const D1 = D0 + DAY;
export const blockTime = (height: number): number => (height <= 3 ? D0 : D1) + 100 + height;
export const tx = (n: number): string => h32(0x1000 + n);

type At = { height: number; logIndex: number; tx: number; txIndex?: number; block?: number };
const LOG = 'INSERT INTO indexer.raw_logs (ns, block_hash, log_index, height, tx_hash, tx_index, emitter, topics, data, decoded_kind) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)';

async function log(c: Client, ns: number, at: At, kind: string, emitter: string): Promise<unknown[]> {
  const block = h32(at.block ?? at.height);
  await c.query(LOG, [ns, block, at.logIndex, at.height, tx(at.tx), at.txIndex ?? 0, emitter, [h32(11)], '0x', kind]);
  return [ns, block, at.logIndex, at.height, at.txIndex ?? 0];
}

export async function seedSwap(c: Client, ns: number, at: At, o: { pool?: string; sender?: string; a0: string; a1: string; price?: string; tick?: number; l?: string; fee?: number }): Promise<void> {
  const k = await log(c, ns, at, 'swap', POOL_MANAGER);
  await c.query('INSERT INTO indexer.swaps (ns, block_hash, log_index, height, tx_index, pool_id, sender, amount0, amount1, sqrt_price_x96, liquidity, tick, fee) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
    [...k, o.pool ?? P1, o.sender ?? ROUTER, o.a0, o.a1, o.price ?? '79228162514264337593543950336', o.l ?? '1000000', o.tick ?? 0, o.fee ?? 3000]);
}

export async function seedModify(c: Client, ns: number, at: At, o: { pool?: string; sender?: string; lo?: number; hi?: number; delta: string; token: number }): Promise<void> {
  const k = await log(c, ns, at, 'modify_liquidity', POOL_MANAGER);
  await c.query('INSERT INTO indexer.liquidity_changes (ns, block_hash, log_index, height, tx_index, pool_id, sender, tick_lower, tick_upper, liquidity_delta, salt) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [...k, o.pool ?? P1, o.sender ?? PM, o.lo ?? -60, o.hi ?? 60, o.delta, h32(o.token)]);
}

export async function seedMirror(c: Client, ns: number, at: At, o: { pool?: string; locker?: string; delta: string; token: number }): Promise<void> {
  const k = await log(c, ns, at, 'modify_position', PM);
  await c.query('INSERT INTO indexer.position_mirrors (ns, block_hash, log_index, height, tx_index, pool_id, sender, tick_lower, tick_upper, liquidity_delta, salt) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [...k, o.pool ?? P1, o.locker ?? LOCKER, -60, 60, o.delta, h32(o.token)]);
}

export async function seedTransfer(c: Client, ns: number, at: At, o: { from: string; to: string; token: number }): Promise<void> {
  const k = await log(c, ns, at, 'transfer', PM);
  await c.query('INSERT INTO indexer.nft_transfers (ns, block_hash, log_index, height, tx_index, from_addr, to_addr, token_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [...k, o.from, o.to, o.token]);
}

export async function seedRound(c: Client, ns: number, at: At, o: { answer: string; decimals?: number; updatedAt: number }): Promise<void> {
  const k = await log(c, ns, at, 'round_set', ORACLE);
  await c.query('INSERT INTO indexer.oracle_rounds (ns, block_hash, log_index, height, tx_index, answer, decimals, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [...k, o.answer, o.decimals ?? 8, o.updatedAt]);
}

export async function seedInit(c: Client, ns: number, at: At, o: { pool: string }): Promise<void> {
  const k = await log(c, ns, at, 'initialize', POOL_MANAGER);
  await c.query('INSERT INTO indexer.pool_inits (ns, block_hash, log_index, height, tx_index, pool_id, currency0, currency1, fee, tick_spacing, hooks, sqrt_price_x96, tick) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
    [...k, o.pool, a20(1), a20(2), 3000, 60, ZERO, '79228162514264337593543950336', 0]);
}

export async function seedDonate(c: Client, ns: number, at: At, o: { pool?: string; sender?: string; a0: string; a1: string }): Promise<void> {
  const k = await log(c, ns, at, 'donate', POOL_MANAGER);
  await c.query('INSERT INTO indexer.donations (ns, block_hash, log_index, height, tx_index, pool_id, sender, amount0, amount1) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...k, o.pool ?? P1, o.sender ?? ROUTER, o.a0, o.a1]);
}

export const seedTx = (c: Client, ns: number, n: number, from: string, to: string | null = null) =>
  c.query('INSERT INTO indexer.tx_meta (ns, tx_hash, from_addr, to_addr) VALUES ($1,$2,$3,$4)', [ns, tx(n), from, to]);

export type SyncSet = { status?: string; height?: number | null; hash?: number; rev?: number; observed?: number | null; err?: string | null; ageSeconds?: number };
/** the checkpoint row, written as the owner (the guard on the columns is a privilege, the owner has it); heights are blocks of seedWorld */
export async function setSync(c: Client, ns: number, o: SyncSet = {}): Promise<void> {
  const h = o.height === undefined ? 6 : o.height;
  const observed = o.observed === undefined ? h : o.observed;
  await c.query('DELETE FROM indexer.sync_state WHERE ns = $1', [ns]);
  await c.query(
    `INSERT INTO indexer.sync_state (ns, status, indexed_height, indexed_hash, dataset_revision, observed_head, observed_head_hash, last_error_class, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now() - make_interval(secs => $9))`,
    [ns, o.status ?? 'SYNCING', h, h === null ? null : h32(o.hash ?? h), o.rev ?? 0, observed, observed === null ? null : h32(observed), o.err ?? null, o.ageSeconds ?? 0],
  );
}

export type World = { ns: number; staging: number };

/** the world described at the top; the checkpoint is left to the caller (sync_state row). */
export async function seedWorld(c: Client): Promise<World> {
  const ns = await addNamespace(c);
  const staging = await addNamespace(c, 'staging', 1);
  for (let h = 1; h <= 6; h++) await addBlock(c, ns, { hash: h, height: h, parent: h - 1, time: blockTime(h) });
  await addBlock(c, ns, { hash: 0x44, height: 4, parent: 3, time: blockTime(4), canonical: false });
  await c.query('INSERT INTO indexer.indexed_contracts (ns, role, address, start_block, code_digest) VALUES ($1,$2,$3,0,$4), ($1,$5,$6,0,$4), ($1,$7,$8,0,$4)', [ns, 'pool_manager', POOL_MANAGER, h32(0xd1), 'position_manager', PM, 'mock_oracle', ORACLE]);
  const pool = 'INSERT INTO indexer.pools (ns, pool_id, currency0, currency1, fee, tick_spacing, hooks, oracle, max_dev_bps, max_age_s, hooked) VALUES ($1,$2,$3,$4,3000,60,$5,$6,$7,$8,$9)';
  await c.query(pool, [ns, P1, a20(1), a20(2), ZERO, null, null, null, false]);
  await c.query(pool, [ns, P2, a20(1), a20(2), a20(0xe1), ORACLE, 500, 3600, true]);
  await seedInit(c, ns, { height: 1, logIndex: 0, tx: 1 }, { pool: P1 });
  await seedModify(c, ns, { height: 2, logIndex: 0, tx: 2 }, { delta: '1000', token: 7 });
  await seedMirror(c, ns, { height: 2, logIndex: 1, tx: 2 }, { delta: '1000', token: 7 });
  await seedTransfer(c, ns, { height: 2, logIndex: 2, tx: 2 }, { from: ZERO, to: U1, token: 7 });
  await seedTx(c, ns, 2, U1, PM);
  await seedSwap(c, ns, { height: 3, logIndex: 0, tx: 3 }, { a0: '-100', a1: '200', tick: 5, price: '79228162514264337593543950400' });
  await seedSwap(c, ns, { height: 3, logIndex: 1, tx: 3 }, { a0: '10', a1: '-20', tick: 5 }); // a second swap of the same pool and day
  await seedDonate(c, ns, { height: 3, logIndex: 2, tx: 3 }, { a0: '3', a1: '4' });
  await seedTx(c, ns, 3, U1, ROUTER);
  await seedSwap(c, ns, { height: 4, logIndex: 0, tx: 4 }, { a0: '50', a1: '-40', tick: 4, fee: 500 });
  await seedSwap(c, ns, { height: 4, logIndex: 0, tx: 4, block: 0x44 }, { a0: '7777', a1: '-7777' }); // orphan: never visible
  await seedTransfer(c, ns, { height: 4, logIndex: 1, tx: 5 }, { from: U1, to: U2, token: 7 });
  await seedTx(c, ns, 4, U2, ROUTER);
  await seedTx(c, ns, 5, U1, PM);
  await seedModify(c, ns, { height: 5, logIndex: 0, tx: 6 }, { delta: '-400', token: 7 });
  await seedModify(c, ns, { height: 5, logIndex: 1, tx: 6 }, { delta: '5', token: 9, lo: -120, hi: 120 });
  await seedModify(c, ns, { height: 5, logIndex: 2, tx: 6 }, { delta: '-5', token: 9, lo: -120, hi: 120 });
  await seedTransfer(c, ns, { height: 5, logIndex: 3, tx: 6 }, { from: ZERO, to: U1, token: 9 });
  await seedTx(c, ns, 6, U2, PM);
  await seedModify(c, ns, { height: 6, logIndex: 0, tx: 7 }, { sender: ROUTER, delta: '999', token: 7 }); // not the PositionManager: not tokenId 7
  await seedTransfer(c, ns, { height: 6, logIndex: 1, tx: 8 }, { from: ZERO, to: U1, token: 8 });
  await seedTransfer(c, ns, { height: 6, logIndex: 2, tx: 8 }, { from: U1, to: ZERO, token: 9 });
  await seedTransfer(c, ns, { height: 6, logIndex: 3, tx: 8 }, { from: U1, to: U2, token: 8 }); // same block as its mint: only the log index orders them
  // another namespace (staging): never visible
  await addBlock(c, staging, { hash: 0x61, height: 1, parent: 0 });
  await seedSwap(c, staging, { height: 1, logIndex: 0, tx: 9, block: 0x61 }, { a0: '31337', a1: '-31337' });
  return { ns, staging };
}
