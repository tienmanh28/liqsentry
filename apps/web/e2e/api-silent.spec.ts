import { expect, test } from '@playwright/test';
import { openPath } from './activity-helpers.ts';
import { FakeApi } from './fake-api.ts';

/**
 * P7-E1: the history page keeps the last answer when the API stops answering. The age of that answer must keep growing: the page polls every
 * 10 s, and a poll that failed brought nothing new. Before the fix each failed poll reset the age, so "in sync" stayed for ever.
 */
const api = new FakeApi();
test.beforeAll(() => api.start());
test.afterAll(() => api.stop());
test.beforeEach(() => api.reset());

test('the API goes silent after "in sync": a minute later the page says the data may be outdated, and it recovers with the API', async ({ page }) => {
  await page.clock.install();
  await openPath(page, '/activity');
  const badge = page.getByTestId('sync-badge');
  await expect(badge).toHaveAttribute('data-kind', 'synced');
  api.down = true;
  for (let i = 0; i < 8; i++) {
    const poll = page.waitForEvent('requestfailed', (r) => r.url().includes('/v1/sync'));
    await page.clock.runFor(10_000);
    await poll;
  }
  await expect(badge).toHaveAttribute('data-kind', 'stale');
  await expect(page.getByTestId('flag-outdated')).toBeVisible();
  api.down = false;
  const back = page.waitForResponse((r) => r.url().includes('/v1/sync') && r.ok());
  await page.clock.runFor(10_000);
  await back;
  await expect(badge).toHaveAttribute('data-kind', 'synced');
});
