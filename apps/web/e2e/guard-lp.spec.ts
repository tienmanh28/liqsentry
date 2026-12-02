import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { getAddress, parseAbi, type Address, type Hex } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { acct, connect, fillMint, load, posm, tokens, useStack } from './ux-lp-risk-helpers.ts';
import { guardEntry, pickGuardPool, setOracle, verdictAfter } from './guard-helpers.ts';

/**
 * P5 Phase 2, Gate 4 (p5guard-04): the TradeGuard pool in Liquidity. LiqSentryHook only has
 * beforeSwap, so liquidity operations never call the oracle: a position on the hooked pool can be
 * minted, and withdrawn (decrease / burn) and collected while the oracle is stale, broken, or the
 * pool is beyond M (FR-010/011). The mock oracle is moved by the Anvil harness (deployer = updater).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9205, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const posmAbi = parseAbi([
  'function nextTokenId() view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
  'function getPositionLiquidity(uint256) view returns (uint128)',
  'function getPoolAndPositionInfo(uint256) view returns ((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks), uint256)',
]);
const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)']);
const read = <T>(functionName: 'nextTokenId' | 'ownerOf' | 'getPositionLiquidity' | 'getPoolAndPositionInfo', args: readonly unknown[] = []) =>
  stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName, args } as never) as Promise<T>;
const liquidity = (id: bigint) => read<bigint>('getPositionLiquidity', [id]);
const balances = async (who: Address) =>
  Promise.all(tokens().filter((t) => ['WETH', 'mUSDC-A'].includes(t.symbol)).map((t) => stack.node.client.readContract({ address: t.address, abi: erc20, functionName: 'balanceOf', args: [who] })));
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __wallet: { sent: string[] } }).__wallet.sent) as Promise<Hex[]>;

/** Clicks `button`, waits for `done()` on chain, then requires CONFIRMED and a successful receipt for every tx sent. */
async function act(page: Page, button: string, done: () => Promise<boolean>) {
  const before = (await sent(page)).length;
  await expect(page.getByTestId(button)).toBeEnabled();
  await page.getByTestId(button).click();
  await expect.poll(async () => (await sent(page)).length, { timeout: 60_000, message: `${button}: sent` }).toBeGreaterThan(before);
  await expect.poll(done, { timeout: 60_000, message: button }).toBe(true);
  const status = page.getByTestId('tx-status');
  await expect.poll(async () => (await status.getAttribute('data-hash')) === (await sent(page)).at(-1) && (await status.getAttribute('data-state')) === 'CONFIRMED', { timeout: 60_000 }).toBe(true);
  const hashes = (await sent(page)).slice(before);
  expect(hashes.length, button).toBeGreaterThan(0);
  for (const h of hashes) expect((await stack.node.client.getTransactionReceipt({ hash: h })).status, `${button} ${h}`).toBe('success');
}

async function traderSwapAllowed(browser: import('@playwright/test').Browser) {
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  await connect(page);
  await pickGuardPool(page, 'WETH');
  await page.getByTestId('amount').fill('0.01');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  const before = (await sent(page)).length;
  await page.getByTestId('swap-submit').click();
  await expect.poll(async () => (await sent(page)).length > before).toBe(true);
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED');
  await page.close();
}

/** The trader's Swap page for the TradeGuard pool: the preview verdict at/after `minBlock`. */
async function swapVerdict(browser: import('@playwright/test').Browser, minBlock: bigint) {
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  await pickGuardPool(page, 'WETH');
  await page.getByTestId('amount').fill('0.001');
  const v = await verdictAfter(page, minBlock);
  await page.close();
  return v;
}

test('Gate 4: mint on the TradeGuard pool; collect and withdraw succeed with a stale oracle, a broken oracle and deviation > M', async ({ browser }) => {
  test.setTimeout(300_000);
  const g = guardEntry(stack);
  const alice = acct('alice');
  await setOracle(stack, { offsetBps: 0n });

  // ---- mint through the UI on the hooked pool
  const page = await browser.newPage();
  await load(page, {}, 'alice');
  await connect(page);
  await page.getByTestId('nav-positions').click();
  await expect(page.getByTestId('mint-pool')).toBeVisible(); // P7-1: the Positions page is a lazy chunk; allTextContents does not wait
  const opts = await page.getByTestId('mint-pool').locator('option').allTextContents();
  const idx = opts.findIndex((o) => o.includes('TradeGuard'));
  expect(idx).toBeGreaterThanOrEqual(0);
  await page.getByTestId('mint-pool').selectOption(String(idx));
  await fillMint(page);
  const nextId = await read<bigint>('nextTokenId');
  await act(page, 'mint-submit', async () => (await read<bigint>('nextTokenId')) > nextId);
  expect(getAddress(await read<Address>('ownerOf', [nextId]))).toBe(getAddress(alice));
  const [key] = await read<[{ hooks: Address; fee: number }, bigint]>('getPoolAndPositionInfo', [nextId]);
  expect(getAddress(key.hooks)).toBe(getAddress(g.hook));
  expect(key.fee).toBe(g.poolKey.fee);
  const id = nextId.toString();
  await expect(page.getByTestId(`position-${id}`)).toBeVisible();

  // ---- a swap inside M on the hooked pool (allowed) so the position earns fees
  await traderSwapAllowed(browser);

  const cases: [string, Parameters<typeof setOracle>[1], string][] = [
    ['stale oracle', { offsetBps: 0n, ageSeconds: 4000n }, 'ORACLE_FAIL_CLOSED'],
    ['broken oracle (answer 0)', { answer: 0n }, 'ORACLE_FAIL_CLOSED'],
    ['deviation > M (worsening side)', { offsetBps: 500n }, 'BLOCKED'],
  ];
  let first = true;
  for (const [what, round, verdict] of cases) {
    const b = await setOracle(stack, round);
    // The swap side really is blocked by the hook at this oracle state ...
    expect(await swapVerdict(browser, b), what).toBe(verdict);
    // ... while collect and withdraw on the same pool go through.
    await page.getByTestId('positions-refresh').click();
    const [w0] = await balances(alice);
    const L0 = await liquidity(nextId);
    await act(page, `collect-${id}`, async () => (await liquidity(nextId)) === L0);
    if (first) expect(((await balances(alice))[0] as bigint) > (w0 as bigint), `${what}: collected WETH fees`).toBe(true);
    first = false;
    await page.getByTestId(`decrease-pct-${id}`).fill('20');
    const before = await balances(alice);
    await act(page, `decrease-${id}`, async () => (await liquidity(nextId)) === L0 - (L0 * 20n) / 100n);
    const after = await balances(alice);
    expect(after.some((x, i) => x > (before[i] as bigint)), `${what}: tokens returned`).toBe(true);
  }

  // ---- burn (withdraw everything) while still beyond M
  await act(page, `burn-${id}`, async () => read<Address>('ownerOf', [nextId]).then(() => false, () => true));
  await expect(page.getByTestId(`position-${id}`)).toHaveCount(0);
  await page.close();
});
