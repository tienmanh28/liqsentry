/**
 * Drift guard: the SDK's embedded fragments and constants must match the PINNED official sources
 * and the compiled artifacts of this repository (requires `forge build` and the Permit2 build).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { toFunctionSelector, toFunctionSignature, toEventSelector, type AbiFunction } from 'viem';
import {
  Actions,
  ActionConstants,
  Commands,
  DEPRECATED_ACTIONS,
  TICK_MATH_CONSTANTS,
  erc20Abi,
  knownErrorsAbi,
  permit2Abi,
  positionManagerAbi,
  stateViewAbi,
  universalRouterAbi,
  v4QuoterAbi,
  positionManagerEventsAbi,
} from '../src/index.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function artifact(dir: string): { abi: { type: string; name?: string; inputs?: { type: string }[] }[]; methodIdentifiers: Record<string, string> } {
  const files = readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.json'));
  assert.ok(files.length > 0, `missing artifact ${dir}: run forge build first`);
  return JSON.parse(read(join(dir, files[0] as string)));
}

function assertFunctionsIn(abi: readonly { type: string }[], dir: string): void {
  const ids = new Set(Object.values(artifact(dir).methodIdentifiers).map((s) => `0x${s}`));
  for (const item of abi) {
    if (item.type !== 'function') continue;
    const sel = toFunctionSelector(item as AbiFunction);
    assert.ok(ids.has(sel), `${toFunctionSignature(item as AbiFunction)} (${sel}) not in ${dir}`);
  }
}

test('function fragments exist in the pinned compiled artifacts', () => {
  assertFunctionsIn(positionManagerAbi, 'out/PositionManager.sol');
  assertFunctionsIn(universalRouterAbi, 'out/UniversalRouter.sol');
  assertFunctionsIn(stateViewAbi, 'out/StateView.sol');
  assertFunctionsIn(permit2Abi, 'out-permit2/Permit2.sol');
  assertFunctionsIn(erc20Abi.filter((f) => f.name !== 'decimals'), 'out/WETH.sol');
  assertFunctionsIn(v4QuoterAbi, 'out/V4Quoter.sol');
});

test('every classified error selector is declared by a pinned contract or library', () => {
  const declared = new Set<string>();
  for (const dir of ['out/PositionManager.sol', 'out/UniversalRouter.sol', 'out-permit2/Permit2.sol', 'out/PoolManager.sol', 'out/Pool.sol', 'out/CustomRevert.sol', 'out/V4Router.sol', 'out/Position.sol', 'out/TickBitmap.sol', 'out/CalldataDecoder.sol']) {
    for (const item of artifact(dir).abi) {
      if (item.type === 'error' && item.name !== undefined) {
        declared.add(`${item.name}(${(item.inputs ?? []).map((i) => i.type).join(',')})`);
      }
    }
  }
  for (const e of knownErrorsAbi) {
    if (e.type !== 'error' || e.name === 'Error' || e.name === 'Panic') continue; // Solidity built-ins
    const sig = `${e.name}(${e.inputs.map((i) => i.type).join(',')})`;
    assert.ok(declared.has(sig), `error ${sig} not declared in pinned artifacts`);
  }
  void toEventSelector;
});

test('quoter errors and ERC721 events match the pinned artifacts', () => {
  const q = artifact('out/V4Quoter.sol').abi;
  const sigs = new Set(q.filter((i) => i.type === 'error').map((i) => `${i.name}(${(i.inputs ?? []).map((x) => x.type).join(',')})`));
  for (const e of v4QuoterAbi) {
    if (e.type === 'error') assert.ok(sigs.has(`${e.name}(${e.inputs.map((i) => i.type).join(',')})`), `quoter error ${e.name}`);
  }
  const posm = artifact('out/PositionManager.sol').abi;
  const events = new Set(posm.filter((i) => i.type === 'event').map((i) => `${i.name}(${(i.inputs ?? []).map((x) => x.type).join(',')})`));
  for (const e of positionManagerEventsAbi) {
    assert.ok(events.has(`${e.name}(${e.inputs.map((i) => i.type).join(',')})`), `event ${e.name}`);
  }
});

test('action and command ids match the pinned Solidity sources', () => {
  const actions = read('lib/v4-periphery/src/libraries/Actions.sol');
  const all = { ...Actions, ...DEPRECATED_ACTIONS } as Record<string, number>;
  for (const [name, value] of Object.entries(all)) {
    const m = actions.match(new RegExp(`constant ${name} = (0x[0-9a-fA-F]+);`));
    assert.ok(m, `${name} not found in Actions.sol`);
    assert.equal(Number(m[1]), value, name);
  }
  const commands = read('lib/universal-router/contracts/libraries/Commands.sol');
  assert.match(commands, new RegExp(`V4_SWAP = 0x${Commands.V4_SWAP.toString(16)};`));
  const ac = read('lib/v4-periphery/src/libraries/ActionConstants.sol');
  assert.match(ac, /OPEN_DELTA = 0;/);
  assert.match(ac, /MSG_SENDER = address\(1\);/);
  assert.match(ac, /ADDRESS_THIS = address\(2\);/);
  assert.equal(BigInt(ActionConstants.MSG_SENDER), 1n);
  assert.equal(BigInt(ActionConstants.ADDRESS_THIS), 2n);
});

test('TickMath constants match the pinned v4-core source', () => {
  const src = read('lib/v4-periphery/lib/v4-core/src/libraries/TickMath.sol');
  const body = src.slice(src.indexOf('function getSqrtPriceAtTick'), src.indexOf('function getTickAtSqrtPrice'));
  const found = [...new Set([...body.matchAll(/0x[0-9a-fA-F]{20,}/g)].map((m) => BigInt(m[0])))].filter((c) => c !== 1n << 128n);
  assert.deepEqual(found, [...TICK_MATH_CONSTANTS]);
});
