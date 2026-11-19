import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAddress, zeroAddress, type Address, type Hex } from 'viem';
import {
  LiqSentryError,
  PositionEventIndex,
  formatRatio,
  getPositionsByOwner,
  invert,
  knownOperators,
  price0In1,
  priceOf,
  rangeStatus,
  readPosition,
  type IndexClient,
  type IndexedLog,
} from '../src/index.ts';
import { A, B, C, deployment, throwsCode } from './helpers.ts';

// ------------------------------------------------------------------ prices / ranges

test('price0In1 is an exact ratio; golden prices match an independent Python computation', () => {
  const weth0 = price0In1(4339505179874779489431521n, 18, 6);
  assert.equal(formatRatio(weth0, 6), '2999.999999');
  assert.equal(formatRatio(invert(weth0), 6), '0.000333');
  const weth1 = price0In1(1446501726624926496477173928747177n, 6, 18);
  assert.equal(formatRatio(weth1, 6), '0.000333');
  assert.equal(formatRatio(invert(weth1), 6), '3000.000000');
  assert.equal(formatRatio({ numerator: 7n, denominator: 2n }, 0), '3');
  throwsCode(() => price0In1(0n, 18, 6), 'INVALID_POOL');
  throwsCode(() => price0In1(1n, 18, -1), 'INVALID_INPUT');
});

test('priceOf handles currency ordering and requires both decimals', () => {
  const a = getAddress(A);
  const b = getAddress(B);
  const state = { sqrtPriceX96: 1n << 96n, poolKey: { currency0: a, currency1: b, fee: 3000, tickSpacing: 60, hooks: zeroAddress } };
  assert.equal(formatRatio(priceOf(state, a, { [a]: 18, [b]: 6 }), 2), '1000000000000.00');
  assert.equal(formatRatio(priceOf(state, b, { [a]: 18, [b]: 6 }), 12), '0.000000000001');
  throwsCode(() => priceOf(state, a, { [a]: 18 }), 'MISSING_REQUIRED_DATA');
  throwsCode(() => priceOf(state, getAddress(C), { [a]: 18, [b]: 6 }), 'INVALID_POOL');
});

test('range status uses the stored tick with lower <= tick < upper', () => {
  const base = { tickLower: -60, tickUpper: 60, liquidity: 1n, initialized: true };
  assert.equal(rangeStatus({ ...base, tick: -60 }), 'IN_RANGE');
  assert.equal(rangeStatus({ ...base, tick: 59 }), 'IN_RANGE');
  assert.equal(rangeStatus({ ...base, tick: 60 }), 'ABOVE_RANGE'); // upward landing on the upper bound
  assert.equal(rangeStatus({ ...base, tick: -61 }), 'BELOW_RANGE'); // downward landing on lower: tick = lower-1
  assert.equal(rangeStatus({ ...base, tick: 0, liquidity: 0n }), 'CLOSED');
  assert.equal(rangeStatus({ ...base, tick: 0, initialized: false }), 'UNKNOWN');
});

// ------------------------------------------------------------------ fake chain for the index

type Chain = {
  chainId: number;
  head: bigint;
  hashes: Map<bigint, Hex>;
  logs: IndexedLog[];
  owners: Map<bigint, Address>;
  operators: Set<string>;
  failRange?: bigint;
  calls: { from: bigint; to: bigint }[];
  headArgs?: unknown[];
};

const h = (n: bigint, salt = 'a'): Hex => `0x${salt.repeat(2)}${n.toString(16).padStart(62, '0')}` as Hex;

function fakeClient(c: Chain): IndexClient {
  const client = {
    getChainId: async () => c.chainId,
    getBlockNumber: async (args?: unknown) => {
      (c.headArgs ??= []).push(args);
      return c.head;
    },
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ hash: c.hashes.get(blockNumber) ?? h(blockNumber), number: blockNumber }),
    getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      c.calls.push({ from: fromBlock, to: toBlock });
      if (c.failRange !== undefined && fromBlock <= c.failRange && c.failRange <= toBlock) throw new Error('RPC: range too large');
      return c.logs
        .filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock)
        .map((l) => ({
          blockNumber: l.blockNumber,
          blockHash: l.blockHash,
          logIndex: l.logIndex,
          transactionHash: l.transactionHash,
          eventName: l.kind,
          args:
            l.kind === 'Transfer'
              ? { from: l.from, to: l.to, id: l.tokenId }
              : l.kind === 'Approval'
                ? { owner: l.owner, spender: l.spender, id: l.tokenId }
                : { owner: l.owner, operator: l.operator, approved: l.approved },
        }));
    },
    readContract: async ({ functionName, args }: { functionName: string; args: readonly unknown[] }) => {
      if (functionName === 'ownerOf') {
        const o = c.owners.get(args[0] as bigint);
        if (o === undefined) throw new Error('NOT_MINTED');
        return o;
      }
      if (functionName === 'isApprovedForAll') return c.operators.has(`${args[0]}:${args[1]}`);
      throw new Error(`unexpected read ${functionName}`);
    },
  };
  return client as unknown as IndexClient;
}

const alice = getAddress('0x00000000000000000000000000000000000a11ce');
const bob = getAddress('0x0000000000000000000000000000000000000b0b');
const carol = getAddress('0x000000000000000000000000000000000000ca01');

function tr(block: bigint, idx: number, from: Address, to: Address, id: bigint, salt = 'a'): IndexedLog {
  return { kind: 'Transfer', from, to, tokenId: id, blockNumber: block, blockHash: h(block, salt), logIndex: idx, transactionHash: h(block * 100n + BigInt(idx)) };
}
function op(block: bigint, idx: number, owner: Address, operator: Address, approved: boolean): IndexedLog {
  return { kind: 'ApprovalForAll', owner, operator, approved, blockNumber: block, blockHash: h(block), logIndex: idx, transactionHash: h(block * 100n + BigInt(idx)) };
}

function scenario(): Chain {
  return {
    chainId: deployment.chainId,
    head: 20n,
    hashes: new Map(),
    calls: [],
    logs: [
      tr(3n, 0, zeroAddress, alice, 1n), // mint #1 to Alice
      tr(4n, 0, zeroAddress, alice, 2n), // mint #2 to Alice
      tr(6n, 1, alice, bob, 1n), // A -> B
      { kind: 'Approval', owner: bob, spender: carol, tokenId: 1n, blockNumber: 7n, blockHash: h(7n), logIndex: 0, transactionHash: h(700n) },
      op(8n, 0, bob, carol, true),
      tr(9n, 0, bob, alice, 1n), // B -> A (approval cleared, Bob's operator grant stays with Bob)
      op(10n, 0, bob, carol, false), // revoke
      op(11n, 0, alice, carol, true),
      tr(12n, 0, alice, zeroAddress, 2n), // burn #2
    ],
    owners: new Map([[1n, alice]]),
    operators: new Set([`${alice}:${carol}`]),
  };
}

test('index: mint/transfer/back/burn → candidates confirmed by ownerOf; history kept', async () => {
  const c = scenario();
  const client = fakeClient(c);
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true, maxBlockRange: 5n });
  const r = await idx.sync(client);
  assert.equal(r.applied, 9);
  assert.deepEqual(c.calls, [{ from: 0n, to: 4n }, { from: 5n, to: 9n }, { from: 10n, to: 14n }, { from: 15n, to: 19n }, { from: 20n, to: 20n }]);
  const a = await getPositionsByOwner(client, deployment, idx, alice);
  assert.deepEqual(a.tokenIds, [1n]);
  assert.deepEqual(a.stale, []);
  assert.equal(a.complete, true);
  const b = await getPositionsByOwner(client, deployment, idx, bob);
  assert.deepEqual(b.tokenIds, [], 'historical owner Bob is not reported as current owner');
  assert.deepEqual(idx.history(1n).map((x) => x.to), [alice, bob, alice]);
  assert.deepEqual(idx.previousOwners(1n), [alice, bob]);
  const opsBob = await knownOperators(client, deployment, idx, bob, 20n);
  assert.deepEqual([opsBob.activeKnownOperators, opsBob.revokedKnownOperators], [[], [carol]]);
  const opsAlice = await knownOperators(client, deployment, idx, alice, 20n);
  assert.deepEqual(opsAlice.activeKnownOperators, [carol]);
});

test('index: head reads bypass the viem block-number cache (regression)', async () => {
  const c = scenario();
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true });
  await idx.sync(fakeClient(c));
  await idx.sync(fakeClient(c));
  await getPositionsByOwner(fakeClient(c), deployment, idx, alice);
  assert.ok((c.headArgs ?? []).length >= 3);
  for (const a of c.headArgs ?? []) assert.deepEqual(a, { cacheTime: 0 });
});

test('index: stale candidate when the chain moved past the indexed history', async () => {
  const c = scenario();
  const client = fakeClient(c);
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true });
  await idx.sync(client, { toBlock: 20n });
  c.owners.set(1n, bob); // transferred at block 21, not yet indexed
  c.head = 21n;
  const a = await getPositionsByOwner(client, deployment, idx, alice);
  assert.deepEqual([a.tokenIds, a.stale, a.complete], [[], [1n], false]);
});

test('index: duplicates and out-of-order input are idempotent and deterministic', () => {
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true });
  const logs = scenario().logs;
  assert.equal(idx.apply([...logs].reverse()), logs.length);
  assert.equal(idx.apply(logs), 0, 'second application adds nothing');
  assert.deepEqual(idx.candidatesFor(alice), [1n]);
});

test('index: interrupted sync resumes without gaps; snapshot/restore round-trips', async () => {
  const c = scenario();
  c.failRange = 9n;
  const client = fakeClient(c);
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true, maxBlockRange: 5n });
  await assert.rejects(idx.sync(client), (e) => e instanceof LiqSentryError && e.code === 'MISSING_REQUIRED_DATA');
  assert.equal(idx.coverage().toBlock, 4n, 'cursor kept at the last completed page');
  delete c.failRange;
  await idx.sync(client);
  assert.equal(idx.coverage().toBlock, 20n);
  assert.deepEqual(idx.candidatesFor(alice), [1n]);
  const restored = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true, maxBlockRange: 5n });
  restored.restore(JSON.parse(JSON.stringify(idx.snapshot())));
  assert.deepEqual(restored.candidatesFor(alice), [1n]);
  assert.deepEqual(restored.history(1n), idx.history(1n));
  const other = new PositionEventIndex({ deployment: { ...deployment, chainId: 1 }, startBlock: 0n, fromDeployment: true });
  throwsCode(() => other.restore(idx.snapshot()), 'INVALID_INPUT');
});

test('index: SIMULATED reorg / node reset invalidates the cursor and rebuilds', async () => {
  const c = scenario();
  const client = fakeClient(c);
  const idx = new PositionEventIndex({ deployment, startBlock: 0n, fromDeployment: true });
  await idx.sync(client);
  // Replace history from block 9 on: block 9 now transfers #1 to Carol, different hashes.
  c.logs = c.logs.filter((l) => l.blockNumber < 9n);
  c.logs.push(tr(9n, 0, bob, carol, 1n, 'b'));
  for (let n = 9n; n <= 20n; n++) c.hashes.set(n, h(n, 'b'));
  c.owners.set(1n, carol);
  const r = await idx.sync(client);
  assert.equal(r.reset, true);
  assert.equal(idx.resets, 1);
  assert.deepEqual(idx.candidatesFor(carol), [1n]);
  // #1 moved to Carol; #2's burn (old block 12) is no longer canonical, so #2 is Alice's candidate again.
  assert.deepEqual(idx.candidatesFor(alice), [2n]);
  // Node reset to a shorter chain: cursor above head also triggers a rebuild.
  c.head = 5n;
  c.logs = c.logs.filter((l) => l.blockNumber <= 5n);
  assert.equal((await idx.sync(client)).reset, true);
});

test('index: wrong chain and foreign PositionManager are refused; incomplete coverage is reported', async () => {
  const c = scenario();
  const idx = new PositionEventIndex({ deployment, startBlock: 5n, fromDeployment: false });
  await assert.rejects(idx.sync(fakeClient({ ...c, chainId: 1 })), (e) => e instanceof LiqSentryError && e.code === 'WRONG_CHAIN');
  await idx.sync(fakeClient(c));
  const a = await getPositionsByOwner(fakeClient(c), deployment, idx, alice);
  assert.equal(a.complete, false, 'scan did not start at the PositionManager deployment');
  await assert.rejects(
    getPositionsByOwner(fakeClient(c), { ...deployment, positionManager: getAddress(C) }, idx, alice),
    (e) => e instanceof LiqSentryError && e.code === 'INVALID_INPUT',
  );
});

test('readPosition: missing position and RPC failures surface as typed errors', async () => {
  const client = {
    getChainId: async () => deployment.chainId,
    getBlock: async () => ({ number: 1n, hash: h(1n), timestamp: 1n }),
    readContract: async () => {
      const e = new Error('execution reverted') as Error & { data: Hex };
      e.data = '0x08c379a00000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000a4e4f545f4d494e54454400000000000000000000000000000000000000000000';
      throw e;
    },
  } as unknown as IndexClient;
  await assert.rejects(readPosition(client, deployment, 99n), (e) => e instanceof LiqSentryError && e.code === 'POSITION_NOT_FOUND');
  const down = { ...client, readContract: async () => { throw new Error('connect ECONNREFUSED'); } } as unknown as IndexClient;
  await assert.rejects(readPosition(down, deployment, 1n), (e) => e instanceof LiqSentryError && e.code === 'MISSING_REQUIRED_DATA');
  const wrong = { ...client, getChainId: async () => 1 } as unknown as IndexClient;
  await assert.rejects(readPosition(wrong, deployment, 1n), (e) => e instanceof LiqSentryError && e.code === 'WRONG_CHAIN');
});
