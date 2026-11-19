// P5 Phase 2 Gate 5 (p5guard-05, test only). Differential test: the UI verdict (V4Quoter eth_call preview) vs a REAL UniversalRouter swap mined on Anvil
// (sent from the node-unlocked trader account, no simulation, fixed gas), for 4 scenarios.
import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { getAddress, type Address, type Hex } from 'viem';
import { foundry } from 'viem/chains';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { load, useStack } from '../e2e/ux-lp-risk-helpers.ts';
import { guardEntry, guardSpot18, pickGuardPool, setOracle, verdictAfter } from '../e2e/guard-helpers.ts';
import { hookRevertOfData } from '../src/lib/tradeguardErrors.ts';
import { buildExactInputSingle, chainNow, planPermit2Approvals, readPermit2State, type Deployment } from '../../../packages/sdk/src/index.ts';

const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9225, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const dep = () => ({ ...(stack.config['deployment'] as object), chainId: stack.config['chainId'] }) as Deployment;
const tok = (sym: string) => getAddress((stack.config['tokens'] as { address: string; symbol: string }[]).find((t) => t.symbol === sym)?.address as string);
const AMOUNT = { WETH: 10n ** 15n, 'mUSDC-A': 10n ** 6n } as const; // 0.001 WETH / 1 mUSDC-A (UI inputs below)
const UI_AMOUNT = { WETH: '0.001', 'mUSDC-A': '1' } as const;

async function send(to: Address, data: Hex, gas?: bigint) {
  const trader = stack.node.accounts.trader;
  const hash = await stack.node.wallet.sendTransaction({ account: trader, to, data, chain: foundry, ...(gas === undefined ? {} : { gas }) } as never);
  return stack.node.client.waitForTransactionReceipt({ hash });
}

async function approveAll() {
  const now = await chainNow(stack.node.client);
  for (const sym of ['WETH', 'mUSDC-A'] as const) {
    const state = await readPermit2State(stack.node.client, dep(), { token: tok(sym), owner: stack.node.accounts.trader, spender: dep().universalRouter });
    const plan = planPermit2Approvals({ deployment: dep(), state, required: AMOUNT[sym] * 10n, now, expirationSeconds: 3600n });
    for (const s of plan.steps) expect((await send(s.to, s.data)).status).toBe('success');
  }
}

/** Real swap: eth_call first (to name the revert), then the same tx mined with fixed gas. */
async function realSwap(tokenIn: 'WETH' | 'mUSDC-A') {
  const now = await chainNow(stack.node.client);
  const g = guardEntry(stack);
  const plan = buildExactInputSingle({
    deployment: dep(), poolKey: g.poolKey, tokenIn: tok(tokenIn), caller: stack.node.accounts.trader,
    deadline: now + 300n, now, amountIn: AMOUNT[tokenIn], minAmountOut: 0n, allowZeroMinAmountOut: true, allowedHookedPools: [g.poolKey],
  });
  let callError: string | undefined;
  try {
    await stack.node.client.call({ account: stack.node.accounts.trader, to: plan.to, data: plan.data });
  } catch (e) {
    let c: unknown = e;
    let data: Hex | undefined;
    while (c !== undefined && c !== null && data === undefined) {
      const d = (c as { data?: unknown }).data;
      if (typeof d === 'string' && d.startsWith('0x')) data = d as Hex;
      c = (c as { cause?: unknown }).cause;
    }
    callError = data === undefined ? 'NO_DATA' : (hookRevertOfData(data).name ?? `UNKNOWN ${data.slice(0, 10)}`);
  }
  const r = await send(plan.to, plan.data, 1_500_000n);
  return { status: r.status, block: r.blockNumber, hash: r.transactionHash, callError };
}

const SCENARIOS = [
  { name: '1 within M (deviation ~0), sell WETH', round: { offsetBps: 0n }, tokenIn: 'WETH', ui: 'ALLOWED', err: null },
  { name: '2 beyond M, worsening (oracle +5%), sell WETH', round: { offsetBps: 500n }, tokenIn: 'WETH', ui: 'BLOCKED', err: 'WorseningSwapBlocked' },
  { name: '3 improving at high deviation (oracle +5%), buy WETH', round: { offsetBps: 500n }, tokenIn: 'mUSDC-A', ui: 'ALLOWED', err: null },
  { name: '4 oracle error (stale 4000 s), sell WETH', round: { offsetBps: 0n, ageSeconds: 4000n }, tokenIn: 'WETH', ui: 'ORACLE_FAIL_CLOSED', err: 'StaleOraclePrice' },
] as const;

test('Gate 5 differential: UI verdict == real swap outcome on Anvil (4 scenarios)', async ({ browser }) => {
  test.setTimeout(300_000);
  await approveAll();
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  for (const sc of SCENARIOS) {
    const b = await setOracle(stack, sc.round);
    const spot = await guardSpot18(stack);
    await pickGuardPool(page, sc.tokenIn);
    await page.getByTestId('amount').fill(UI_AMOUNT[sc.tokenIn]);
    const verdict = await verdictAfter(page, b);
    const uiError = (await page.getByTestId('guard-revert').count()) > 0 ? await page.getByTestId('guard-revert').getAttribute('data-error') : null;
    const dev = await page.getByTestId('guard-deviation').textContent();
    const uiBlock = await page.getByTestId('guard-preview').getAttribute('data-block');
    const real = await realSwap(sc.tokenIn);
    const row = { scenario: sc.name, expectedUi: sc.ui, uiVerdict: verdict, uiError, uiBlock, uiDeviation: dev, spot18: spot.toString(), realStatus: real.status, realBlock: real.block.toString(), realHash: real.hash, realEthCallError: real.callError ?? null };
    console.log(JSON.stringify(row));
    expect(verdict, sc.name).toBe(sc.ui);
    expect(real.status, sc.name).toBe(verdict === 'ALLOWED' ? 'success' : 'reverted');
    expect(real.callError ?? null, sc.name).toBe(uiError);
    expect(uiError, sc.name).toBe(sc.err);
  }
  await page.close();
});
