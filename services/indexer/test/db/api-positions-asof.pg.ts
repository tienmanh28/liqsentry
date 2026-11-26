/**
 * P6 FB-1 / B2-01: a /v1/positions cursor is bound to the as-of block of its first page (like every keyset route). Between two
 * pages the index moves on WITHOUT a new dataset revision (no reorg): a Transfer moves a token away from the owner, another token
 * is minted to the owner, liquidity changes. Page 2 must still be read AS OF the cursor's block: no item lost, none repeated,
 * none appearing from a later block, liquidity as of that block.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addBlock } from '../helpers/fixtures.ts';
import { U1, U2, ZERO, blockTime, seedModify, seedTransfer, setSync } from '../helpers/api-seed.ts';
import { bootWorld, SCOPE, type ApiWorld, type Json } from '../helpers/api-world.ts';

let t: ApiWorld;
before(async () => { t = await bootWorld(); });
after(async () => { await t?.close(); });
const get = (p: string) => t.call(p);
const tokens = (r: Json): string[] => r.body.data.map((e: Json) => e.tokenId);

test('/positions page 2 is read as of the cursor block: a Transfer, a mint and a liquidity change after page 1 (same revision) change nothing', async () => {
  const full = await get(`/v1/positions?owner=${U2}&${SCOPE}`);
  assert.deepEqual(tokens(full), ['8', '7'], 'as of block 6 U2 holds 8 and 7');
  const page1 = await get(`/v1/positions?owner=${U2}&limit=1&${SCOPE}`);
  assert.deepEqual(tokens(page1), ['8']);
  const cursor = page1.body.page.nextCursor as string;
  assert.ok(typeof cursor === 'string');

  // block 7, same dataset revision 3: token 7 leaves U2, token 3 (a LOWER id) is minted to U2, token 7 gets +50 liquidity
  await addBlock(t.owner, t.w.ns, { hash: 7, height: 7, parent: 6, time: blockTime(7) });
  await seedTransfer(t.owner, t.w.ns, { height: 7, logIndex: 0, tx: 20 }, { from: U2, to: U1, token: 7 });
  await seedTransfer(t.owner, t.w.ns, { height: 7, logIndex: 1, tx: 20 }, { from: ZERO, to: U2, token: 3 });
  await seedModify(t.owner, t.w.ns, { height: 7, logIndex: 2, tx: 20 }, { delta: '50', token: 7 });
  await setSync(t.owner, t.w.ns, { height: 7, rev: 3, observed: 7 });

  const page2 = await get(`/v1/positions?owner=${U2}&limit=1&cursor=${cursor}&${SCOPE}`);
  assert.equal(page2.status, 200);
  assert.deepEqual(tokens(page2), ['7'], 'token 7 was U2\'s at the cursor block: it is not lost, and token 3 (minted later) does not slip in');
  assert.deepEqual([page2.body.data[0].owner, page2.body.data[0].liquidity, page2.body.data[0].lastBlock], [U2, '600', '5'], 'owner and liquidity as of block 6');
  assert.equal(page2.body.page.nextCursor, null);
  const seen = [...tokens(page1), ...tokens(page2)];
  assert.deepEqual(seen, tokens(full), 'pages 1+2 = the full list as of the cursor block, no loss and no repeat');

  // a fresh first page reads the new checkpoint: 3 is U2's now, 7 is not
  assert.deepEqual(tokens(await get(`/v1/positions?owner=${U2}&${SCOPE}`)), ['8', '3']);
  assert.deepEqual(tokens(await get(`/v1/positions?owner=${U1}&${SCOPE}`)), ['7']);
  assert.equal((await get(`/v1/positions?owner=${U1}&${SCOPE}`)).body.data[0].liquidity, '650');
});

test('/positions first page ignores rows above the checkpoint (indexed block not yet behind the checkpoint)', async () => {
  // block 8 is written but the checkpoint stays at 7: what the first page shows must stop at 7, like the event routes
  await addBlock(t.owner, t.w.ns, { hash: 8, height: 8, parent: 7, time: blockTime(8) });
  await seedTransfer(t.owner, t.w.ns, { height: 8, logIndex: 0, tx: 21 }, { from: U2, to: U1, token: 8 });
  const r = await get(`/v1/positions?owner=${U2}&${SCOPE}`);
  assert.deepEqual(tokens(r), ['8', '3'], 'the transfer at block 8 is above the checkpoint (7): not served yet');
});

test('R-13 /positions/:tokenId and its history read as of the checkpoint, like the list (rows above it are not served)', async () => {
  // State left by the tests above: checkpoint 7; block 8 is stored but above it, with token 8 moving U2 -> U1.
  // Add above the checkpoint as well: +77 liquidity on token 8, and a token (11) that exists only at block 8.
  await seedModify(t.owner, t.w.ns, { height: 8, logIndex: 1, tx: 21 }, { delta: '77', token: 8 });
  await seedTransfer(t.owner, t.w.ns, { height: 8, logIndex: 2, tx: 21 }, { from: ZERO, to: U1, token: 11 });

  const list = await get(`/v1/positions?owner=${U2}&${SCOPE}`);
  const inList = list.body.data.find((e: Json) => e.tokenId === '8');
  const detail = await get(`/v1/positions/8?${SCOPE}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(
    [detail.body.data.owner, detail.body.data.liquidity, detail.body.data.lastBlock],
    [U2, inList.liquidity, inList.lastBlock],
    'the detail of token 8 is the list row as of the checkpoint (owner U2), not the transfer / liquidity at block 8',
  );
  assert.ok(Number(detail.body.data.lastBlock) <= 7, 'lastBlock never above the checkpoint');

  for (const p of [`/v1/positions/11?${SCOPE}`, `/v1/positions/11/history?${SCOPE}`]) {
    const r = await get(p);
    assert.notEqual(r.status, 200, `${p}: token 11 exists only above the checkpoint`);
    assert.ok(['NOT_FOUND', 'INDEX_INCOMPLETE'].includes(r.body.error?.code), `${p}: ${JSON.stringify(r.body.error)}`);
  }
  const hist = await get(`/v1/positions/8/history?${SCOPE}`);
  assert.equal(hist.status, 200);
  assert.ok(hist.body.data.every((e: Json) => Number(e.block.number) <= 7), 'history stops at the checkpoint');
});
