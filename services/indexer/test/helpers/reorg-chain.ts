/**
 * Chain manipulation + "does the database equal the node" checks for the reorg tests. Events used to tell branches
 * apart are oracle rounds (watched by the indexer): every old-branch event must vanish from the read model after a
 * reorg, every new-branch event must appear. `anvil_reorg` is always called with exactly ONE replacement transaction.
 */
import assert from 'node:assert/strict';
import { encodeFunctionData, type Address, type Hex } from 'viem';
import { foundry } from 'viem/chains';
import { oracleAdminAbi } from '../../../../apps/web/scripts/devstack-guard.ts';
import { walletCall } from '../../../../packages/sdk/test/anvil-harness.ts';
import type { Env } from './ingest-env.ts';
import type { TestDb } from './db-fixture.ts';

export const nodeOf = (e: Env) => e.stack.node;
const oracleOf = (e: Env) => e.cfg.oracles[0] as Address;
const hexN = (n: bigint | number) => `0x${n.toString(16)}`;
export const head = (e: Env) => nodeOf(e).client.getBlockNumber({ cacheTime: 0 }); // viem caches the height for 4 s otherwise
export const hashAt = async (e: Env, n: bigint) => (await nodeOf(e).client.getBlock({ blockNumber: n })).hash as string;

export async function mine(e: Env, n: number): Promise<void> {
  if (n > 0) await nodeOf(e).client.request({ method: 'anvil_mine', params: [hexN(n)] } as never);
}

/** One block that carries one oracle round (an event the indexer keeps). */
export async function oracleRound(e: Env, answer: bigint): Promise<void> {
  const n = nodeOf(e);
  await walletCall(n, `oracle round ${answer}`, () =>
    n.wallet.writeContract({ address: oracleOf(e), abi: oracleAdminAbi, functionName: 'setRound', args: [answer, 18, BigInt(Math.floor(Date.now() / 1000))], account: n.accounts.deployer, chain: foundry }),
  );
}

/** Make sure at least `blocks` blocks sit above the deployment block, so a reorg of that depth stays above it. */
export async function ensureHeight(e: Env, blocks: number): Promise<void> {
  const have = Number((await head(e)) - e.dep);
  await mine(e, Math.max(0, blocks - have));
}

/** The last `depth` blocks: empty ones, then up to 3 blocks carrying one oracle round each (ends at the tip). */
export async function tailWithEvents(e: Env, depth: number, base: bigint): Promise<void> {
  const events = Math.min(depth, 3);
  await mine(e, depth - events);
  for (let i = 0; i < events; i++) await oracleRound(e, base + BigInt(i));
}

/** anvil_reorg(depth) whose first replacement block carries ONE oracle round (a different event than the old branch). */
export async function reorg(e: Env, depth: number, answer: bigint): Promise<void> {
  const n = nodeOf(e);
  // explicit gas: the node's estimate was made on the OLD branch's storage and can be too low on the new one (silent revert, no event)
  // updatedAt must not lie in the future of the replacement block: use the fork point's own timestamp
  const forkTime = (await n.client.getBlock({ blockNumber: (await head(e)) - BigInt(depth) })).timestamp;
  const data = encodeFunctionData({ abi: oracleAdminAbi, functionName: 'setRound', args: [answer, 18, forkTime] });
  await n.client.request({ method: 'anvil_reorg', params: [depth, [[{ from: n.accounts.deployer, to: oracleOf(e), data, gas: '0x30d40' }, 0]]] } as never);
}

export const snapshot = async (e: Env): Promise<Hex> => (await nodeOf(e).client.request({ method: 'evm_snapshot' } as never)) as Hex;
export const revert = async (e: Env, id: Hex): Promise<void> => { assert.equal(await nodeOf(e).client.request({ method: 'evm_revert', params: [id] } as never), true); };

/**
 * The database equals the node: canonical blocks are exactly deployment..checkpoint with the node's hashes, one per
 * height, the checkpoint is the last of them, and the oracle rounds the read model shows (view) are exactly the node's
 * oracle logs of that range - no more (an orphan), no less, none twice.
 */
export async function assertMatchesNode(e: Env, db: TestDb, opts: { atHead?: boolean } = {}): Promise<{ height: bigint; revision: bigint }> {
  const sync = (await e.q(db, "SELECT indexed_height::text AS h, indexed_hash AS hash, dataset_revision::text AS rev FROM indexer.sync_state WHERE ns = (SELECT id FROM indexer.namespaces WHERE status = 'active')"))[0] as { h: string; hash: string; rev: string };
  const cp = BigInt(sync.h);
  const nodeHead = await head(e);
  if (opts.atHead !== false) assert.equal(cp, nodeHead, 'the checkpoint is at the node head');
  const canon = await e.q(db, "SELECT height::text AS h, hash FROM indexer.blocks WHERE canonical AND ns = (SELECT id FROM indexer.namespaces WHERE status = 'active') ORDER BY height");
  assert.equal(canon.length, Number(cp - e.dep) + 1, 'one canonical block per height, none missing');
  for (const [i, r] of canon.entries()) {
    assert.equal(r['h'], (e.dep + BigInt(i)).toString());
    assert.equal(r['hash'], await hashAt(e, e.dep + BigInt(i)), `canonical block ${r['h']} is the node's block`);
  }
  assert.equal(sync.hash, await hashAt(e, cp));
  const logs = await nodeOf(e).client.getLogs({ address: e.cfg.oracles as Address[], fromBlock: e.dep, toBlock: cp });
  const want = logs.map((l) => `${l.blockHash}:${l.logIndex}`).sort();
  const got = (await e.q(db, 'SELECT block_hash, log_index FROM indexer.v_oracle_rounds')).map((r) => `${r['block_hash']}:${r['log_index']}`).sort();
  assert.deepEqual(got, want, 'oracle rounds in the read model == the node\'s, each exactly once');
  return { height: cp, revision: BigInt(sync.rev) };
}

export const reorgLog = (e: Env, db: TestDb) => e.q(db, 'SELECT revision_after::int AS rev, depth::int AS depth, ancestor_height::text AS ah, old_hash, new_hash FROM indexer.reorg_log ORDER BY revision_after');
export const orphans = (e: Env, db: TestDb) => e.num(db, 'SELECT count(*) AS n FROM indexer.blocks WHERE NOT canonical');
export const reorgReasons = async (e: Env, db: TestDb) => (await e.q(db, 'SELECT revision_after::int AS rev, reason, depth::int AS depth, new_hash FROM indexer.reorg_log ORDER BY revision_after'));
