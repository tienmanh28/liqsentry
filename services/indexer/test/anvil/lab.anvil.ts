/** P6 G6: the Security Lab on a REAL Anvil. The expected values below are written here, independent of the scenarios. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { validateEvidence, type Evidence, type Json } from '../../lab/evidence.ts';
import { runLab } from '../../lab/run.ts';
import { ALL } from '../../lab/scenarios.ts';
import { startWorld, type World } from '../../lab/world.ts';

let w: World;
let ev: Evidence;
before(async () => {
  w = await startWorld(19700);
  ev = await runLab(w, ALL, { commit: 'test', command: 'lab.anvil.ts', tools: {} });
});
after(() => w?.stop());

const sc = (id: string) => ev.scenarios.find((s) => s.id === id) ?? assert.fail(`scenario ${id} missing`);
const m = (id: string, k: string): Json => sc(id).measurements[k] ?? null;
const big = (id: string, k: string): bigint => BigInt(String(m(id, k)));

test('eleven scenarios, in order, all PASS, evidence obeys its schema and carries the disclaimer', () => {
  assert.deepEqual(ev.scenarios.map((s) => s.id), ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11']);
  assert.deepEqual(validateEvidence(ev), []);
  for (const s of ev.scenarios) assert.equal(s.verdict, 'PASS', `${s.id}: ${JSON.stringify(s.checks.filter((c) => !c.ok))} ${s.error ?? ''}`);
  assert.equal(ev.summary.verdict, 'PASS');
  assert.match(ev.disclaimer, /not a safety proof/);
  assert.ok(!/[0-9a-fA-F]{64}/.test(JSON.stringify(ev)));
});

test('L01 normal swap inside M: both directions succeed at the 10 bps tier (1000 pips)', () => {
  assert.equal(m('L01', 'sellFeePips'), 1000);
  assert.equal(m('L01', 'buyFeePips'), 1000);
});

test('L02 worsening swap beyond M is blocked and leaves no trace; the improving direction is allowed', () => {
  assert.equal(m('L02', 'blockedStatus'), 'reverted');
  assert.equal(m('L02', 'blockedError'), 'WorseningSwapBlocked');
  assert.equal(m('L02', 'poolMovedByBlockedSwap'), false);
  assert.equal(m('L02', 'improvingFeePips'), 1000);
  assert.ok(big('L02', 'deviationBps') > 200n);
});

test('L03 stale oracle fails closed in both directions; age == maxAge is still allowed', () => {
  assert.equal(m('L03', 'age3600Status'), 'success');
  assert.equal(m('L03', 'age3601SellError'), 'StaleOraclePrice');
  assert.equal(m('L03', 'age3601BuyError'), 'StaleOraclePrice');
  assert.equal(m('L03', 'maxAge'), '3600');
});

test('L04 improving swap beyond M is allowed and pays the low tier on both sides', () => {
  assert.equal(m('L04', 'buyFeePips'), 1000);
  assert.equal(m('L04', 'sellFeePips'), 1000);
  assert.ok(big('L04', 'buyDeviationBps') > 200n && big('L04', 'sellDeviationBps') > 200n);
});

test('L05 the trader slippage limit still reverts through the guarded pool; a loose limit passes', () => {
  assert.equal(m('L05', 'tightMinOutError'), 'V4TooLittleReceived');
  assert.equal(m('L05', 'looseMinOutStatus'), 'success');
});

test('L06 fee tiers by deviation: 0 and 50 bps -> 10 bps; 51 and 120 bps -> 30 bps; 60 bps tier unreachable at M=200', () => {
  assert.deepEqual([m('L06', 'dev0FeePips'), m('L06', 'dev50FeePips'), m('L06', 'dev51FeePips'), m('L06', 'dev120FeePips')], [1000, 1000, 3000, 3000]);
  assert.equal(m('L06', 'dev50Bps'), '50');
  assert.equal(m('L06', 'dev51Bps'), '51');
});

test('L07 boundary M=200: the last price within M is allowed at 30 bps, one unit further is blocked, on both sides', () => {
  assert.equal(m('L07', 'aboveMaxFeePips'), 3000);
  assert.equal(m('L07', 'aboveMaxDevBps'), '200');
  assert.equal(m('L07', 'aboveOverError'), 'WorseningSwapBlocked');
  assert.equal(m('L07', 'aboveOverDevBps'), '201');
  assert.equal(m('L07', 'belowMinFeePips'), 3000);
  assert.equal(m('L07', 'belowMinDevBps'), '200');
  assert.equal(m('L07', 'belowOverError'), 'WorseningSwapBlocked');
  assert.equal(m('L07', 'belowOverDevBps'), '201');
});

test('L08 LP exit is not blocked: swaps are blocked by a stale oracle and by deviation, collect/decrease/burn still succeed', () => {
  assert.equal(m('L08', 'staleSwapError'), 'StaleOraclePrice');
  assert.deepEqual([m('L08', 'staleCollect'), m('L08', 'staleDecrease')], ['success', 'success']);
  assert.equal(m('L08', 'deviatedSwapError'), 'WorseningSwapBlocked');
  assert.deepEqual([m('L08', 'deviatedDecreaseAll'), m('L08', 'deviatedBurn')], ['success', 'success']);
});

test('L09 TH-024: a front-run moves the tier up for the victim (30 bps vs 10 bps); the back-run (improving) pays 10 bps', () => {
  assert.equal(m('L09', 'baselineVictimFeePips'), 1000);
  assert.equal(m('L09', 'victimFeePips'), 3000);
  assert.equal(m('L09', 'backrunFeePips'), 1000);
});

test('L10 TH-049: one improving swap is allowed, crosses the oracle and ends beyond M on the other side', () => {
  assert.equal(m('L10', 'overshootSwapStatus'), 'success');
  assert.equal(m('L10', 'overshootFeePips'), 1000);
  assert.equal(m('L10', 'crossedOracle'), true);
  assert.ok(big('L10', 'postDeviationBps') > 200n);
});

test('L11 ADV-P4-02b: pushing the pool past M blocks the victim sell until an improving trade restores it; the push costs the attacker', () => {
  assert.equal(m('L11', 'victimSellError'), 'WorseningSwapBlocked');
  assert.equal(m('L11', 'victimBuyFeePips'), 1000);
  assert.equal(m('L11', 'afterRecoveryVictimSellStatus'), 'success');
  assert.equal(m('L11', 'pushCostPositive'), true);
});
