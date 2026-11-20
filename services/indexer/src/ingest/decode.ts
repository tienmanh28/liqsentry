/**
 * Raw RPC logs -> table-ready facts, using the ABI generated from the compiled artifacts (never hand-written).
 *  - Pool-scoped events (topic1 = PoolId) of a pool outside the manifest are dropped (counted in `dropped`).
 *  - A position's tokenId is the salt (data) of ModifyPosition / the id of Transfer, NEVER topic1 (the PoolId).
 *    A Transfer follows its pool through that tokenId: kept when a ModifyPosition of a manifest pool in the same
 *    batch has that salt, or when the id is already known from earlier batches (`knownTokens`).
 *  - Anything unexpected (other emitter, other topic0, malformed log, removed flag) is a DecodeError: the worker
 *    stops instead of skipping it silently.
 */
import { decodeEventLog, toEventSelector, type Abi, type Hex } from 'viem';
import { mockOracleEvents, poolManagerEvents, positionManagerEvents } from '../chain/event-abi.generated.ts';
import type { IndexerConfig } from './config.ts';
import { tokenIdFromSalt } from './token-id.ts';

export class DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecodeError';
  }
}

/** One entry of an eth_getLogs result. */
export type RpcLog = { address: string; topics: string[]; data: string; blockHash: string; blockNumber: string; transactionHash: string; transactionIndex: string; logIndex: string; removed?: boolean };

export type DecodedKind = 'initialize' | 'swap' | 'modify_liquidity' | 'donate' | 'transfer' | 'modify_position' | 'round_set';
export type LogRow = { blockHash: Hex; logIndex: number; height: bigint; txHash: Hex; txIndex: number; emitter: Hex; topics: Hex[]; data: Hex; kind: DecodedKind };
export type Decoded = { log: LogRow; table: string; fact: Record<string, string | number> };

const EVENTS: Record<string, { kind: DecodedKind; table: string }> = {
  Initialize: { kind: 'initialize', table: 'pool_inits' },
  Swap: { kind: 'swap', table: 'swaps' },
  ModifyLiquidity: { kind: 'modify_liquidity', table: 'liquidity_changes' },
  Donate: { kind: 'donate', table: 'donations' },
  Transfer: { kind: 'transfer', table: 'nft_transfers' },
  ModifyPosition: { kind: 'modify_position', table: 'position_mirrors' },
  RoundSet: { kind: 'round_set', table: 'oracle_rounds' },
};
const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const HEXQ = /^0x(0|[1-9a-fA-F][0-9a-fA-F]{0,14})$/;
const HEXDATA = /^0x([0-9a-fA-F]{2})*$/;
const lc = (x: string) => x.toLowerCase() as Hex;
const s = (x: unknown) => String(x as bigint | number);
const n = (x: unknown) => Number(x as bigint | number);

/** Facts per event, in table-column names. `args` come from viem with strict decoding. */
const FACTS: Record<string, (a: Record<string, unknown>) => Record<string, string | number>> = {
  Initialize: (a) => ({ pool_id: lc(a['id'] as string), currency0: lc(a['currency0'] as string), currency1: lc(a['currency1'] as string), fee: n(a['fee']), tick_spacing: n(a['tickSpacing']), hooks: lc(a['hooks'] as string), sqrt_price_x96: s(a['sqrtPriceX96']), tick: n(a['tick']) }),
  Swap: (a) => ({ pool_id: lc(a['id'] as string), sender: lc(a['sender'] as string), amount0: s(a['amount0']), amount1: s(a['amount1']), sqrt_price_x96: s(a['sqrtPriceX96']), liquidity: s(a['liquidity']), tick: n(a['tick']), fee: n(a['fee']) }),
  ModifyLiquidity: (a) => ({ pool_id: lc(a['id'] as string), sender: lc(a['sender'] as string), tick_lower: n(a['tickLower']), tick_upper: n(a['tickUpper']), liquidity_delta: s(a['liquidityDelta']), salt: lc(a['salt'] as string) }),
  ModifyPosition: (a) => ({ pool_id: lc(a['id'] as string), sender: lc(a['sender'] as string), tick_lower: n(a['tickLower']), tick_upper: n(a['tickUpper']), liquidity_delta: s(a['liquidityDelta']), salt: lc(a['salt'] as string) }),
  Donate: (a) => ({ pool_id: lc(a['id'] as string), sender: lc(a['sender'] as string), amount0: s(a['amount0']), amount1: s(a['amount1']) }),
  Transfer: (a) => ({ from_addr: lc(a['from'] as string), to_addr: lc(a['to'] as string), token_id: s(a['id']) }),
  RoundSet: (a) => ({ answer: s(a['answer']), decimals: n(a['decimals']), updated_at: s(a['updatedAt']) }),
};

type AbiEvent = { type: string; name?: string };
const selectors = (abi: readonly AbiEvent[]) => new Set(abi.map((e) => toEventSelector(e as never)));
const POOL_ABI = { abi: poolManagerEvents as Abi, tops: selectors(poolManagerEvents) };
const POSM_ABI = { abi: positionManagerEvents as Abi, tops: selectors(positionManagerEvents) };
const ORACLE_ABI = { abi: mockOracleEvents as Abi, tops: selectors(mockOracleEvents) };
/** topic0 lists per emitter kind, for the eth_getLogs filters (same sets the decoder accepts). */
export const WATCHED_TOPICS = {
  poolManager: [...POOL_ABI.tops] as Hex[],
  positionManager: [...POSM_ABI.tops] as Hex[],
  oracle: [...ORACLE_ABI.tops] as Hex[],
};

function intOf(v: string, what: string, re: RegExp): number {
  if (typeof v !== 'string' || !re.test(v)) throw new DecodeError(`${what}: malformed (${String(v)})`);
  return Number(BigInt(v));
}

function parse(l: RpcLog, cfg: IndexerConfig): { row: LogRow; name: string; args: Record<string, unknown> } {
  if (l.removed === true) throw new DecodeError('log has removed=true (node reports a reorged-out log)');
  for (const [k, v] of [['blockHash', l.blockHash], ['transactionHash', l.transactionHash]] as const) {
    if (typeof v !== 'string' || !HEX32.test(v)) throw new DecodeError(`${k}: 32-byte hex expected`);
  }
  if (typeof l.blockNumber !== 'string' || !HEXQ.test(l.blockNumber)) throw new DecodeError(`blockNumber: malformed (${String(l.blockNumber)})`);
  const txIndex = intOf(l.transactionIndex, 'transactionIndex', HEXQ);
  const logIndex = intOf(l.logIndex, 'logIndex', HEXQ);
  if (typeof l.data !== 'string' || !HEXDATA.test(l.data) || !Array.isArray(l.topics) || l.topics.length < 1 || l.topics.length > 4 || l.topics.some((t) => typeof t !== 'string' || !HEX32.test(t))) {
    throw new DecodeError('data/topics: malformed');
  }
  const emitter = lc(l.address);
  const src = emitter === cfg.poolManager ? POOL_ABI : emitter === cfg.positionManager ? POSM_ABI : cfg.oracles.includes(emitter) ? ORACLE_ABI : undefined;
  if (src === undefined) throw new DecodeError(`unexpected emitter ${l.address}: not PoolManager, PositionManager or a manifest oracle`);
  if (!src.tops.has(lc(l.topics[0] as string))) throw new DecodeError(`unexpected topic0 ${l.topics[0]} from ${l.address}`);
  let ev: { eventName?: string; args?: unknown };
  try {
    ev = decodeEventLog({ abi: src.abi, data: lc(l.data), topics: l.topics.map(lc) as [Hex, ...Hex[]], strict: true });
  } catch (e) {
    throw new DecodeError(`decode failed for log ${logIndex} of ${l.address}: ${(e as Error).message.split('\n')[0]}`);
  }
  const meta = EVENTS[ev.eventName as string];
  if (meta === undefined) throw new DecodeError(`event ${String(ev.eventName)} is not indexed`);
  const row: LogRow = {
    blockHash: lc(l.blockHash), logIndex, height: BigInt(l.blockNumber), txHash: lc(l.transactionHash), txIndex, emitter,
    topics: l.topics.map(lc), data: lc(l.data), kind: meta.kind,
  };
  return { row, name: ev.eventName as string, args: ev.args as Record<string, unknown> };
}

export function decodeLogs(logs: readonly RpcLog[], cfg: IndexerConfig, knownTokens: ReadonlySet<bigint> = new Set()): { kept: Decoded[]; dropped: number } {
  const pools = new Set(cfg.pools.map((p) => p.poolId));
  const minted = new Set<bigint>(knownTokens);
  const parsed = logs.map((l) => parse(l, cfg));
  for (const p of parsed) {
    if (p.name === 'ModifyPosition' && pools.has(lc(p.args['id'] as string))) minted.add(tokenIdFromSalt(p.args['salt'] as string));
  }
  const kept: Decoded[] = [];
  let dropped = 0;
  for (const p of parsed) {
    const inScope = p.name === 'Transfer' ? minted.has(p.args['id'] as bigint) : p.name === 'RoundSet' || pools.has(lc(p.args['id'] as string));
    if (!inScope) {
      dropped++;
      continue;
    }
    kept.push({ log: p.row, table: (EVENTS[p.name] as { table: string }).table, fact: (FACTS[p.name] as (a: Record<string, unknown>) => Record<string, string | number>)(p.args) });
  }
  return { kept, dropped };
}
