import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, load, noHorizontalOverflow, requests, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/** R-08: Swap slippage uses the Liquidity parser and field: 0.1 %..5 %, 0 refused, warning above 1 %, in VI/EN and Easy/Expert. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9445, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

test('R-08: swap slippage 0 / <0.1 % / >5 % / junk block the quote with VI+EN errors; >1 % warns; limits pass; same in Easy and Expert', async ({ page }) => {
  test.setTimeout(180_000);
  await load(page, {}, 'trader');
  await connect(page);
  await page.getByTestId('amount').fill('0.5');
  const slip = page.getByTestId('slippage');
  const err = page.getByTestId('swap-slippage-error');
  const warn = page.getByTestId('swap-slippage-warn');
  const quoteBtn = page.getByTestId('get-quote');
  await expect(slip).toHaveValue('0.5');

  for (const view of ['easy', 'expert'] as const) {
    await setView(page, view);
    await expect(page.getByTestId('swap-slippage-help')).toHaveCount(view === 'easy' ? 1 : 0);
    for (const [val, en, vi] of [
      ['0', 'Minimum slippage is 0.1%', 'tối thiểu là 0,1%'],
      ['0.05', 'Minimum slippage is 0.1%', 'tối thiểu là 0,1%'],
      ['5.01', 'above 5%', 'trên 5%'],
      ['25', 'above 5%', 'trên 5%'],
      ['abc', 'as a percent', 'phần trăm'],
    ] as const) {
      await slip.fill(val);
      await setLang(page, 'en');
      await expect(err).toContainText(en);
      await expect(err).toContainText('Fix the slippage to get a quote');
      await expect(quoteBtn).toBeDisabled();
      await expect(page.getByTestId('swap-submit')).toBeDisabled();
      await setLang(page, 'vi');
      await expect(err).toContainText(vi);
      await expect(quoteBtn).toBeDisabled();
    }
    await page.getByTestId('swap-slippage-reset').click();
    await expect(slip).toHaveValue('0.5');
    await expect(err).toBeHidden();
    await expect(warn).toBeHidden();

    for (const edge of ['0.1', '1', '5']) {
      await slip.fill(edge);
      await expect(err).toBeHidden();
      await expect(quoteBtn).toBeEnabled();
      await expect(warn).toHaveCount(edge === '5' ? 1 : 0); // 1 % itself is not "high"
    }
    await slip.fill('2');
    await setLang(page, 'en');
    await expect(warn).toContainText('Slippage above 1%');
    await expect(warn).not.toContainText(/MEV/i);
    await setLang(page, 'vi');
    await expect(warn).toContainText('xấu hơn dự kiến');
    await expect(quoteBtn).toBeEnabled(); // a warning, not a block
    await quoteBtn.click();
    await expect(page.getByTestId('quote')).toContainText('2%');
  }
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await noHorizontalOverflow(page)).toBe(true);
  expect((await requests(page)).length).toBe(0);
});
