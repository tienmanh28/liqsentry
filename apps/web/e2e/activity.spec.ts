import { expect, test } from '@playwright/test';
import { OWNER, errorBodyFixture, metaFixture } from '../test/fixtures/api.ts';
import { FakeApi, HOSTILE } from './fake-api.ts';
import { openPath, pwned } from './activity-helpers.ts';

/** P6 G7: /activity against a light fake API (node:http, no Docker, no PostgreSQL) that serves the real response shapes. */
const api = new FakeApi();
test.beforeAll(() => api.start());
test.afterAll(() => api.stop());
test.beforeEach(() => api.reset());

const rows = (page: import('@playwright/test').Page) => page.getByTestId('swap-row');

test('list + keyset paging: 20, 40, 45 rows, then the end; no more button at the end', async ({ page }) => {
  await openPath(page, '/activity');
  await expect(page.getByTestId('sync-badge')).toHaveAttribute('data-kind', 'synced');
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByTestId('list-count')).toContainText('20');
  await page.getByTestId('load-more').click();
  await expect(rows(page)).toHaveCount(40);
  await page.getByTestId('load-more').click();
  await expect(rows(page)).toHaveCount(45);
  await expect(page.getByTestId('list-end')).toBeVisible();
  await expect(page.getByTestId('load-more')).toHaveCount(0);
  // every page after the first carried the cursor of the previous one, the scope of /v1/sync, and the page size
  const swaps = api.hits.filter((h) => h.includes('/swaps?'));
  expect(swaps).toHaveLength(3);
  expect(swaps[1]).toContain('cursor=r7.20');
  expect(swaps[2]).toContain('cursor=r7.40');
  expect(swaps[0]).toMatch(/chainId=31337&deploymentId=d-0123abcd/);
});

test('liquidity and positions tabs page too; positions need a valid owner address', async ({ page }) => {
  await openPath(page, '/activity');
  await page.getByTestId('tab-liquidity').click();
  await expect(page.getByTestId('liquidity-row')).toHaveCount(20);
  await page.getByTestId('tab-positions').click();
  await expect(page.getByTestId('position-row')).toHaveCount(0);
  await page.getByTestId('owner-input').fill('not an address');
  await expect(page.getByTestId('owner-input')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('owner-input').fill(OWNER);
  await expect(page.getByTestId('position-row')).toHaveCount(20);
  expect(api.hits.some((h) => h.startsWith('/v1/positions?') && h.includes(`owner=${OWNER}`))).toBe(true);
});

test('empty list: an honest empty state, no table', async ({ page }) => {
  api.total = 0;
  await openPath(page, '/activity');
  await expect(page.getByTestId('no-pools')).toBeVisible();
  await expect(page.getByTestId('swaps-table')).toHaveCount(0);
});

type Case = { name: string; meta: Record<string, unknown>; kind: string; flag: boolean; hidden: boolean; lag: 'zero' | 'unavailable' | 'number' };
const STATES: Case[] = [
  { name: 'stale heartbeat', meta: { syncStatus: 'STALE', worker: { stale: true, ageSeconds: 500, lagBlocks: null } }, kind: 'stale', flag: true, hidden: false, lag: 'unavailable' },
  { name: 'node_behind (waiting for the node)', meta: { syncStatus: 'WAITING_FOR_NODE', worker: { lagBlocks: null } }, kind: 'waiting_for_node', flag: false, hidden: false, lag: 'unavailable' },
  { name: 'node_flapping (unstable node)', meta: { syncStatus: 'NODE_UNSTABLE', worker: { lagBlocks: '3' } }, kind: 'node_unstable', flag: false, hidden: false, lag: 'unavailable' },
  { name: 'DEGRADED (stale-data flag)', meta: { syncStatus: 'DEGRADED', worker: { lagBlocks: '9' } }, kind: 'degraded', flag: true, hidden: false, lag: 'unavailable' },
  { name: 'LIM-16: DEGRADED with the frozen lag 0 of the incident shows "unknown", not 0', meta: { syncStatus: 'DEGRADED', worker: { lagBlocks: '0' } }, kind: 'degraded', flag: true, hidden: false, lag: 'unavailable' },
  { name: 'catching up', meta: { syncStatus: 'CATCHING_UP', worker: { lagBlocks: '40' } }, kind: 'catching_up', flag: false, hidden: false, lag: 'number' },
  { name: 'RESYNC_REQUIRED (needs resync, no data)', meta: { syncStatus: 'RESYNC_REQUIRED', coverage: 'unavailable' }, kind: 'resync_required', flag: false, hidden: true, lag: 'unavailable' },
  { name: 'unknown lag is never shown as 0', meta: { worker: { lagBlocks: null } }, kind: 'unknown', flag: true, hidden: false, lag: 'unavailable' },
];
for (const c of STATES) {
  test(`sync state: ${c.name}`, async ({ page }) => {
    api.meta = c.meta;
    await openPath(page, '/activity');
    const badge = page.getByTestId('sync-badge');
    await expect(badge).toHaveAttribute('data-kind', c.kind);
    await expect(page.getByTestId('flag-outdated')).toHaveCount(c.flag ? 1 : 0);
    await expect(page.getByTestId('data-hidden')).toHaveCount(c.hidden ? 1 : 0);
    await expect(page.getByTestId('history-card')).toHaveCount(c.hidden ? 0 : 1);
    const lag = (await page.getByTestId('sync-lag').innerText()).trim();
    if (c.lag === 'unavailable') expect(lag).not.toMatch(/\d/); // LIM-16: unknown is text ("chưa xác định" / "unknown"), never a number
    if (c.lag === 'number') expect(lag).toMatch(/\d/);
    if (c.kind !== 'resync_required') await expect(rows(page)).toHaveCount(20);
  });
}

test('503 RESYNC_REQUIRED on /v1/sync with a bare meta: the page says "needs resync" and shows no data', async ({ page }) => {
  api.syncFail = { status: 503, body: errorBodyFixture('RESYNC_REQUIRED', 'the index must be rebuilt', { retryable: true, meta: { apiVersion: '1', syncStatus: 'RESYNC_REQUIRED' } }) };
  await openPath(page, '/activity');
  await expect(page.getByTestId('sync-failure')).toHaveAttribute('data-kind', 'resync_required');
  await expect(page.getByTestId('history-card')).toHaveCount(0);
});

test('503 NOT_READY on a data route: a "not ready, retry" notice, the sync badge stays', async ({ page }) => {
  api.dataFail = { status: 503, body: errorBodyFixture('NOT_READY', 'starting', { retryable: true }) };
  await openPath(page, '/activity');
  await expect(page.getByTestId('pools-failure')).toHaveAttribute('data-kind', 'not_ready');
  await expect(page.getByTestId('pools-failure-retry')).toBeEnabled();
  api.dataFail = null;
  await page.getByTestId('pools-failure-retry').click();
  await expect(rows(page)).toHaveCount(20);
});

test('429 with Retry-After: the retry button counts down and is disabled until then', async ({ page }) => {
  api.dataFail = { status: 429, body: errorBodyFixture('RATE_LIMITED', 'slow down', { retryable: true }), headers: { 'Retry-After': '2' } };
  await openPath(page, '/activity');
  const retry = page.getByTestId('pools-failure-retry');
  await expect(page.getByTestId('pools-failure')).toHaveAttribute('data-kind', 'rate_limited');
  await expect(retry).toBeDisabled();
  api.dataFail = null;
  await expect(retry).toBeEnabled({ timeout: 6_000 });
});

test('connection lost: "cannot reach the indexer", never an empty list or zeros; recovers on retry', async ({ page }) => {
  api.down = true;
  await openPath(page, '/activity');
  await expect(page.getByTestId('sync-failure')).toHaveAttribute('data-kind', 'offline');
  await expect(page.getByTestId('history-card')).toHaveCount(0);
  await expect(page.getByTestId('list-empty')).toHaveCount(0);
  api.down = false;
  await page.getByTestId('sync-failure-retry').click();
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByTestId('sync-failure')).toHaveCount(0);
});

test('revision change under the cursor: 409 STALE_CURSOR restarts the list (first page again), it never appends mixed data', async ({ page }) => {
  await openPath(page, '/activity');
  await expect(rows(page)).toHaveCount(20);
  api.bump();
  await page.getByTestId('load-more').click();
  await expect(page.getByTestId('restarted')).toBeVisible();
  await expect(rows(page)).toHaveCount(20); // the first page of the new revision, not 40
  await expect(page.getByTestId('swaps-list')).toHaveAttribute('data-status', 'ready');
});

test('wrong-schema answer: "unexpected answer" notice, nothing from that page is rendered, no HTML injected', async ({ page }) => {
  api.wrongSchema = true;
  await openPath(page, '/activity');
  await expect(page.getByTestId('list-failure')).toHaveAttribute('data-kind', 'bad_response');
  await expect(rows(page)).toHaveCount(0);
  expect(await page.locator('main img, main script').count()).toBe(0);
  expect(await pwned(page)).toBeUndefined();
});

test('hostile text (HTML/script) from the API is rendered as text only', async ({ page }) => {
  api.hostile = true;
  api.dataFail = { status: 400, body: errorBodyFixture('INVALID_INPUT', HOSTILE, { meta: metaFixture() }) };
  await openPath(page, '/activity', { mode: 'expert' });
  await expect(page.getByTestId('worker-error')).toContainText('<img src=x');
  await expect(page.getByTestId('methodology').first()).toContainText('<script>');
  await expect(page.getByTestId('pools-failure-message')).toContainText('<img src=x');
  expect(await page.locator('main img, main script').count()).toBe(0);
  expect(await pwned(page)).toBeUndefined();
});
