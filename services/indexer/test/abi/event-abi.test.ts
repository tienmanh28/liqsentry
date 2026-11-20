/**
 * QĐ-5 drift guard: the committed event ABI must equal what the generator produces from the
 * CURRENT compiled artifacts, and every event must keep the exact signature the indexer's
 * filters assume (topic0 + which inputs are indexed). Run after a forge build (out/ present).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { toEventSelector, toEventSignature, type AbiEvent } from 'viem';
import { mockOracleEvents, poolManagerEvents, positionManagerEvents } from '../../src/chain/event-abi.generated.ts';
import { renderGeneratedModule } from '../../src/chain/event-sources.ts';

test('committed event-abi.generated.ts equals the generator output from out/ artifacts', () => {
  const committed = readFileSync(join(import.meta.dirname, '..', '..', 'src', 'chain', 'event-abi.generated.ts'), 'utf8');
  assert.equal(committed, renderGeneratedModule(), 'ABI drift: run `npm run gen:abi` and review the diff');
});

// Independent expectation, written from IPoolManager / IPositionManager / MockPriceOracleAdapter
// sources (not from the artifact): signature + indexed flags the getLogs filters rely on.
const EXPECTED: Record<string, { sig: string; indexed: boolean[] }> = {
  Initialize: { sig: 'Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)', indexed: [true, true, true, false, false, false, false, false] },
  ModifyLiquidity: { sig: 'ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)', indexed: [true, true, false, false, false, false] },
  Swap: { sig: 'Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)', indexed: [true, true, false, false, false, false, false, false] },
  Donate: { sig: 'Donate(bytes32,address,uint256,uint256)', indexed: [true, true, false, false] },
  Transfer: { sig: 'Transfer(address,address,uint256)', indexed: [true, true, true] },
  ModifyPosition: { sig: 'ModifyPosition(bytes32,address,int24,int24,int256,bytes32)', indexed: [true, true, false, false, false, false] },
  RoundSet: { sig: 'RoundSet(int256,uint8,uint256)', indexed: [false, false, false] },
};

test('every indexed event keeps its expected signature and indexed layout', () => {
  const all = [...poolManagerEvents, ...positionManagerEvents, ...mockOracleEvents] as readonly AbiEvent[];
  assert.equal(all.length, Object.keys(EXPECTED).length);
  for (const ev of all) {
    const want = EXPECTED[ev.name];
    assert.ok(want, `unexpected event ${ev.name}`);
    assert.equal(toEventSignature(ev).replace(/\s/g, ''), want.sig, ev.name);
    assert.deepEqual(ev.inputs.map((i) => i.indexed === true), want.indexed, `${ev.name} indexed flags`);
    assert.equal(toEventSelector(ev), toEventSelector(want.sig), `${ev.name} topic0`);
  }
});

test('topic1 is the PoolId for every PoolManager event (manifest poolId filter is valid)', () => {
  for (const ev of poolManagerEvents) {
    const first = ev.inputs[0];
    assert.equal(first?.indexed, true, ev.name);
    assert.equal(first?.type, 'bytes32', ev.name);
    assert.equal(first?.internalType, 'PoolId', ev.name);
  }
});
