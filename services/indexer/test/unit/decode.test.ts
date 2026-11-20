/**
 * P6 G3-C: decoding of the 7 indexed events from raw RPC logs. Logs are encoded here BY HAND (32-byte words,
 * two's complement), independent of viem's encoder. Rules under test: pool-scoped events outside the manifest
 * are dropped; tokenId comes from the salt / Transfer id, never from topic1; anything unexpected is a DecodeError.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keccak256, toHex, type Hex } from 'viem';
import { DecodeError, decodeLogs, type RpcLog } from '../../src/ingest/decode.ts';
import { parseManifest } from '../../src/ingest/config.ts';

const a = (n: number) => `0x${n.toString(16).padStart(40, '0')}` as Hex;
const word = (n: bigint) => (n < 0n ? n + 2n ** 256n : n).toString(16).padStart(64, '0');
const topicAddr = (x: Hex) => `0x${x.slice(2).padStart(64, '0')}` as Hex;
const topic0 = (sig: string) => keccak256(toHex(sig));
const SIG = {
  initialize: 'Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)',
  modifyLiquidity: 'ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)',
  swap: 'Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)',
  donate: 'Donate(bytes32,address,uint256,uint256)',
  transfer: 'Transfer(address,address,uint256)',
  modifyPosition: 'ModifyPosition(bytes32,address,int24,int24,int256,bytes32)',
  roundSet: 'RoundSet(int256,uint8,uint256)',
};
const PM = a(0xa1), POSM = a(0xa2), ORACLE = a(0xc1);
const hx = (n: number) => `0x${n.toString(16).padStart(64, '0')}` as Hex;

const manifest = () => ({
  version: 1, chainId: 31337, rpcUrl: 'http://127.0.0.1:8545',
  deployment: { poolManager: PM, positionManager: POSM },
  deploymentBlock: '12', deploymentBlockHash: hx(0x1212),
  pools: [{ name: 'A', tokenA: a(2), tokenB: a(1), fee: 3000, tickSpacing: 60 }],
  hookedPools: [{ name: 'H', poolKey: { currency0: a(1), currency1: a(2), fee: 3000, tickSpacing: 60, hooks: a(0xb1) }, hook: a(0xb1), oracle: ORACLE, maxDeviationBps: 200, maxAgeSeconds: 3600 }],
});
const cfg = parseManifest(manifest(), { expectedChainId: 31337 });
const POOL = (cfg.pools.find((p) => !p.hooked) as { poolId: Hex }).poolId;
const HOOKED = (cfg.pools.find((p) => p.hooked) as { poolId: Hex }).poolId;
const OTHER = hx(0xdead);

let idx = 0;
function log(address: Hex, topics: Hex[], data: string, over: Partial<RpcLog> = {}): RpcLog {
  return {
    address, topics, data: `0x${data}`, blockHash: hx(0xb10c), blockNumber: '0x14', transactionHash: hx(0x7a), transactionIndex: '0x1',
    logIndex: `0x${(idx++).toString(16)}`, removed: false, ...over,
  };
}
const words = (...n: bigint[]) => n.map(word).join('');
const addrWord = (x: Hex) => x.slice(2).padStart(64, '0');

const initialize = (pool: Hex) => log(PM, [topic0(SIG.initialize), pool, topicAddr(a(1)), topicAddr(a(2))], words(3000n, 60n) + addrWord(a(0xb1)) + words(79228162514264337593543950336n, -5n));
const swap = (pool: Hex) => log(PM, [topic0(SIG.swap), pool, topicAddr(a(0x99))], words(-1000n, 2500n, 79228162514264337593543950336n, 777n, -7n, 3000n));
const modLiq = (pool: Hex, salt: bigint) => log(PM, [topic0(SIG.modifyLiquidity), pool, topicAddr(POSM)], words(-120n, 180n, -42n, salt));
const donate = (pool: Hex) => log(PM, [topic0(SIG.donate), pool, topicAddr(a(0x98))], words(5n, 6n));
const modPos = (pool: Hex, salt: bigint) => log(POSM, [topic0(SIG.modifyPosition), pool, topicAddr(a(0x97))], words(-60n, 60n, 1000n, salt));
const transfer = (from: Hex, to: Hex, id: bigint) => log(POSM, [topic0(SIG.transfer), topicAddr(from), topicAddr(to), `0x${word(id)}` as Hex], '');
const roundSet = () => log(ORACLE, [topic0(SIG.roundSet)], words(-2000n, 8n, 1_700_000_000n));

const one = (l: RpcLog, known: Set<bigint> = new Set()) => decodeLogs([l], cfg, known);

test('each of the 7 events decodes to the exact fact row (signed values, lowercase addresses, row identity)', () => {
  const rows = decodeLogs([initialize(POOL), swap(POOL), modLiq(POOL, 7n), donate(POOL), modPos(POOL, 7n), transfer(a(0), a(0x55), 7n), roundSet()], cfg).kept;
  assert.deepEqual(rows.map((r) => r.log.kind), ['initialize', 'swap', 'modify_liquidity', 'donate', 'modify_position', 'transfer', 'round_set']);
  assert.deepEqual(rows.map((r) => r.table), ['pool_inits', 'swaps', 'liquidity_changes', 'donations', 'position_mirrors', 'nft_transfers', 'oracle_rounds']);
  const [ini, sw, ml, dn, mp, tr, rs] = rows.map((r) => r.fact);
  assert.deepEqual(ini, { pool_id: POOL, currency0: a(1), currency1: a(2), fee: 3000, tick_spacing: 60, hooks: a(0xb1), sqrt_price_x96: '79228162514264337593543950336', tick: -5 });
  assert.deepEqual(sw, { pool_id: POOL, sender: a(0x99), amount0: '-1000', amount1: '2500', sqrt_price_x96: '79228162514264337593543950336', liquidity: '777', tick: -7, fee: 3000 });
  assert.deepEqual(ml, { pool_id: POOL, sender: POSM, tick_lower: -120, tick_upper: 180, liquidity_delta: '-42', salt: hx(7) });
  assert.deepEqual(dn, { pool_id: POOL, sender: a(0x98), amount0: '5', amount1: '6' });
  assert.deepEqual(mp, { pool_id: POOL, sender: a(0x97), tick_lower: -60, tick_upper: 60, liquidity_delta: '1000', salt: hx(7) });
  assert.deepEqual(tr, { from_addr: a(0), to_addr: a(0x55), token_id: '7' });
  assert.deepEqual(rs, { answer: '-2000', decimals: 8, updated_at: '1700000000' });
  assert.deepEqual(rows[1]?.log, {
    blockHash: hx(0xb10c), logIndex: rows[1]?.log.logIndex, height: 20n, txHash: hx(0x7a), txIndex: 1, emitter: PM,
    topics: [topic0(SIG.swap), POOL, topicAddr(a(0x99))], data: rows[1]?.log.data, kind: 'swap',
  });
});

test('pool-scoped events of a pool outside the manifest are dropped (and counted); manifest pools incl. the hooked one are kept', () => {
  const logs = [initialize(OTHER), swap(OTHER), modLiq(OTHER, 1n), donate(OTHER), modPos(OTHER, 1n), swap(POOL), swap(HOOKED)];
  const r = decodeLogs(logs, cfg);
  assert.equal(r.kept.length, 2);
  assert.equal(r.dropped, 5);
  assert.deepEqual(r.kept.map((x) => x.fact['pool_id']), [POOL, HOOKED]);
});

test('Transfer follows the pool through the tokenId: kept when a ModifyPosition (salt) of a manifest pool minted it in the batch, or when the id is already known; else dropped', () => {
  const minted = decodeLogs([transfer(a(0), a(0x55), 9n), modPos(POOL, 9n)], cfg);
  assert.equal(minted.kept.length, 2, 'mint transfer precedes ModifyPosition in the same tx');
  assert.equal(minted.kept[0]?.fact['token_id'], '9');
  assert.equal(one(transfer(a(0x55), a(0x56), 9n)).kept.length, 0, 'unknown token: dropped');
  assert.equal(one(transfer(a(0x55), a(0x56), 9n), new Set([9n])).kept.length, 1, 'token known from earlier batches: kept');
  assert.equal(decodeLogs([transfer(a(0), a(0x55), 4n), modPos(OTHER, 4n)], cfg).kept.length, 0, 'token of a pool outside the manifest: dropped');
});

test('tokenId is the salt / Transfer id, NEVER topic1 (the PoolId) of ModifyPosition', () => {
  // a Transfer whose id equals the PoolId as a number must NOT match a ModifyPosition whose topic1 is that pool
  const poolAsNumber = BigInt(POOL);
  assert.equal(decodeLogs([transfer(a(0), a(0x55), poolAsNumber), modPos(POOL, 3n)], cfg).kept.length, 1, 'only the ModifyPosition is kept');
  assert.equal(decodeLogs([transfer(a(0), a(0x55), 3n), modPos(POOL, 3n)], cfg).kept.length, 2, 'salt 3 matches id 3');
});

test('anything unexpected is a DecodeError, not a silent drop', () => {
  const bad = (l: RpcLog, re: RegExp) => assert.throws(() => decodeLogs([l], cfg), (e: unknown) => e instanceof DecodeError && re.test(e.message));
  bad(log(a(0xee), [topic0(SIG.swap)], ''), /emitter/);
  bad(log(PM, [topic0('Unknown(uint256)')], words(1n)), /topic0/);
  bad(log(PM, [topic0(SIG.transfer), topicAddr(a(1)), topicAddr(a(2)), hx(1)], ''), /topic0/); // a PositionManager event from the PoolManager
  bad({ ...swap(POOL), removed: true }, /removed/);
  bad({ ...swap(POOL), data: '0x1234' }, /decode/);
  bad({ ...swap(POOL), topics: [topic0(SIG.swap), POOL] }, /decode/);
  bad({ ...swap(POOL), blockHash: null as unknown as string }, /blockHash/);
  bad({ ...swap(POOL), blockNumber: 'abc' }, /blockNumber/);
  bad({ ...swap(POOL), logIndex: '0x-1' }, /logIndex/);
});
