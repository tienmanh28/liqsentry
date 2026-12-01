/** P6 G6 Security Lab, L06-L08: fee tiers, the deviation boundary M, and the LP exit path. Prices are exact integers. */
import { branch, ceilDev, feeModel, lpLiquidity, lpExit, mintLp, oracleAboveMax, oracleBelowMin, within, type Scenario } from './kit.ts';

const WETH_IN = 10n ** 15n;
const USDC_IN = 10n ** 6n;
const LIMIT = 'One local fixture: mock oracle, one pool, small liquidity. A TEST verdict, not a safety claim.';

export const L06: Scenario = {
  id: 'L06', title: 'fee tiers by deviation', refs: ['ADR-0003', 'DEC-04'], limits: [LIMIT, 'The 60 bps tier (6000 pips) is unreachable while M = 200 bps: a worsening swap beyond M is blocked first. It stays as the backup for M > 200 (ADR-0003, P7).'],
  description: 'Oracle above the pool, selling WETH (non-improving). Deviation 0 and exactly 50 bps -> 1000 pips; 51 bps and 120 bps -> 3000 pips. The oracle is chosen at integer resolution around the 50 bps edge; the model tier is checked against the chain tier.',
  async run(w, r) {
    const p = await w.spot18();
    const o50 = (p * 10_000n) / 9_950n; // largest oracle with ceil-deviation <= 50 bps
    const cases: [string, bigint][] = [['dev0', p], ['dev50', o50], ['dev51', o50 + 1n], ['dev120', (p * 10_120n) / 10_000n]];
    for (const [name, answer] of cases) {
      const dev = ceilDev(p, answer);
      const s = await branch(w, async () => {
        await w.setOracle({ answer });
        return w.swap('trader', 'WETH', WETH_IN);
      });
      r.check(`${name}: swap succeeded`, 'success', s.status);
      r.check(`${name}: fee pips (chain) equals the model tier`, feeModel(dev, false), s.fee);
      r.measure(`${name}FeePips`, s.fee);
      r.measure(`${name}Bps`, dev);
    }
    r.check('dev50 -> 1000 and dev51 -> 3000 (literal expectations)', [1000, 3000], [feeModel(50n, false), feeModel(51n, false)]);
  },
};

export const L07: Scenario = {
  id: 'L07', title: 'deviation boundary M = 200 bps', refs: ['ADR-0002', 'DeviationMath.withinLimit'], limits: [LIMIT, 'Exact equality (delta*10000 == M*oracle) needs 49 | pool price (above) which the fixture price does not give; the Foundry tests cover equality. Here the last integer price within M and the next one are tested.'],
  description: 'Worsening swap with the oracle exactly at the last price within M (deviation 200 bps) -> allowed, 3000 pips; one unit further (201 bps) -> WorseningSwapBlocked. Both sides: oracle above (sell) and below (buy).',
  async run(w, r) {
    const p = await w.spot18();
    const m = w.maxDevBps;
    const hi = oracleAboveMax(p, m);
    const lo = oracleBelowMin(p, m);
    r.check('model: hi is within M, hi+1 is not', [true, false], [within(p, hi, m), within(p, hi + 1n, m)]);
    r.check('model: lo is within M, lo-1 is not', [true, false], [within(p, lo, m), within(p, lo - 1n, m)]);
    const run = (answer: bigint, side: 'WETH' | 'USDC') =>
      branch(w, async () => {
        await w.setOracle({ answer });
        return w.swap('trader', side, side === 'WETH' ? WETH_IN : USDC_IN);
      });
    const aboveMax = await run(hi, 'WETH');
    const aboveOver = await run(hi + 1n, 'WETH');
    const belowMin = await run(lo, 'USDC');
    const belowOver = await run(lo - 1n, 'USDC');
    for (const [name, s, dev] of [['above max', aboveMax, ceilDev(p, hi)], ['below min', belowMin, ceilDev(p, lo)]] as const) {
      r.check(`${name}: swap allowed`, 'success', s.status);
      r.check(`${name}: fee pips`, 3000, s.fee);
      r.check(`${name}: deviation bps`, 200n, dev);
    }
    for (const [name, s, answer] of [['above over', aboveOver, hi + 1n], ['below over', belowOver, lo - 1n]] as const) {
      r.check(`${name}: reverted with WorseningSwapBlocked`, ['reverted', 'WorseningSwapBlocked'], [s.status, s.callError]);
      r.check(`${name}: error args [pool, oracle]`, [p, answer], s.revertArgs);
    }
    r.measure('aboveMaxFeePips', aboveMax.fee);
    r.measure('aboveMaxDevBps', ceilDev(p, hi));
    r.measure('aboveOverError', aboveOver.callError);
    r.measure('aboveOverDevBps', ceilDev(p, hi + 1n));
    r.measure('belowMinFeePips', belowMin.fee);
    r.measure('belowMinDevBps', ceilDev(p, lo));
    r.measure('belowOverError', belowOver.callError);
    r.measure('belowOverDevBps', ceilDev(p, lo - 1n));
    r.measure('exactEqualityReachable', (p * 50n) % 49n === 0n);
  },
};

export const L08: Scenario = {
  id: 'L08', title: 'LP exit is not blocked', refs: ['FR-018', 'ADR-0002'], limits: [LIMIT, 'The hook has only beforeSwap; liquidity changes never call it. This is a TEST on one position, not a claim about every LP flow.'],
  description: 'Alice mints a position. (a) Oracle stale: swaps revert StaleOraclePrice, but collect and decrease succeed. (b) Oracle 5% off: the worsening swap is blocked, but decrease-all and burn succeed.',
  async run(w, r) {
    await w.setOracle({ offsetBps: 0n });
    const id = await mintLp(w, 'alice', 10n ** 14n);
    await w.swap('trader', 'WETH', WETH_IN); // some fees accrue
    const before = await lpLiquidity(w, 'alice', id);
    r.check('position minted with liquidity', true, before > 0n);
    await branch(w, async () => {
      await w.setOracle({ offsetBps: 0n, ageSeconds: 4000n });
      const swap = await w.swap('mallory', 'WETH', WETH_IN);
      r.check('stale: swap error', 'StaleOraclePrice', swap.callError);
      const collect = await lpExit(w, 'alice', id, 'collect');
      const dec = await lpExit(w, 'alice', id, 'decrease', before / 2n);
      r.check('stale: collect', 'success', collect);
      r.check('stale: decrease half', 'success', dec);
      r.check('stale: liquidity is half', before - before / 2n, await lpLiquidity(w, 'alice', id));
      r.measure('staleSwapError', swap.callError);
      r.measure('staleCollect', collect);
      r.measure('staleDecrease', dec);
    });
    await branch(w, async () => {
      await w.setOracle({ offsetBps: 500n });
      const swap = await w.swap('mallory', 'WETH', WETH_IN);
      r.check('deviated: swap error', 'WorseningSwapBlocked', swap.callError);
      const dec = await lpExit(w, 'alice', id, 'decrease', before);
      const burn = await lpExit(w, 'alice', id, 'burn');
      r.check('deviated: decrease all', 'success', dec);
      r.check('deviated: burn', 'success', burn);
      r.measure('deviatedSwapError', swap.callError);
      r.measure('deviatedDecreaseAll', dec);
      r.measure('deviatedBurn', burn);
    });
  },
};
