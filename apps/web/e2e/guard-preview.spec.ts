import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { load, noHorizontalOverflow, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';
import { pickGuardPool, setOracle, verdictAfter } from './guard-helpers.ts';

/**
 * P5 Phase 2, Gate 2 (p5guard-02): read-only TradeGuard preview on the Swap page. The verdict is the
 * V4Quoter eth_call of the entered swap; oracle/spot/deviation/direction/fee are facts with source and
 * block. The mock oracle is moved by the Anvil harness (deployer = updater).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9145, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

async function swapPage(browser: import('@playwright/test').Browser): Promise<Page> {
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  return page;
}
const amountFor = (t: 'WETH' | 'mUSDC-A') => (t === 'WETH' ? '0.001' : '1');
async function preview(page: Page, tokenIn: 'WETH' | 'mUSDC-A', minBlock: bigint) {
  await pickGuardPool(page, tokenIn);
  await page.getByTestId('amount').fill(amountFor(tokenIn));
  return verdictAfter(page, minBlock);
}

test('Gate 2: unhooked pool says it has no TradeGuard; hooked pool at deviation ~0 is allowed with every fact sourced, same verdict in all 4 modes', async ({ browser }) => {
  const b0 = await setOracle(stack, { offsetBps: 0n });
  const page = await swapPage(browser);
  await expect(page.getByTestId('guard-status')).toHaveText('Pool này không gắn TradeGuard: không có kiểm tra oracle hay độ lệch giá trước swap.');
  await pickGuardPool(page, 'WETH');
  await expect(page.getByTestId('guard-preview')).toHaveAttribute('data-verdict', 'NO_AMOUNT');
  expect(await preview(page, 'WETH', b0)).toBe('ALLOWED');
  const block = await page.getByTestId('guard-preview').getAttribute('data-block');
  await expect(page.getByTestId('guard-verdict')).toContainText(`V4Quoter eth_call`);
  await expect(page.getByTestId('guard-oracle')).toContainText('nguồn: oracle.latestPrice18');
  await expect(page.getByTestId('guard-spot')).toContainText('nguồn: StateView.getSlot0');
  await expect(page.getByTestId('guard-deviation')).toContainText('≈ 0 bps · ngưỡng M = 200 bps · ước tính hiển thị');
  await expect(page.getByTestId('guard-fee')).toContainText('10 bps · nguồn: hook.beforeSwap');
  await expect(page.getByTestId('guard-limits')).toContainText('TRƯỚC swap');
  const seen: string[] = [];
  for (const [v, l] of [['easy', 'vi'], ['easy', 'en'], ['expert', 'vi'], ['expert', 'en']] as const) {
    await setView(page, v);
    await setLang(page, l);
    const p = page.getByTestId('guard-preview');
    seen.push(`${await p.getAttribute('data-verdict')}`);
    await expect(page.getByTestId('guard-easy')).toHaveCount(v === 'easy' ? 1 : 0);
    await expect(page.getByTestId('guard-raw')).toHaveCount(v === 'expert' ? 1 : 0);
    await expect(page.getByTestId('guard-limits')).toContainText(l === 'vi' ? 'sandwich cùng chiều' : 'same-direction sandwich');
    await expect(page.getByTestId('guard-deviation')).toContainText(l === 'vi' ? 'ước tính hiển thị' : 'display estimate');
    // L6(b): internal codes only in Expert, plain sentence in Easy.
    if (v === 'expert') await expect(page.getByTestId('guard-limits')).toContainText('TH-049, TH-024');
    else await expect(page.getByTestId('guard-limits')).not.toContainText('TH-0');
    // L6(a): the verdict is stated once outside Expert's explicit row (badge + sentence in Easy).
    const verdictWord = l === 'vi' ? 'được phép' : 'allowed';
    if (v === 'expert') await expect(page.getByTestId('guard-verdict')).toContainText(verdictWord);
    else await expect(page.getByTestId('guard-verdict')).not.toContainText(verdictWord);
    // L6(c): the limit M is a clickable glossary term with the plain definition.
    const term = page.getByTestId('guard-deviation').getByTestId('term-max-deviation').locator('button');
    await term.focus();
    await expect(page.getByTestId('tip-max-deviation')).toContainText(l === 'vi' ? 'M = mức lệch tối đa cho phép giữa giá pool và giá oracle; 200 bps = 2%' : 'M = the largest deviation allowed between the pool price and the oracle price; 200 bps = 2%');
    await page.keyboard.press('Escape');
  }
  expect(seen).toEqual(['ALLOWED', 'ALLOWED', 'ALLOWED', 'ALLOWED']);
  expect(block).not.toBeNull();
  await page.close();
});

test('Gate 2: deviation > M — the worsening direction is blocked, the improving one is allowed (V4Quoter verdict)', async ({ browser }) => {
  // Oracle 5% above the pool: selling WETH pushes the pool price further down (worsening).
  const b = await setOracle(stack, { offsetBps: 500n });
  const page = await swapPage(browser);
  expect(await preview(page, 'WETH', b)).toBe('BLOCKED');
  await expect(page.getByTestId('guard-revert')).toHaveAttribute('data-error', 'WorseningSwapBlocked');
  await expect(page.getByTestId('guard-deviation')).toContainText('≈ 477 bps · ngưỡng M = 200 bps');
  await expect(page.getByTestId('guard-direction')).toContainText('worsening');
  await expect(page.getByTestId('guard-fee')).toContainText('không đọc được');
  await expect(page.getByTestId('guard-verdict-badge')).toHaveText('bị chặn');
  await setView(page, 'easy');
  await expect(page.getByTestId('guard-easy')).toContainText('Hook sẽ chặn swap này');
  expect(await preview(page, 'mUSDC-A', b)).toBe('ALLOWED');
  await expect(page.getByTestId('guard-direction')).toContainText('improving');
  await expect(page.getByTestId('guard-fee')).toContainText('10 bps');
  await expect(page.getByTestId('guard-revert')).toHaveCount(0);
  await page.close();
});

test('Gate 2: stale oracle — every swap fails closed, the oracle row names the error; recovers when the oracle is fresh', async ({ browser }) => {
  const b = await setOracle(stack, { offsetBps: 0n, ageSeconds: 4000n });
  const page = await swapPage(browser);
  for (const tin of ['WETH', 'mUSDC-A'] as const) {
    expect(await preview(page, tin, b)).toBe('ORACLE_FAIL_CLOSED');
    await expect(page.getByTestId('guard-revert')).toHaveAttribute('data-error', 'StaleOraclePrice');
    await expect(page.getByTestId('guard-oracle')).toContainText('không đọc được (StaleOraclePrice)');
    await expect(page.getByTestId('guard-deviation')).toContainText('không tính được');
    await expect(page.getByTestId('guard-verdict-badge')).toHaveText('oracle lỗi nên chặn (fail-closed)');
  }
  for (const w of [360, 768, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const v of ['easy', 'expert'] as const) {
      await setView(page, v);
      expect(await noHorizontalOverflow(page), `${w}px ${v}`).toBe(true);
    }
  }
  const fresh = await setOracle(stack, { offsetBps: 0n });
  expect(await verdictAfter(page, fresh)).toBe('ALLOWED');
  await page.close();
});
