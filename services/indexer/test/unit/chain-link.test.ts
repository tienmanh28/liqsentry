import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLink, findCommonAncestor, type Header } from '../../src/sync/chain-link.ts';

const h = (n: bigint, tag: string, parentTag: string): Header => ({ number: n, hash: `0x${tag}`, parentHash: `0x${parentTag}` });

test('checkLink: same hash and a child pointing at it => linked', () => {
  assert.deepEqual(checkLink(h(5n, 'a5', 'a4'), h(5n, 'A5', 'a4'), h(6n, 'a6', 'A5')), { kind: 'linked' });
});

test('checkLink: stored height now has another hash => reorg hash-changed', () => {
  assert.deepEqual(checkLink(h(5n, 'a5', 'a4'), h(5n, 'b5', 'a4')), { kind: 'reorg', reason: 'hash-changed' });
});

test('checkLink: next block does not point at the stored hash => reorg parent-mismatch', () => {
  assert.deepEqual(checkLink(h(5n, 'a5', 'a4'), h(5n, 'a5', 'a4'), h(6n, 'b6', 'b5')), { kind: 'reorg', reason: 'parent-mismatch' });
});

test('checkLink: RPC head below stored height => head-behind', () => {
  assert.deepEqual(checkLink(h(5n, 'a5', 'a4'), undefined), { kind: 'head-behind' });
});

test('checkLink: rejects mismatched heights instead of guessing', () => {
  assert.throws(() => checkLink(h(5n, 'a5', 'a4'), h(4n, 'a4', 'a3')));
  assert.throws(() => checkLink(h(5n, 'a5', 'a4'), h(5n, 'a5', 'a4'), h(7n, 'a7', 'a6')));
});

const storedChain = (tags: string[]) => new Map(tags.map((t, i) => [BigInt(i), h(BigInt(i), t, i ? (tags[i - 1] as string) : '00')]));

test('findCommonAncestor: finds the fork point inside the window', async () => {
  const mine = storedChain(['g', 'a1', 'a2', 'a3', 'a4']);
  const rpc = storedChain(['g', 'a1', 'b2', 'b3', 'b4', 'b5']);
  const anc = await findCommonAncestor(mine, 4n, 64n, async (n) => rpc.get(n));
  assert.equal(anc?.number, 1n);
});

test('findCommonAncestor: no ancestor inside the window => undefined (RESYNC_REQUIRED)', async () => {
  const mine = storedChain(['g', 'a1', 'a2', 'a3', 'a4']);
  const rpc = storedChain(['g', 'b1', 'b2', 'b3', 'b4']);
  assert.equal(await findCommonAncestor(mine, 4n, 2n, async (n) => rpc.get(n)), undefined);
  assert.equal((await findCommonAncestor(mine, 4n, 4n, async (n) => rpc.get(n)))?.number, 0n);
});
