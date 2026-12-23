import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { load, useStack } from './ux-lp-risk-helpers.ts';
import { setOracle } from './guard-helpers.ts';

/**
 * P7-D7: the page polls the chain head every 4 s, while a quote reads the latest block. When a block lands between the two, the
 * quote is newer than the polled head; the SDK rejects that pair, and the throw happened while React was rendering, so the whole
 * page went blank. Mining one block right before each click reproduces it without waiting for luck.
 */
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9385, outFiles: [join(import.meta.dirname, '..', 'dist', 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

test('a quote from a block the page has not polled yet is shown, and the page stays up', async ({ page }) => {
  const thrown: string[] = [];
  page.on('pageerror', (e) => thrown.push(e.message));
  await load(page, {});
  await page.getByTestId('amount').fill('0.5');
  for (let round = 0; round < 4; round++) {
    await stack.node.client.request({ method: 'anvil_mine' as never, params: ['0x1'] as never });
    await page.getByTestId('get-quote').click();
    await expect(page.getByTestId('quote')).toBeVisible();
    await page.waitForTimeout(700);
    await expect(page.getByTestId('nav-swap')).toBeVisible();
  }
  expect(thrown).toEqual([]);
});

test('a blocked quote with its long raw error does not widen the page on a phone', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await setOracle(stack, { offsetBps: 500n }); // pool price 5% below the oracle: selling WETH pushes it further and is blocked
  await load(page, {});
  const guarded = page.getByTestId('pool-select').locator('option', { hasText: 'TradeGuard' });
  await expect(guarded).toHaveCount(1);
  await page.getByTestId('pool-select').selectOption((await guarded.getAttribute('value')) as string);
  await expect(page.getByTestId('token-in')).toHaveText('WETH');
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote-error')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await ctx.close();
});
