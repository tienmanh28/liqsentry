/**
 * FB-4 / R2-04: one database may hold several chains (one ACTIVE namespace per chain id, 0002_core.sql). The API serves one
 * chain = one namespace (db.ts SYNC_SQL), so /v1/positions/:tokenId/history must read the events of THAT namespace only.
 * A second active namespace (chain 1) with the same PositionManager address and the same tokenId (ids count up from 1 on every
 * chain, and a CREATE2 PositionManager has the same address everywhere) must not add rows, duplicate rows through the
 * PositionManager join, or change ownerAtEvent.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { a20, addBlock, h32 } from '../helpers/fixtures.ts';
import { PM, POOL_MANAGER, U1, U2, ZERO, seedModify, seedTransfer, setSync } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Json } from '../helpers/api-world.ts';

const U3 = a20(0xb3);
let t: ApiWorld;
let other: number;

before(async () => {
  t = await bootWorld();
  // ns A (chain 31337, served): an extra PositionManager ModifyLiquidity on token 8 at block 6, so a history row exists whose
  // ownerAtEvent is looked up (a transfer row is its own owner)
  await seedModify(t.owner, t.w.ns, { height: 6, logIndex: 6, tx: 14 }, { delta: '42', token: 8 });
  // ns B (chain 1, also active): same PositionManager address, same token id 8, heights inside A's checkpoint
  const r = await t.owner.query<{ id: string }>(
    "INSERT INTO indexer.namespaces (chain_id, deployment_block, deployment_block_hash, manifest_digest, status) VALUES (1, 1, $1, $2, 'active') RETURNING id",
    [h32(0x9001), h32(0x9002)],
  );
  other = Number((r.rows[0] as { id: string }).id);
  for (let h = 1; h <= 6; h++) await addBlock(t.owner, other, { hash: 0x700 + h, height: h, parent: h === 1 ? 0 : 0x700 + h - 1 });
  await t.owner.query('INSERT INTO indexer.indexed_contracts (ns, role, address, start_block, code_digest) VALUES ($1,$2,$3,0,$4), ($1,$5,$6,0,$4)',
    [other, 'pool_manager', POOL_MANAGER, h32(0xd1), 'position_manager', PM]);
  await seedTransfer(t.owner, other, { height: 2, logIndex: 0, tx: 40, block: 0x702 }, { from: ZERO, to: U3, token: 8 });
  await seedModify(t.owner, other, { height: 3, logIndex: 0, tx: 41, block: 0x703 }, { delta: '31337', token: 8 });
  // B's transfer sits between A's last transfer (6, 0, 3) and A's modify (6, 0, 6): a missing ns filter in ownerAt picks it
  await seedTransfer(t.owner, other, { height: 6, logIndex: 5, tx: 42, block: 0x706 }, { from: U3, to: U1, token: 8 });
  await setSync(t.owner, other, { height: 6, hash: 0x706, rev: 1, observed: 6 });
});
after(async () => { await t?.close(); });

test('R2-04 /positions/:tokenId/history reads the served namespace only (two active chains, same PositionManager and token id)', async () => {
  const r = await t.call(`/v1/positions/8/history?${SCOPE}`);
  assert.equal(r.status, 200, JSON.stringify(r.body.error));
  const rows = r.body.data.map((e: Json) => [e.kind, e.block.number, e.block.hash, e.logIndex, e.ownerAtEvent]);
  assert.deepEqual(rows, [
    ['modify_liquidity', '6', h32(6), 6, U2],
    ['transfer', '6', h32(6), 3, U2],
    ['transfer', '6', h32(6), 1, U1],
  ], 'only namespace A events, each once, ownerAtEvent from namespace A');
  for (const e of r.body.data) {
    assert.notEqual(e.to, U3, 'no transfer of the other chain');
    assert.notEqual(e.liquidityDelta, '31337', 'no ModifyLiquidity of the other chain');
  }
});

test('R2-04 the other namespace has its own rows (the fixture really holds two chains)', async () => {
  const n = await t.owner.query('SELECT count(*)::int AS n FROM indexer.v_nft_transfers WHERE ns = $1 AND token_id = 8', [other]);
  assert.equal((n.rows[0] as { n: number }).n, 2);
  const active = await t.owner.query("SELECT count(*)::int AS n FROM indexer.namespaces WHERE status = 'active'");
  assert.equal((active.rows[0] as { n: number }).n, 2);
});
