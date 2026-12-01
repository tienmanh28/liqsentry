/**
 * P6 G1 point 2: eth_getLogs with the indexer's three filters (PoolManager, PositionManager,
 * MockOracle) on the web devstack (OWN Anvil, chain 31337, node-unlocked dev accounts) returns
 * exactly the expected events, and the PoolManager filter keeps only the manifest's poolIds.
 * The manifest here deliberately leaves pool B out, so its logs must be absent from filter 1.
 * Reuses apps/web/scripts/devstack.ts (test-only cross-package import; see G1-REPORT).
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { decodeEventLog, parseAbi, toEventSelector, type Abi, type Address, type Hex } from 'viem';
import { foundry } from 'viem/chains';
import { mockOracleEvents, poolManagerEvents, positionManagerEvents } from '../../src/chain/event-abi.generated.ts';
import { startDevStack, type DevStack } from '../../../../apps/web/scripts/devstack.ts';
import { oracleAdminAbi, price18FromSqrt } from '../../../../apps/web/scripts/devstack-guard.ts';
import { execute, walletCall } from '../../../../packages/sdk/test/anvil-harness.ts';
import {
  buildExactInputSingle, chainNow, createPoolKey, defineDeployment, planPermit2Approvals, poolId, readPermit2State, readPoolState, type PoolKey,
} from '../../../../packages/sdk/src/index.ts';

type RawLog = { address: Hex; topics: Hex[]; data: Hex; blockNumber: Hex; blockHash: Hex; transactionHash: Hex; logIndex: Hex; removed?: boolean };
const sel = (abi: readonly { name: string }[]) => abi.map((e) => toEventSelector(e as never));
const key = (l: RawLog) => `${l.blockHash}:${BigInt(l.logIndex)}`;
const lc = (s: string) => s.toLowerCase();

let stack: DevStack;
let dir: string;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'p6-getlogs-'));
  stack = await startDevStack({ fromPort: 19500, outFiles: [join(dir, 'deployment.json')] });
});
after(() => {
  stack?.stop();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('three getLogs filters return exactly the expected, manifest-scoped events', async () => {
  const { node, config } = stack;
  const cfg = config as {
    deployment: { poolManager: Address; positionManager: Address; permit2: Address; universalRouter: Address; stateView: Address };
    deploymentBlock: string;
    tokens: { address: Address }[];
    pools: { tokenA: Address; tokenB: Address; fee: number; tickSpacing: number }[];
    hookedPools: { poolKey: PoolKey; oracle: Address }[];
  };
  const d = defineDeployment({ chainId: 31337, ...cfg.deployment });
  const hooked = cfg.hookedPools[0] as { poolKey: PoolKey; oracle: Address };
  const allowed = { allowedHookedPools: [hooked.poolKey] };
  const keyA = createPoolKey(cfg.pools[0] as never);
  const keyB = createPoolKey(cfg.pools[1] as never);
  const [idA, idB, idH] = [poolId(keyA), poolId(keyB), poolId(hooked.poolKey, allowed)];
  const manifestIds = [idA, idH]; // pool B intentionally NOT in this manifest
  const weth = (cfg.tokens[0] as { address: Address }).address;
  const trader = node.accounts.trader;

  // Activity after the devstack seed: wrap, approve Router via Permit2, one swap on A and on the hooked pool, one oracle round.
  await walletCall(node, 'trader wraps WETH', () =>
    node.wallet.writeContract({ address: weth, abi: parseAbi(['function deposit() payable']), functionName: 'deposit', value: 10n ** 17n, account: trader, chain: foundry }),
  );
  const state = await readPermit2State(node.client, d, { token: weth, owner: trader, spender: d.universalRouter });
  for (const s of planPermit2Approvals({ deployment: d, state, required: 10n ** 16n, now: await chainNow(node.client) }).steps) await execute(node, s, 'trader permit2');
  for (const [k, label] of [[keyA, 'swap pool A'], [hooked.poolKey, 'swap TradeGuard pool']] as const) {
    const now = await chainNow(node.client);
    const plan = buildExactInputSingle({ deployment: d, poolKey: k, tokenIn: weth, amountIn: 10n ** 15n, minAmountOut: 0n, allowZeroMinAmountOut: true, caller: trader, deadline: now + 300n, now, ...allowed });
    await execute(node, plan, label);
  }
  const st = await readPoolState(node.client, d, hooked.poolKey, allowed);
  const answer = price18FromSqrt(st.sqrtPriceX96, lc(hooked.poolKey.currency0) === lc(weth));
  const updatedAt = await chainNow(node.client);
  await walletCall(node, 'oracle setRound', () =>
    node.wallet.writeContract({ address: hooked.oracle, abi: oracleAdminAbi, functionName: 'setRound', args: [answer, 18, updatedAt], account: node.accounts.deployer, chain: foundry }),
  );

  const head = await node.client.getBlockNumber();
  const range = { fromBlock: `0x${BigInt(cfg.deploymentBlock).toString(16)}`, toBlock: `0x${head.toString(16)}` };
  const getLogs = (f: Record<string, unknown>) => node.client.request({ method: 'eth_getLogs', params: [{ ...range, ...f }] } as never) as Promise<RawLog[]>;
  const f1 = await getLogs({ address: d.poolManager, topics: [sel(poolManagerEvents), manifestIds] });
  const f2 = await getLogs({ address: d.positionManager, topics: [sel(positionManagerEvents)] });
  const f3 = await getLogs({ address: hooked.oracle, topics: [sel(mockOracleEvents)] });
  const allPm = await getLogs({ address: d.poolManager });

  // Filter 1 == the reference (unfiltered PoolManager logs) restricted to known topic0 + manifest poolId.
  const wanted = new Set(sel(poolManagerEvents).map(lc));
  const ref = allPm.filter((l) => wanted.has(lc(l.topics[0] as string)) && manifestIds.map(lc).includes(lc(l.topics[1] as string)));
  assert.deepEqual(f1.map(key).sort(), ref.map(key).sort(), 'filter 1 equals manifest-scoped reference');
  const excludedB = allPm.filter((l) => lc(l.topics[1] ?? '') === lc(idB));
  assert.ok(excludedB.length > 0 && f1.every((l) => lc(l.topics[1] as string) !== lc(idB)), 'pool B logs exist but are filtered out');

  type Decoded = { eventName: string; args: Record<string, unknown> };
  const decode = (abi: Abi, l: RawLog) => decodeEventLog({ abi, data: l.data, topics: l.topics as [Hex, ...Hex[]], strict: true }) as unknown as Decoded;
  const count = (logs: RawLog[], abi: Abi) => logs.map((l) => decode(abi, l)).reduce<Record<string, number>>((m, e) => ({ ...m, [e.eventName]: (m[e.eventName] ?? 0) + 1 }), {});
  const c1 = count(f1, poolManagerEvents as Abi);
  const c2 = count(f2, positionManagerEvents as Abi);
  const c3 = count(f3, mockOracleEvents as Abi);
  assert.equal(c1['Initialize'], 2, 'one Initialize per manifest pool');
  assert.equal(c1['Swap'], 2, 'exactly our two swaps');
  assert.ok((c1['ModifyLiquidity'] ?? 0) >= 2, 'seed liquidity on both manifest pools');
  for (const l of [...f1, ...f2, ...f3]) {
    assert.equal(l.removed ?? false, false);
    const b = await node.client.getBlock({ blockNumber: BigInt(l.blockNumber) });
    assert.equal(lc(b.hash), lc(l.blockHash), 'log blockHash == canonical header at that height');
  }
  for (const l of f1) {
    const e = decode(poolManagerEvents as Abi, l);
    assert.ok(manifestIds.map(lc).includes(lc(e.args['id'] as string)), 'decoded PoolId in manifest');
  }

  // PositionManager: every ModifyPosition mirrors one core ModifyLiquidity (same tx, pool, ticks, delta, salt; core sender = PosM).
  const coreAll = allPm.filter((l) => lc(l.topics[0] as string) === lc(toEventSelector(poolManagerEvents[1] as never)));
  for (const l of f2.filter((x) => decode(positionManagerEvents as Abi, x).eventName === 'ModifyPosition')) {
    const m = decode(positionManagerEvents as Abi, l).args;
    const twin = coreAll.find((c) => c.transactionHash === l.transactionHash && lc(c.topics[1] as string) === lc(m['id'] as string));
    assert.ok(twin, 'core twin exists');
    const c = decode(poolManagerEvents as Abi, twin).args;
    assert.equal(lc(c['sender'] as string), lc(d.positionManager));
    for (const f of ['tickLower', 'tickUpper', 'liquidityDelta', 'salt']) assert.equal(c[f], m[f], f);
  }
  const mints = f2.map((l) => decode(positionManagerEvents as Abi, l)).filter((e) => e.eventName === 'Transfer' && BigInt(e.args['from'] as Address) === 0n);
  assert.ok(mints.length >= 3, 'seed positions were minted as NFTs');

  // Oracle: the devstack round + ours, decoded exactly.
  assert.equal(c3['RoundSet'], 2);
  const last = decode(mockOracleEvents as Abi, f3[f3.length - 1] as RawLog).args;
  assert.deepEqual([last['answer'], last['decimals'], last['updatedAt']], [answer, 18, updatedAt]);
  assert.equal(c1['Donate'] ?? 0, 0, 'no Donate path on the devstack (filter accepts it; not exercised)');

  console.log(JSON.stringify({ P6_GETLOGS_SPIKE: 'PASS', range: [cfg.deploymentBlock, head.toString()], poolManager: c1, positionManager: c2, oracle: c3, excludedPoolBLogs: excludedB.length, mintedNfts: mints.length }));
});
