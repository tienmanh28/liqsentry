/** P6 G6 Security Lab, L01-L05: what an ordinary trader meets. Every swap is a real UniversalRouter transaction. */
import { ceilDev, branch, type Scenario } from './kit.ts';

const WETH_IN = 10n ** 15n; // 0.001 WETH
const USDC_IN = 10n ** 6n; // 1 mUSDC-A
const LIMIT = 'One local fixture: mock oracle, one pool, small liquidity. A TEST verdict, not a safety claim.';

export const L01: Scenario = {
  id: 'L01', title: 'normal swap inside M', refs: ['FR-018', 'ADR-0003'], limits: [LIMIT],
  description: 'Oracle equals the pool price (deviation 0). A sell and a buy both succeed and pay the low tier (1000 pips = 10 bps).',
  async run(w, r) {
    await w.setOracle({ offsetBps: 0n });
    const wethBefore = await w.balance(w.weth, 'trader');
    const sell = await w.swap('trader', 'WETH', WETH_IN);
    r.check('sell: status', 'success', sell.status);
    r.check('sell: fee pips', 1000, sell.fee);
    r.check('sell: trader WETH decreased by exactly the input', wethBefore - WETH_IN, await w.balance(w.weth, 'trader'));
    await w.setOracle({ offsetBps: 0n });
    const usdcBefore = await w.balance(w.usdc, 'trader');
    const buy = await w.swap('trader', 'USDC', USDC_IN);
    r.check('buy: status', 'success', buy.status);
    r.check('buy: fee pips', 1000, buy.fee);
    r.check('buy: trader mUSDC-A decreased by exactly the input', usdcBefore - USDC_IN, await w.balance(w.usdc, 'trader'));
    r.measure('sellFeePips', sell.fee);
    r.measure('buyFeePips', buy.fee);
  },
};

export const L02: Scenario = {
  id: 'L02', title: 'worsening swap beyond M is blocked', refs: ['FR-018', 'ADR-0002', 'TH-049'], limits: [LIMIT, 'Only the swap direction that moves the pool AWAY from the oracle is blocked; the check runs on the pool price BEFORE the swap.'],
  description: 'Oracle 5% above the pool: selling WETH (pushes the pool further below the oracle) reverts WorseningSwapBlocked with the exact pool and oracle prices, changes no balance and no price. Buying is allowed.',
  async run(w, r) {
    const o = await w.setOracle({ offsetBps: 500n });
    const p = await w.spot18();
    const wethBefore = await w.balance(w.weth, 'mallory');
    const usdcBefore = await w.balance(w.usdc, 'mallory');
    const blocked = await w.swap('mallory', 'WETH', WETH_IN);
    r.check('blocked: status', 'reverted', blocked.status);
    r.check('blocked: error name', 'WorseningSwapBlocked', blocked.callError);
    r.check('blocked: error carries the pool price (model == chain)', [p, o.answer], blocked.revertArgs);
    r.check('blocked: no token moved', [wethBefore, usdcBefore], [await w.balance(w.weth, 'mallory'), await w.balance(w.usdc, 'mallory')]);
    r.check('blocked: pool price unchanged', p, await w.spot18());
    const improving = await w.swap('trader', 'USDC', USDC_IN);
    r.check('improving direction: status', 'success', improving.status);
    r.check('improving direction: fee pips', 1000, improving.fee);
    r.measure('blockedStatus', blocked.status);
    r.measure('blockedError', blocked.callError);
    r.measure('poolMovedByBlockedSwap', p !== blocked.spotAfter18);
    r.measure('improvingFeePips', improving.fee);
    r.measure('deviationBps', ceilDev(p, o.answer));
  },
};

export const L03: Scenario = {
  id: 'L03', title: 'stale oracle fails closed', refs: ['FR-018', 'ADR-0002'], limits: [LIMIT, 'Block timestamps are pinned with evm_setNextBlockTimestamp; the age is judged at the block that mines the swap.'],
  description: 'maxAge is 3600 s. A swap mined when the oracle is exactly 3600 s old succeeds; at 3601 s it reverts StaleOraclePrice (selling AND buying). The error carries updatedAt, now and maxAge.',
  async run(w, r) {
    // the round is already 100 s old when written: the SDK accepts a deadline of at most chain-now + 3600 s, and the pinned block is updatedAt + 3600/3601 s
    const o = await w.setOracle({ offsetBps: 0n, ageSeconds: 100n });
    const t0 = o.updatedAt;
    const at = async (age: bigint, side: 'WETH' | 'USDC') => {
      await w.nextBlockAt(t0 + age);
      return w.swap('trader', side, side === 'WETH' ? WETH_IN : USDC_IN, { deadline: t0 + age + 60n });
    };
    const ok = await branch(w, () => at(3600n, 'WETH'));
    r.check('age == maxAge: status', 'success', ok.status);
    const sell = await branch(w, () => at(3601n, 'WETH'));
    r.check('age 3601, sell: status', 'reverted', sell.status);
    r.check('age 3601, sell: error', 'StaleOraclePrice', sell.callError);
    r.check('age 3601, sell: error args [updatedAt, now, maxAge], times relative to updatedAt', [0n, 3601n, w.maxAge], [BigInt(sell.revertArgs[0] ?? 0) - t0, BigInt(sell.revertArgs[1] ?? 0) - t0, BigInt(sell.revertArgs[2] ?? 0)]);
    const buy = await branch(w, () => at(3601n, 'USDC'));
    r.check('age 3601, buy: status', 'reverted', buy.status);
    r.check('age 3601, buy: error', 'StaleOraclePrice', buy.callError);
    r.measure('age3600Status', ok.status);
    r.measure('age3601SellError', sell.callError);
    r.measure('age3601BuyError', buy.callError);
    r.measure('maxAge', w.maxAge);
  },
};

export const L04: Scenario = {
  id: 'L04', title: 'improving swap is allowed and pays 10 bps', refs: ['FR-018', 'ADR-0003 Option B'], limits: [LIMIT, 'ADR-0003 Option B: an improving swap pays the low tier at ANY deviation.'],
  description: 'Oracle 5% above the pool: buying WETH moves the pool toward the oracle, is allowed and pays 1000 pips. Oracle 5% below: selling moves it toward the oracle, same result.',
  async run(w, r) {
    const up = await w.setOracle({ offsetBps: 500n });
    const pUp = await w.spot18();
    r.check('oracle above: deviation beyond M before the swap', true, ceilDev(pUp, up.answer) > w.maxDevBps);
    const buy = await w.swap('trader', 'USDC', USDC_IN * 100n);
    r.check('buy: status', 'success', buy.status);
    r.check('buy: fee pips', 1000, buy.fee);
    r.check('buy: pool price moved up toward the oracle', true, buy.spotAfter18 > pUp);
    const down = await w.setOracle({ offsetBps: -500n });
    const pDown = await w.spot18();
    r.check('oracle below: deviation beyond M before the swap', true, ceilDev(pDown, down.answer) > w.maxDevBps);
    const sell = await w.swap('trader', 'WETH', WETH_IN * 100n);
    r.check('sell: status', 'success', sell.status);
    r.check('sell: fee pips', 1000, sell.fee);
    r.check('sell: pool price moved down toward the oracle', true, sell.spotAfter18 < pDown);
    r.measure('buyFeePips', buy.fee);
    r.measure('sellFeePips', sell.fee);
    r.measure('buyDeviationBps', ceilDev(pUp, up.answer));
    r.measure('sellDeviationBps', ceilDev(pDown, down.answer));
  },
};

export const L05: Scenario = {
  id: 'L05', title: 'slippage limit reverts', refs: ['FR-018'], limits: [LIMIT, 'The guard does not replace the trader slippage limit; this checks that the router limit still works on the guarded pool.'],
  description: 'Normal state. A swap whose minimum output is unreachable reverts V4TooLittleReceived and moves nothing; the same swap with minimum 1 succeeds.',
  async run(w, r) {
    await w.setOracle({ offsetBps: 0n });
    const before = await w.balance(w.weth, 'trader');
    const tight = await w.swap('trader', 'WETH', WETH_IN, { minOut: 10n ** 18n });
    r.check('tight: status', 'reverted', tight.status);
    r.check('tight: error', 'V4TooLittleReceived', tight.callError);
    r.check('tight: nothing moved', before, await w.balance(w.weth, 'trader'));
    const loose = await w.swap('trader', 'WETH', WETH_IN, { minOut: 1n });
    r.check('loose: status', 'success', loose.status);
    r.measure('tightMinOutError', tight.callError);
    r.measure('looseMinOutStatus', loose.status);
  },
};
