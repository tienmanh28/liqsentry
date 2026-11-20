/**
 * P6 G1 point 1: can a reorg be simulated on a local Anvil and detected through parentHash/hash
 * checks, repeatably? Two methods on an OWN node (chain 31337):
 *   A. evm_snapshot -> branch A -> evm_revert -> a different, longer branch B (same heights, new hashes)
 *   B. anvil_reorg(depth, [[tx, 0]]) (Anvil-native: replaces the last `depth` blocks). The replacement
 *      MUST carry a transaction: with an empty list Anvil sometimes rebuilds a byte-identical block
 *      (same hash, i.e. no reorg at all; 2 of 20 in the G1 probe), see reorgWithTx.
 * Each method runs ROUNDS times with depths 1..6 (all inside W = 64). Prints one JSON summary line.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Address, Hex } from 'viem';
import { checkLink, findCommonAncestor, type Header } from '../../src/sync/chain-link.ts';
import { headNumber, headerAt, mineTransfer, rpc, startBareAnvil, type BareNode } from '../helpers/anvil.ts';

const ROUNDS = Number(process.env['P6_REORG_ROUNDS'] ?? '12');
const W = 64n; // Owner QĐ-4: Anvil W = 64
let node: BareNode;
const stored = new Map<bigint, Header>(); // what an indexer would have committed
const stats = { snapshotRevert: { rounds: 0, detected: 0, ancestorOk: 0, orphanTxGone: 0 }, anvilReorg: { rounds: 0, detected: 0, ancestorOk: 0 } };

async function indexUpToHead(): Promise<bigint> {
  const head = await headNumber(node);
  for (let n = 0n; n <= head; n++) stored.set(n, (await headerAt(node, n)) as Header);
  for (const k of [...stored.keys()]) if (k > head) stored.delete(k);
  return head;
}

/** anvil_reorg whose first replacement block carries a unique transfer, so its hash must change. */
async function reorgWithTx(depth: number, salt: number): Promise<void> {
  const [from, to] = node.accounts as [Address, Address];
  await rpc(node, 'anvil_reorg', [depth, [[{ from, to, value: `0x${(7000 + salt).toString(16)}` }, 0]]]);
}

before(async () => {
  node = await startBareAnvil(19100);
  await rpc(node, 'anvil_mine', ['0x3']);
});
after(() => node?.stop());

test(`method A: snapshot/revert + different branch is detected and the fork point found (${ROUNDS} rounds)`, async () => {
  const [, alice, bob] = node.accounts as [Address, Address, Address];
  for (let i = 0; i < ROUNDS; i++) {
    const depth = 1 + (i % 6);
    const base = await indexUpToHead();
    const snap = await rpc<Hex>(node, 'evm_snapshot');
    const orphanTxs: Hex[] = [];
    for (let k = 0; k < depth; k++) orphanTxs.push(await mineTransfer(node, BigInt(1000 + i * 10 + k), alice));
    const tip = await indexUpToHead();
    assert.equal(tip, base + BigInt(depth));
    assert.equal(await rpc<boolean>(node, 'evm_revert', [snap]), true);
    assert.equal(await headNumber(node), base, 'revert returned to the snapshot height');
    for (let k = 0; k <= depth; k++) await mineTransfer(node, BigInt(5000 + i * 10 + k), bob); // longer branch
    stats.snapshotRevert.rounds++;

    const tipHeader = stored.get(tip) as Header;
    const verdict = checkLink(tipHeader, await headerAt(node, tip), undefined);
    assert.deepEqual(verdict, { kind: 'reorg', reason: 'hash-changed' }, `round ${i}`);
    stats.snapshotRevert.detected++;
    // The first new block still links to the fork point; the first replaced one does not link to the old child.
    const firstNew = (await headerAt(node, base + 1n)) as Header;
    assert.equal(firstNew.parentHash, (stored.get(base) as Header).hash);
    assert.deepEqual(checkLink(stored.get(base + 1n) as Header, firstNew), { kind: 'reorg', reason: 'hash-changed' });
    const anc = await findCommonAncestor(stored, tip, W, (n) => headerAt(node, n));
    assert.equal(anc?.number, base, `round ${i}: common ancestor`);
    stats.snapshotRevert.ancestorOk++;
    const gone = await Promise.all(orphanTxs.map((h) => rpc<unknown>(node, 'eth_getTransactionReceipt', [h])));
    assert.ok(gone.every((r) => r === null), 'orphaned branch transactions have no receipt');
    stats.snapshotRevert.orphanTxGone++;
  }
});

test(`method B: anvil_reorg(depth, [tx]) is detected and the fork point found (${ROUNDS} rounds)`, async () => {
  for (let i = 0; i < ROUNDS; i++) {
    const depth = 1 + (i % 6);
    await rpc(node, 'anvil_mine', [`0x${(depth + 1).toString(16)}`]);
    const tip = await indexUpToHead();
    await reorgWithTx(depth, i);
    assert.equal(await headNumber(node), tip, 'anvil_reorg keeps the height');
    stats.anvilReorg.rounds++;
    const atTip = await headerAt(node, tip);
    const next = await (async () => {
      await rpc(node, 'anvil_mine', ['0x1']);
      return headerAt(node, tip + 1n);
    })();
    // The stored tip is replaced; the new child does not point at it either.
    assert.deepEqual(checkLink(stored.get(tip) as Header, atTip), { kind: 'reorg', reason: 'hash-changed' }, `round ${i}`);
    assert.notEqual(next?.parentHash, (stored.get(tip) as Header).hash);
    stats.anvilReorg.detected++;
    const anc = await findCommonAncestor(stored, tip, W, (n) => headerAt(node, n));
    assert.equal(anc?.number, tip - BigInt(depth), `round ${i}: common ancestor`);
    stats.anvilReorg.ancestorOk++;
  }
});

test('head behind the stored tip (revert without new blocks) => head-behind, not linked', async () => {
  const base = await indexUpToHead();
  const snap = await rpc<Hex>(node, 'evm_snapshot');
  await rpc(node, 'anvil_mine', ['0x3']);
  const tip = await indexUpToHead();
  await rpc(node, 'evm_revert', [snap]);
  assert.equal(await headNumber(node), base);
  assert.deepEqual(checkLink(stored.get(tip) as Header, await headerAt(node, tip)), { kind: 'head-behind' });
});

test('deep reorg beyond W has no common ancestor in the window (=> RESYNC_REQUIRED)', async () => {
  await rpc(node, 'anvil_mine', ['0x10']);
  const tip = await indexUpToHead();
  await reorgWithTx(12, 999);
  assert.equal(await findCommonAncestor(stored, tip, 8n, (n) => headerAt(node, n)), undefined, 'window 8 < depth 12');
  assert.equal((await findCommonAncestor(stored, tip, 64n, (n) => headerAt(node, n)))?.number, tip - 12n);
  console.log(JSON.stringify({ P6_REORG_SPIKE: 'PASS', rounds: ROUNDS, ...stats }));
});
