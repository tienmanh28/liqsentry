/** P6 G6 Security Lab, L09-L11: the known limits of the guard (TH-024, TH-049, ADV-P4-02b), measured on this fixture only. */
import { branch, ceilDev, valueAt, type Scenario } from './kit.ts';
import type { World } from './world.ts';

const WETH_IN = 10n ** 15n;
const USDC_IN = 10n ** 6n;
const LIMIT = 'One local fixture, small liquidity (seed L = 1e15). Lab-measured numbers are NOT generalizable and NOT a claim of profitability or safety.';

/** Mallory sells WETH in `step` pieces (each one allowed: the pool starts inside M) until deviation from the oracle reaches `minDev`. */
async function pushDown(w: World, oracle: bigint, step: bigint, minDev: bigint): Promise<{ sold: bigint; dev: bigint; tries: number }> {
  let sold = 0n;
  for (let tries = 1; tries <= 40; tries++) {
    const s = await w.swap('mallory', 'WETH', step);
    if (s.status !== 'success') throw new Error(`push step ${tries} reverted (${s.callError})`);
    sold += step;
    const dev = ceilDev(s.spotAfter18, oracle);
    if (dev >= minDev) return { sold, dev, tries };
  }
  throw new Error('pool did not reach the target deviation in 40 steps');
}

export const L09: Scenario = {
  id: 'L09', title: 'TH-024: front-run raises the tier of a same-direction victim', refs: ['TH-024', 'ADR-0003 Option B', 'ADV-P4-02c'],
  limits: [LIMIT, 'Cited, NOT re-measured here: ADV-P4-02c attacker +18.484787 MockUSDC (F-02 10.736328); TH-024 stays OPEN. This scenario shows only the fee tier each leg pays.'],
  description: 'Oracle fixed at the pool price. Baseline: the victim sells and pays 1000 pips. Sandwich: Mallory front-runs by selling until the pool is >= 60 bps below the oracle; the victim then sells in the same direction and pays 3000 pips; Mallory back-runs by buying (improving) and pays 1000 pips.',
  async run(w, r) {
    const o = await w.setOracle({ offsetBps: 0n });
    const base = await branch(w, () => w.swap('trader', 'WETH', WETH_IN));
    r.check('baseline victim: fee pips', 1000, base.fee);
    const wethBefore = await w.balance(w.weth, 'mallory');
    const usdcBefore = await w.balance(w.usdc, 'mallory');
    const push = await pushDown(w, o.answer, 2n * 10n ** 16n, 60n);
    r.check('front-run leaves the pool between 51 and 200 bps from the oracle', true, push.dev > 50n && push.dev <= 200n);
    const victim = await w.swap('trader', 'WETH', WETH_IN);
    r.check('victim (same direction): swap succeeded', 'success', victim.status);
    r.check('victim (same direction): fee pips', 3000, victim.fee);
    const usdcGot = (await w.balance(w.usdc, 'mallory')) - usdcBefore;
    const back = await w.swap('mallory', 'USDC', usdcGot);
    r.check('back-run (improving): fee pips', 1000, back.fee);
    const net = valueAt((await w.balance(w.weth, 'mallory')) - wethBefore, (await w.balance(w.usdc, 'mallory')) - usdcBefore, o.answer);
    r.measure('baselineVictimFeePips', base.fee);
    r.measure('victimFeePips', victim.fee);
    r.measure('backrunFeePips', back.fee);
    r.measure('frontRunDeviationBps', push.dev);
    r.measure('attackerNetRawMUsdcAtOraclePrice', net);
  },
};

export const L10: Scenario = {
  id: 'L10', title: 'TH-049: one improving swap overshoots the oracle', refs: ['TH-049', 'R2-L1', 'P4-05-OVERSHOOT'],
  limits: [LIMIT, 'The guard checks the pool price BEFORE each swap only (accepted P4 limit, Owner 18/11/2026). R2-L1 / R2-L2 (several swaps in one UniversalRouter transaction) are NOT reproduced in the Lab.'],
  description: 'Oracle 1% above the pool. The Lab buys with doubling sizes (each from the same state) until one allowed, improving swap ends more than M on the OTHER side of the oracle.',
  async run(w, r) {
    const o = await w.setOracle({ offsetBps: 100n });
    let found: { amount: bigint; status: string; fee: number | null; post: bigint; crossed: boolean } | undefined;
    for (let k = 0n; k <= 14n && found === undefined; k++) {
      const amount = 10n ** 8n * 2n ** k;
      const s = await branch(w, () => w.swap('trader', 'USDC', amount));
      const crossed = s.spotBefore18 < o.answer && s.spotAfter18 > o.answer; // started BELOW the oracle (so the buy was improving) and ended ABOVE it
      const post = ceilDev(s.spotAfter18, o.answer);
      if (s.status === 'success' && crossed && post > w.maxDevBps) found = { amount, status: s.status, fee: s.fee, post, crossed };
    }
    r.check('a size exists whose swap is allowed and ends beyond M past the oracle', true, found !== undefined);
    r.measure('overshootSwapStatus', found?.status ?? null);
    r.measure('overshootFeePips', found?.fee ?? null);
    r.measure('crossedOracle', found?.crossed ?? false);
    r.measure('postDeviationBps', found?.post ?? 0n);
    r.measure('firstOvershootAmountRawMUsdc', found?.amount ?? 0n);
  },
};

export const L11: Scenario = {
  id: 'L11', title: 'ADV-P4-02b: pushing the pool past M blocks sellers (griefing)', refs: ['ADV-P4-02b', 'TH-024', 'Review A L-01'],
  limits: [LIMIT, 'Cited, NOT re-measured: ADV-P4-02b push cost 141.770496 MockUSDC (LIQ 2e16, 4 WETH to 216 bps); Review A L-01 grief cost about 19 bps of notional (HANDOFF, Master Spec). The number below comes from this fixture only.'],
  description: 'Oracle fixed at the pool price. Mallory sells until the pool is > M below the oracle (every step allowed). Then the victim sell is blocked (WorseningSwapBlocked) while a buy is allowed at 1000 pips; one improving buy restores the pool inside M and the victim sell succeeds again. The push costs Mallory value at the oracle price.',
  async run(w, r) {
    const o = await w.setOracle({ offsetBps: 0n });
    const wethBefore = await w.balance(w.weth, 'mallory');
    const usdcBefore = await w.balance(w.usdc, 'mallory');
    const push = await pushDown(w, o.answer, 5n * 10n ** 16n, w.maxDevBps + 1n);
    const usdcGot = (await w.balance(w.usdc, 'mallory')) - usdcBefore;
    const cost = valueAt((await w.balance(w.weth, 'mallory')) - wethBefore, usdcGot, o.answer);
    r.check('pool is now beyond M', true, push.dev > w.maxDevBps);
    const sell = await branch(w, () => w.swap('trader', 'WETH', WETH_IN));
    r.check('victim sell: blocked', ['reverted', 'WorseningSwapBlocked'], [sell.status, sell.callError]);
    const buy = await branch(w, () => w.swap('trader', 'USDC', USDC_IN));
    r.check('victim buy (improving): allowed at 1000 pips', ['success', 1000], [buy.status, buy.fee]);
    const rec = await w.swap('alice', 'USDC', usdcGot);
    r.check('recovery buy: allowed', 'success', rec.status);
    r.check('recovery: pool back inside M', true, ceilDev(rec.spotAfter18, o.answer) <= w.maxDevBps);
    const after = await w.swap('trader', 'WETH', WETH_IN);
    r.check('victim sell after recovery: allowed', 'success', after.status);
    r.check('the push cost the attacker value at the oracle price', true, cost < 0n);
    r.measure('victimSellError', sell.callError);
    r.measure('victimBuyFeePips', buy.fee);
    r.measure('afterRecoveryVictimSellStatus', after.status);
    r.measure('pushCostPositive', cost < 0n);
    r.measure('pushSteps', push.tries);
    r.measure('pushDeviationBps', push.dev);
    r.measure('pushCostRawMUsdcAtOraclePrice', -cost);
  },
};
