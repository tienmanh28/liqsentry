import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installTestWallet } from './wallet.ts';
import { connect, noHorizontalOverflow, requests, setLang, setView, useStack, wethIs0 } from './ux-lp-risk-helpers.ts';

/**
 * p5fix-07: a quote older than 60 s on the BROWSER clock is labelled "Báo giá đã cũ" and the button becomes
 * "Lấy lại báo giá" (VI/EN, Easy/Expert, 360/768/1440 px, no horizontal overflow). The chain is idle, so
 * block-based staleness never triggers: only the wall clock (page.clock fake timers) moves.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9405, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const SIZES = [360, 768, 1440] as const;
const COMBOS = [
  ['vi', 'easy'],
  ['vi', 'expert'],
  ['en', 'easy'],
  ['en', 'expert'],
] as const;
const LABEL = { vi: 'Báo giá đã cũ', en: 'Quote is outdated' } as const;
const REQUOTE = { vi: 'Lấy lại báo giá', en: 'Get a new quote' } as const;
const REVIEW = { vi: 'Xem lại & swap', en: 'Review & swap' } as const;

async function open(page: Page, account: string) {
  await page.clock.install();
  await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account, chainId: '0x7a69' });
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
  await connect(page);
}

test('swap: 60 s after the quote the label and "get a new quote" button appear; nothing is sent; a new quote is fresh again', async ({ page }) => {
  await open(page, stack.node.accounts.trader);
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  const submit = page.getByTestId('swap-submit');
  await expect(page.getByTestId('quote-stale')).toBeHidden();
  await expect(submit).toHaveAttribute('data-outdated', 'false');

  await page.clock.fastForward(30_000);
  await expect(page.getByTestId('quote-stale')).toBeHidden();
  await page.clock.fastForward(31_000);
  await expect(page.getByTestId('quote-stale')).toBeVisible();
  await expect(submit).toHaveAttribute('data-outdated', 'true');

  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: 900 });
    for (const [lang, view] of COMBOS) {
      await setLang(page, lang);
      await setView(page, view);
      await expect(page.getByTestId('quote-stale')).toHaveText(LABEL[lang]);
      await expect(submit).toHaveText(REQUOTE[lang]);
      await expect(submit).toBeEnabled();
      expect(await noHorizontalOverflow(page), `no horizontal overflow at ${size}px ${lang}/${view}`).toBe(true);
    }
  }

  await setLang(page, 'vi');
  await submit.click();
  await expect(page.getByTestId('quote-stale')).toBeHidden();
  await expect(submit).toHaveText(REVIEW.vi);
  await expect(submit).toHaveAttribute('data-outdated', 'false');
  expect(await requests(page), 'the outdated click fetched a quote; it did not reach the wallet').toHaveLength(0);
});

test('swap: a quote that is refreshed before 60 s never turns outdated', async ({ page }) => {
  await open(page, stack.node.accounts.trader);
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.clock.fastForward(45_000);
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.clock.fastForward(45_000);
  await expect(page.getByTestId('quote-stale')).toBeHidden();
  await expect(page.getByTestId('swap-submit')).toHaveAttribute('data-outdated', 'false');
});

test('mint: the preview is labelled outdated after 60 s and the button rebuilds it instead of submitting', async ({ page }) => {
  await open(page, stack.node.accounts.bob);
  await page.getByTestId('nav-positions').click();
  await page.getByTestId('preset-MEDIUM').click();
  await page.getByTestId('mint-amount0').fill(wethIs0() ? '0.1' : '300');
  await page.getByTestId('mint-amount1').fill(wethIs0() ? '300' : '0.1');
  await expect(page.getByTestId('mint-preview')).toBeVisible();
  const submit = page.getByTestId('mint-submit');
  await expect(page.getByTestId('mint-quote-outdated')).toBeHidden();
  await page.clock.fastForward(61_000);
  await expect(page.getByTestId('mint-quote-outdated')).toBeVisible();
  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: 900 });
    for (const [lang, view] of COMBOS) {
      await setLang(page, lang);
      await setView(page, view);
      await expect(page.getByTestId('mint-quote-outdated')).toHaveText(LABEL[lang]);
      await expect(submit).toHaveText(REQUOTE[lang]);
      expect(await noHorizontalOverflow(page), `no horizontal overflow at ${size}px ${lang}/${view}`).toBe(true);
    }
  }
  await submit.click();
  await expect(page.getByTestId('mint-preview')).toBeVisible();
  await expect(page.getByTestId('mint-quote-outdated')).toBeHidden();
  await expect(submit).toHaveAttribute('data-outdated', 'false');
  expect(await requests(page), 'the outdated click rebuilt the preview; it did not reach the wallet').toHaveLength(0);
});
