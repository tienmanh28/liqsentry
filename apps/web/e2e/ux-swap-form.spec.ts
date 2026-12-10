import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, load, useStack } from './ux-lp-risk-helpers.ts';

/**
 * P7-6c-15 G3, Swap form behaviour (Owner's notes on the hosted test):
 *  (a) connecting the wallet must not clear what the user typed. In place it never did; the loss came from going to another tab (for
 *      example to connect from the LP page) and back: the Swap page was unmounted and its form state lost. The form now lives in App.
 *  (b) flipping the direction clears the amount (one consistent rule): an amount typed for token X is meaningless for token Y, and the
 *      two tokens can differ by 1000x in price, so it is never carried over silently.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9565, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const form = async (page: Page) => ({
  amount: await page.getByTestId('amount').inputValue(),
  tokenIn: (await page.getByTestId('token-in').textContent())?.trim(),
  exactOut: await page.getByTestId('mode-out').getAttribute('aria-checked'),
});

test('(a) connecting in place keeps the amount, the direction and the mode', async ({ page }) => {
  await load(page, {}, 'trader');
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('mode-out').click();
  const before = await form(page);
  await connect(page);
  expect(await form(page)).toEqual(before);
});

test('(a) typing, going to the LP page to connect, and coming back keeps the swap form', async ({ page }) => {
  await load(page, {}, 'trader');
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('mode-out').click();
  const before = await form(page);
  expect(before.amount).toBe('0.5');
  await page.getByTestId('nav-positions').click();
  await connect(page);
  await page.getByTestId('nav-swap').click();
  expect(await form(page)).toEqual(before);
});

test('(a) switching tabs without connecting also keeps the swap form', async ({ page }) => {
  await load(page, {}, 'trader');
  await page.getByTestId('amount').fill('1.25');
  await page.getByTestId('nav-risk').click();
  await page.getByTestId('nav-swap').click();
  await expect(page.getByTestId('amount')).toHaveValue('1.25');
});

test('(b) flipping the direction clears the amount (never carried over to the other token), and the tokens swap', async ({ page }) => {
  await load(page, {}, 'trader');
  await connect(page);
  const t0 = (await page.getByTestId('token-in').textContent())?.trim();
  await page.getByTestId('amount').fill('100');
  await page.getByTestId('flip').click();
  await expect(page.getByTestId('token-in')).not.toHaveText(t0 ?? '');
  await expect(page.getByTestId('amount')).toHaveValue('');
  await expect(page.getByTestId('amount-error')).toHaveCount(0);
  await page.getByTestId('amount').fill('2');
  await page.getByTestId('flip').click();
  await expect(page.getByTestId('token-in')).toHaveText(t0 ?? '');
  await expect(page.getByTestId('amount')).toHaveValue('');
});
