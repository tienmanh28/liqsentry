/** P6 G6: the Lab must be repeatable, and must report FAIL when the world or the expectation is wrong (mutation). Real Anvil. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { stripVolatile, type ScenarioResult } from '../../lab/evidence.ts';
import type { Scenario } from '../../lab/kit.ts';
import { runLab, runScenario } from '../../lab/run.ts';
import { ALL } from '../../lab/scenarios.ts';
import { startWorld, type World } from '../../lab/world.ts';

let w: World;
before(async () => {
  w = await startWorld(19800);
});
after(() => w?.stop());
const byId = (id: string): Scenario => ALL.find((s) => s.id === id) ?? assert.fail(id);
const verdict = async (world: World, s: Scenario): Promise<ScenarioResult> => runScenario(world, s);

test('two runs of the whole Lab on the same chain are identical once run-specific fields are blanked', async () => {
  const meta = { commit: 'x', command: 'x', tools: {} };
  const a = await runLab(w, ALL, meta);
  const b = await runLab(w, ALL, meta);
  assert.equal(a.summary.verdict, 'PASS');
  assert.deepEqual(stripVolatile(a), stripVolatile(b));
});

test('the Lab leaves the chain as it found it: the pool price is the same after a whole run', async () => {
  const before = await w.spot18();
  await runLab(w, ALL, { commit: 'x', command: 'x', tools: {} });
  assert.equal(await w.spot18(), before);
});

test('MUTANT world: the oracle is never moved -> the blocked-swap and improving scenarios report FAIL', async () => {
  const noMove = { ...w, setOracle: async () => ({ answer: await w.spot18(), updatedAt: await w.now(), block: 0 }) } as World;
  for (const id of ['L02', 'L04', 'L07']) assert.equal((await verdict(noMove, byId(id))).verdict, 'FAIL', id);
});

test('MUTANT world: reverts are hidden (every swap reports success) -> L02, L03 and L11 report FAIL', async () => {
  const hide = { ...w, swap: async (...a: Parameters<World['swap']>) => ({ ...(await w.swap(...a)), status: 'success' as const, callError: null }) } as World;
  for (const id of ['L02', 'L03', 'L11']) assert.equal((await verdict(hide, byId(id))).verdict, 'FAIL', id);
});

test('MUTANT world: the fee read from the chain is wrong (always 3000) -> L01, L04, L06 report FAIL', async () => {
  const wrongFee = { ...w, swap: async (...a: Parameters<World['swap']>) => { const s = await w.swap(...a); return s.fee === null ? s : { ...s, fee: 3000 }; } } as World;
  for (const id of ['L01', 'L04', 'L06']) assert.equal((await verdict(wrongFee, byId(id))).verdict, 'FAIL', id);
});

test('MUTANT expectation: a scenario whose expected "reverted" is inverted to "success" reports FAIL with expected/actual recorded', async () => {
  const inverted: Scenario = { ...byId('L02'), run: (world, r) => byId('L02').run(world, { ...r, check: (n, e, a) => r.check(n, e === 'reverted' ? 'success' : e, a) }) };
  const res = await verdict(w, inverted);
  assert.equal(res.verdict, 'FAIL');
  const bad = res.checks.filter((c) => !c.ok);
  assert.ok(bad.some((c) => c.expected === 'success' && c.actual === 'reverted'), JSON.stringify(bad));
});

test('a scenario that throws is FAIL and keeps the error; a scenario with no check is FAIL; a good one is PASS', async () => {
  const boom: Scenario = { id: 'L90', title: 't', refs: [], description: 'd', limits: [], run: async () => { throw new Error('planted'); } };
  const empty: Scenario = { ...boom, id: 'L91', run: async () => undefined };
  const ok: Scenario = { ...boom, id: 'L92', run: async (_w, r) => r.check('one', 1, 1) };
  const [a, b, c] = [await verdict(w, boom), await verdict(w, empty), await verdict(w, ok)];
  assert.deepEqual([a.verdict, b.verdict, c.verdict], ['FAIL', 'FAIL', 'PASS']);
  assert.equal(a.error, 'planted');
});
