import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, firstPosition, load, posm, rejectTo, requests, setLang, useStack } from './ux-lp-risk-helpers.ts';

/** P5 L7: the typed values of a position row survive the list reload that follows a rejected send. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9325, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

test('L7: row inputs survive a list reload after a wallet rejection (keyed by tokenId); a confirmed send resets them', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  const id = await firstPosition(page);
  await setLang(page, 'en');
  const pos = page.getByTestId(`position-${id}`);
  const inc0 = pos.locator('input.small').nth(1);
  const inc1 = pos.locator('input.small').nth(2);
  const pct = pos.getByTestId(`decrease-pct-${id}`);
  await inc0.fill('0.001');
  await inc1.fill('1');
  await pct.fill('25');
  // Count the times the position row is torn down by a reload.
  await page.evaluate((tid) => {
    const w = window as unknown as { __rowRemovals: number };
    w.__rowRemovals = 0;
    new MutationObserver((muts) => {
      for (const m of muts) m.removedNodes.forEach((n) => {
        if (n instanceof HTMLElement && (n.matches(`[data-testid="position-${tid}"]`) || n.querySelector(`[data-testid="position-${tid}"]`))) w.__rowRemovals++;
      });
    }).observe(document.body, { childList: true, subtree: true });
  }, id);
  const removals = () => page.evaluate(() => (window as unknown as { __rowRemovals: number }).__rowRemovals);

  for (const kind of ['decrease', 'increase'] as const) {
    const before = (await requests(page)).length;
    const r0 = await removals();
    await page.getByTestId(`${kind}-${id}`).click();
    await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(before);
    await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
    await expect.poll(removals, { message: 'the list must have reloaded (row remounted)' }).toBeGreaterThan(r0);
    await expect(page.getByTestId(`position-${id}`)).toBeVisible();
    await expect(inc0).toHaveValue('0.001');
    await expect(inc1).toHaveValue('1');
    await expect(pct).toHaveValue('25');
  }

  // A confirmed send resets the row to its defaults.
  await rejectTo(page, '');
  await page.getByTestId(`decrease-${id}`).click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED');
  await expect(page.getByTestId(`position-${id}`)).toBeVisible();
  await expect(pct).toHaveValue('50');
  await expect(inc0).toHaveValue('');
  await expect(inc1).toHaveValue('');
});
