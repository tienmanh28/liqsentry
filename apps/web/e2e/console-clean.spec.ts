import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { FakeApi } from './fake-api.ts';
import { installTestWallet } from './wallet.ts';

/**
 * P7-1 gate 4: the production build (vite preview) with a working chain and indexer API opens every page without a single
 * console error or warning and without a failed (>= 400) request. The icon (formerly /favicon.ico -> 404 in a headed browser) is
 * now the hand-drawn /favicon.svg linked from index.html; headless Chrome does not fetch icons, so the first test fetches it itself.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
const api = new FakeApi();
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9525, outFiles: [join(DIST, 'deployment.local.json')] });
  await api.start();
});
test.afterAll(async () => {
  stack?.stop();
  await api.stop();
});
test.beforeEach(() => api.reset());

type Seen = { console: string[]; failed: string[]; errors: string[] };
function watch(page: Page): Seen {
  const s: Seen = { console: [], failed: [], errors: [] };
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') s.console.push(`${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) s.failed.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  page.on('requestfailed', (r) => s.failed.push(`failed ${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('pageerror', (e) => s.errors.push(e.message));
  return s;
}

const PAGES: ReadonlyArray<{ path: string; ready: (p: Page) => Promise<void> }> = [
  {
    path: '/',
    ready: async (p) => {
      await expect(p.getByTestId('balance-in')).not.toHaveText(/—/);
      await p.getByTestId('amount').fill('0.01');
      await p.getByTestId('get-quote').click();
      await expect(p.getByTestId('quoted-amount')).toBeVisible();
    },
  },
  { path: '/positions', ready: async (p) => await expect(p.getByTestId('lp-layout').first()).toBeVisible() },
  { path: '/risk', ready: async (p) => await expect(p.getByTestId('risk-layout')).toBeVisible() },
  { path: '/activity', ready: async (p) => await expect(p.getByTestId('sync-badge')).toHaveAttribute('data-kind', 'synced') },
  { path: '/lab', ready: async (p) => await expect(p.locator('[data-testid^="scenario-L"]')).toHaveCount(11) },
];

test('the favicon is the hand-drawn SVG: linked from index.html, served 200 as image/svg+xml, no script inside', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
  const r = await request.get('/favicon.svg');
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toMatch(/^image\/svg\+xml/);
  const svg = await r.text();
  expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  expect(svg).not.toMatch(/<script|on[a-z]+=|href=|xlink|<image|<foreignObject/i);
});

for (const p of PAGES) {
  test(`${p.path}: opened directly, no console error or warning, no failed request`, async ({ page }) => {
    const seen = watch(page);
    await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: stack.node.accounts.trader, chainId: '0x7a69' });
    await page.goto(p.path);
    await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
    const connect = page.getByTestId('connect');
    if (await connect.isVisible()) await connect.click();
    await expect(page.getByTestId('account')).toBeVisible();
    await p.ready(page);
    expect(seen.failed, 'failed requests').toEqual([]);
    expect(seen.console, 'console errors / warnings').toEqual([]);
    expect(seen.errors, 'uncaught errors').toEqual([]);
  });
}
