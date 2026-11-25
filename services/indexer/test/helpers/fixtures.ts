/** Deterministic row builders. Hashes/addresses are derived from small integers (no hard-coded hex). */
import type { Client } from 'pg';

export const h32 = (n: number | bigint): string => `0x${BigInt(n).toString(16).padStart(64, '0')}`;
export const a20 = (n: number | bigint): string => `0x${BigInt(n).toString(16).padStart(40, '0')}`;

/** a manifest digest whose first bytes are not zero, so a deploymentId built from any other hash is visibly different */
export const manifestDigestOf = (salt = 0): string => `0xa1b2c3d4${h32(2 + salt * 10).slice(10)}`;

export async function addNamespace(c: Client, status = 'active', salt = 0): Promise<number> {
  const r = await c.query<{ id: string }>(
    'INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES (31337, 1, $1, $2, $3) RETURNING id',
    [h32(1 + salt * 10), manifestDigestOf(salt), status],
  );
  return Number((r.rows[0] as { id: string }).id);
}

export type BlockSpec = { hash: number; height: number; parent: number; time?: number; canonical?: boolean };
export const addBlock = (c: Client, ns: number, b: BlockSpec) =>
  c.query(
    'INSERT INTO indexer.blocks (ns, hash, height, parent_hash, block_time, canonical) VALUES ($1,$2,$3,$4,$5,$6)',
    [ns, h32(b.hash), b.height, h32(b.parent), b.time ?? 1000 + b.height, b.canonical ?? true],
  );

export type LogSpec = { block: number; height: number; logIndex: number; kind: string; txIndex?: number; tx?: number; data?: string };
export const addLog = (c: Client, ns: number, l: LogSpec) =>
  c.query(
    'INSERT INTO indexer.raw_logs (ns, block_hash, log_index, height, tx_hash, tx_index, emitter, topics, data, decoded_kind) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [ns, h32(l.block), l.logIndex, l.height, h32(l.tx ?? 900 + l.logIndex), l.txIndex ?? 0, a20(7), [h32(11), h32(12)], l.data ?? '0x', l.kind],
  );

export type SwapSpec = Omit<LogSpec, 'kind'> & { amount0?: string; amount1?: string };
export const addSwapFact = (c: Client, ns: number, s: SwapSpec) =>
  c.query(
    'INSERT INTO indexer.swaps (ns, block_hash, log_index, height, tx_index, pool_id, sender, amount0, amount1, sqrt_price_x96, liquidity, tick, fee) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
    [ns, h32(s.block), s.logIndex, s.height, s.txIndex ?? 0, h32(5), a20(8), s.amount0 ?? '-1000', s.amount1 ?? '2000', '79228162514264337593543950336', '1000000', 0, 3000],
  );

/** raw log + swap fact in one go (the pair the ingest will always write together). */
export async function addSwap(c: Client, ns: number, s: SwapSpec): Promise<void> {
  await addLog(c, ns, { ...s, kind: 'swap' });
  await addSwapFact(c, ns, s);
}
