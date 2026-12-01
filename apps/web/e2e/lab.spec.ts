import { expect, test } from '@playwright/test';
import { openPath } from './activity-helpers.ts';

/** P6 G7: /lab shows the 11 scenarios of the shipped snapshot and the honest limits. No API, no chain, no Docker. */
const IDS = Array.from({ length: 11 }, (_, i) => `L${String(i + 1).padStart(2, '0')}`);
const FORBIDDEN = [/chống mev 100/i, /an toàn tuyệt đối/i, /mev-proof/i, /100% safe/i, /fully protected/i];

test('/lab: 11 scenarios, expected vs actual, TEST verdict, scope of validity and the three known limits (Easy)', async ({ page }) => {
  await openPath(page, '/lab');
  await expect(page.getByTestId('lab-header')).toBeVisible();
  for (const id of IDS) {
    const card = page.getByTestId(`scenario-${id}`);
    await expect(card).toBeVisible();
    await expect(page.getByTestId(`verdict-${id}`)).toHaveText(/TEST (PASS|FAIL)|PASS|FAIL/i);
    expect(await page.getByTestId(`checks-${id}`).locator('[data-testid="check-row"]').count(), `${id} has checks`).toBeGreaterThan(0);
  }
  await expect(page.locator('[data-testid^="scenario-L"]')).toHaveCount(11);
  await expect(page.getByTestId('lab-valid-for')).toContainText('200');
  await expect(page.getByTestId('lab-valid-for')).toContainText(/mock/i);
  await expect(page.getByTestId('lab-meta')).toContainText(/[0-9a-f]{7,}/); // the commit it was run on
  for (const ref of ['TH-024', 'TH-049', 'ADV-P4-02b']) await expect(page.getByTestId(`limit-${ref}`)).toBeVisible();
  await expect(page.getByTestId('lab-refresh')).toHaveCount(0); // refresh instructions are Expert
});

test('/lab Expert: receipts, measurements and the refresh instruction; mUSDC measurements are marked raw, never USD', async ({ page }) => {
  await openPath(page, '/lab', { mode: 'expert' });
  await expect(page.getByTestId('lab-refresh')).toContainText('p6_lab_run.sh');
  await expect(page.getByTestId('lab-raw-note')).toBeVisible();
  const body = await page.getByTestId('lab-view').innerText();
  expect(body).not.toMatch(/\$/); // no dollar value anywhere (the raw note itself names USD to deny it)
  expect(body).not.toMatch(/(?<![mM])USD(?!C)\s*[0-9]|[0-9]\s*USD\b/);
  await expect(page.locator('[data-testid^="measurements-L"]').first()).toBeVisible();
});

for (const lang of ['vi', 'en'] as const) {
  test(`/lab (${lang}): no safety claim, no "MEV-proof"; the text says it is a test on one fixture`, async ({ page }) => {
    await openPath(page, '/lab', { lang, mode: 'expert' });
    await expect(page.getByTestId('lab-not-proof')).toBeVisible();
    const text = await page.getByTestId('lab-view').innerText();
    for (const f of FORBIDDEN) expect(text).not.toMatch(f);
  });
}

test('/lab: a missing snapshot fails closed with a retry, no half-rendered page', async ({ page }) => {
  await page.route('**/lab-snapshot.json', (r) => r.fulfill({ status: 404, body: 'nope' }));
  await openPath(page, '/lab');
  await expect(page.getByTestId('lab-error')).toBeVisible();
  await expect(page.locator('[data-testid^="scenario-L"]')).toHaveCount(0);
  await expect(page.getByTestId('lab-retry')).toBeVisible();
});

test('/lab: a snapshot with a wrong shape is rejected (fail closed)', async ({ page }) => {
  await page.route('**/lab-snapshot.json', (r) => r.fulfill({ json: { version: 1, scenarios: [{ id: 'L01', verdict: 'PASS' }] } }));
  await openPath(page, '/lab');
  await expect(page.getByTestId('lab-error')).toBeVisible();
  await expect(page.locator('[data-testid^="scenario-L"]')).toHaveCount(0);
});

test('navigation: the nav buttons open /activity and /lab and the address bar follows; Back returns', async ({ page }) => {
  await openPath(page, '/');
  await page.getByTestId('nav-lab').click();
  await expect(page).toHaveURL(/\/lab$/);
  await expect(page.getByTestId('lab-view')).toBeVisible();
  await page.getByTestId('nav-activity').click();
  await expect(page).toHaveURL(/\/activity$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/lab$/);
  await expect(page.getByTestId('lab-view')).toBeVisible();
});
