import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, firstPosition, load, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/** P5 L5: the Liquidity page at 360 px in Easy stays short; mandatory warnings stay visible; secondary text is collapsed. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9345, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const height = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollHeight);

test('Liquidity at 360 px Easy: folded secondary text, warnings visible, height reported', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await load(page, {}, 'bob');
  await connect(page);
  await firstPosition(page);
  await setLang(page, 'vi');
  await setView(page, 'easy');
  await page.waitForTimeout(300);
  const n = await page.locator('article.pos').count();
  const full = await height(page);
  const first = (await page.locator('article.pos').first().boundingBox())?.height ?? 0;
  // Per-position cost, to report a figure that does not depend on how many positions the fixture has.
  const oneEquiv = full - (n - 1) * first;
  console.log('LP360', JSON.stringify({ positions: n, full, firstPosition: Math.round(first), oneEquiv: Math.round(oneEquiv) }));
  // Folded, not removed: collapsed by default, content present in the DOM.
  for (const id of ['mint-help-fold', 'mint-steps-fold', 'lp-slippage-help', 'position-details-1', 'actions-help-fold-1']) {
    const d = page.getByTestId(id);
    await expect(d).toHaveCount(1);
    expect(await d.evaluate((e) => (e as HTMLDetailsElement).open)).toBe(false);
  }
  await expect(page.getByTestId('actions-help-1')).toBeHidden();
  // Mandatory content stays visible without opening anything.
  await expect(page.getByTestId('lp-exit-note')).toBeVisible();
  await expect(page.getByTestId('lp-prev-burn-1-warn')).toBeVisible();
  await expect(page.getByTestId('coverage')).toBeVisible();
  await expect(page.getByTestId('disclaimer')).toBeVisible();
  // Keyboard: a fold opens with Enter on its summary.
  await page.getByTestId('position-details-1').locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('liquidity-1')).toBeVisible();
  // Regression guard on the real height (2 positions in this fixture).
  expect(full).toBeLessThan(4100);
  // Owner target (< 3000 px) holds per single position; with 2 positions the real figure is `full`.
  expect(oneEquiv).toBeLessThan(3000);
});
