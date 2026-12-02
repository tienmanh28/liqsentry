import { expect, test, type Page, type Route } from '@playwright/test';
import { STRINGS } from '../src/i18n/strings.ts';
import { openPath, type Lang } from './activity-helpers.ts';

/**
 * P7-1 gate 2: code-splitting of the pages. Swap (the first page) is in the main chunk; Positions, Risk, Activity and Lab are
 * separate chunks fetched when their tab opens. While a chunk is on its way the page says so, and if it cannot be fetched the user
 * gets a clear VI/EN message with Retry and Reload instead of a blank page. Other tabs keep working.
 */
const ROUTE_CHUNK = /\/assets\/(PositionsView|RiskActivityView|ActivityView|LabView)-[^/]+\.js$/;
const LAB_CHUNK = /\/assets\/LabView-[^/]+\.js$/;

function chunkRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (r) => {
    const m = ROUTE_CHUNK.exec(new URL(r.url()).pathname);
    if (m?.[1] !== undefined) seen.push(m[1]);
  });
  return seen;
}

test('first load of / fetches no page chunk; opening a tab fetches only that page', async ({ page }) => {
  const seen = chunkRequests(page);
  await openPath(page, '/');
  await expect(page.getByTestId('token-in')).toBeVisible();
  expect(seen).toEqual([]);
  await page.getByTestId('nav-lab').click();
  await expect(page.getByTestId('lab-header')).toBeVisible();
  expect(seen).toEqual(['LabView']);
});

for (const lang of ['vi', 'en'] as const satisfies readonly Lang[]) {
  test(`(${lang}) a slow page chunk shows the loading text, then the page`, async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((ok) => (release = ok));
    await page.route(LAB_CHUNK, async (r: Route) => {
      await held;
      await r.continue();
    });
    await openPath(page, '/', { lang });
    await page.getByTestId('nav-lab').click();
    const loading = page.getByTestId('chunk-loading');
    await expect(loading).toHaveText(STRINGS['chunk.loading'][lang]);
    await expect(loading).toHaveAttribute('role', 'status');
    release();
    await expect(page.getByTestId('lab-header')).toBeVisible();
    await expect(loading).toHaveCount(0);
  });

  test(`(${lang}) a page chunk that cannot be fetched shows a clear error with Retry; Retry loads it once the network is back`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let fail = true;
    await page.route(LAB_CHUNK, (r: Route) => (fail ? r.abort('failed') : r.continue()));
    await openPath(page, '/', { lang });
    await page.getByTestId('nav-lab').click();
    const box = page.getByTestId('chunk-error');
    await expect(box).toBeVisible();
    await expect(box).toHaveAttribute('role', 'alert');
    await expect(box.locator('p')).toHaveText(STRINGS['chunk.error'][lang]);
    await expect(page.getByTestId('chunk-retry')).toHaveText(STRINGS['chunk.retry'][lang]);
    await expect(page.getByTestId('chunk-reload')).toHaveText(STRINGS['chunk.reload'][lang]);
    await expect(page.getByTestId('lab-header')).toHaveCount(0);

    // the rest of the app still works: back to Swap and again to the failed page
    await page.getByTestId('nav-swap').click();
    await expect(page.getByTestId('token-in')).toBeVisible();
    await expect(box).toHaveCount(0);
    await page.getByTestId('nav-lab').click();
    await expect(box).toBeVisible();

    fail = false;
    await page.getByTestId('chunk-retry').click();
    await expect(page.getByTestId('lab-header')).toBeVisible();
    await expect(box).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    // no uncaught chunk error (the fake config's RPC 127.0.0.1:9 is unreachable on purpose, so viem errors of the Swap page are not counted)
    expect(errors.filter((m) => /dynamically imported module|LabView|chunk/i.test(m))).toEqual([]);
  });
}

test('Reload on the chunk error reloads the document and the page then loads', async ({ page }) => {
  let fail = true;
  await page.route(LAB_CHUNK, (r: Route) => (fail ? r.abort('failed') : r.continue()));
  await openPath(page, '/lab');
  await expect(page.getByTestId('chunk-error')).toBeVisible();
  fail = false;
  await Promise.all([page.waitForEvent('load'), page.getByTestId('chunk-reload').click()]);
  await expect(page.getByTestId('lab-header')).toBeVisible();
});
