import { expect, test, type Page } from '@playwright/test';
import { FakeApi } from './fake-api.ts';
import { noHorizontalOverflow, openPath, type Lang, type Mode } from './activity-helpers.ts';
import { termLayoutIssues } from './ux-lp-risk-helpers.ts';
import { OWNER } from '../test/fixtures/api.ts';

/** P6 G7 UX: Easy/Expert x VI/EN, 360/768/1440 px, keyboard and touch on /activity (light fake API, no Docker). */
const api = new FakeApi();
test.beforeAll(() => api.start());
test.afterAll(() => api.stop());
test.beforeEach(() => api.reset());

const COMBOS: [Mode, Lang][] = [['easy', 'vi'], ['easy', 'en'], ['expert', 'vi'], ['expert', 'en']];
const WIDTHS = [360, 768, 1440] as const;
const rows = (p: Page) => p.getByTestId('swap-row');

test('Easy/Expert x VI/EN: same data, same requests, same warnings; only the amount of detail and the language change', async ({ page }) => {
  api.meta = { syncStatus: 'DEGRADED', worker: { lagBlocks: '9' } };
  const seen: Record<string, { hits: string[]; kind: string | null; cols: number; texts: string[] }> = {};
  for (const [mode, lang] of COMBOS) {
    api.hits = [];
    await openPath(page, '/activity', { mode, lang });
    await expect(rows(page)).toHaveCount(20);
    await expect(page.getByTestId('activity-view')).toHaveAttribute('data-view', mode);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.getByTestId('flag-outdated')).toBeVisible(); // the warning is the same in both modes
    await expect(page.getByTestId('sync-revision')).toHaveCount(mode === 'expert' ? 1 : 0);
    seen[`${mode}-${lang}`] = {
      hits: [...api.hits].sort(),
      kind: await page.getByTestId('sync-badge').getAttribute('data-kind'),
      cols: await page.locator('[data-testid="swaps-table"] thead th').count(),
      texts: [await page.getByTestId('sync-text').innerText(), await page.getByTestId('flag-outdated').innerText()],
    };
  }
  const s = (k: string) => seen[k] as NonNullable<(typeof seen)[string]>;
  expect(s('easy-vi').hits).toEqual(s('expert-en').hits); // the display mode never changes what is requested
  expect(new Set(Object.values(seen).map((v) => v.kind))).toEqual(new Set(['degraded']));
  expect(s('expert-vi').cols).toBeGreaterThan(s('easy-vi').cols);
  expect(s('easy-vi').cols).toBe(s('easy-en').cols);
  expect(s('easy-vi').texts).not.toEqual(s('easy-en').texts); // translated
  expect(s('easy-vi').texts).toEqual(s('expert-vi').texts); // the warning is not softened in Easy
});

for (const width of WIDTHS) {
  for (const [mode, lang] of COMBOS) {
    test(`no horizontal overflow, tooltips inside the viewport: ${width}px ${mode} ${lang}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await ctx.newPage();
      api.meta = { syncStatus: 'DEGRADED', worker: { lagBlocks: '9' } };
      await openPath(page, '/activity', { mode, lang });
      await expect(rows(page)).toHaveCount(20);
      expect(await noHorizontalOverflow(page), 'swaps').toBe(true);
      await page.getByTestId('tab-liquidity').click();
      await expect(page.getByTestId('liquidity-row')).toHaveCount(20);
      expect(await noHorizontalOverflow(page), 'liquidity').toBe(true);
      await page.getByTestId('tab-positions').click();
      await page.getByTestId('owner-input').fill(OWNER);
      await expect(page.getByTestId('position-row')).toHaveCount(20);
      expect(await noHorizontalOverflow(page), 'positions').toBe(true);
      expect(await termLayoutIssues(page), 'tooltips').toEqual([]);
      await openPath(page, '/lab', { mode, lang });
      await expect(page.getByTestId('lab-view')).toBeVisible();
      await expect(page.getByTestId('scenario-L11')).toBeVisible();
      expect(await noHorizontalOverflow(page), 'lab').toBe(true);
      await ctx.close();
    });
  }
}

test('keyboard: tabs, pool select and owner input have names and are reached in visual order; Enter switches the tab', async ({ page }) => {
  await openPath(page, '/activity');
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByRole('group', { name: /.+/ }).filter({ has: page.getByTestId('tab-swaps') })).toBeVisible();
  await expect(page.getByTestId('pool-select')).toHaveAccessibleName(/.+/);
  await page.getByTestId('tab-swaps').focus();
  const order: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    order.push((await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '')) || 'other');
  }
  expect(order.slice(0, 3)).toEqual(['tab-liquidity', 'tab-positions', 'pool-select']);
  await page.getByTestId('tab-positions').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('owner-input')).toHaveAccessibleName(/.+/);
  await expect(page.getByTestId('owner-input')).toHaveAttribute('aria-describedby', /.+/);
  await page.getByTestId('tab-swaps').focus();
  await page.keyboard.press('Space');
  await expect(rows(page)).toHaveCount(20);
});

test('keyboard: tx hash copy button works from the keyboard and copies the FULL value', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await openPath(page, '/activity');
  const copy = page.getByTestId('swap-hash-0-copy');
  await copy.focus();
  await page.keyboard.press('Enter');
  const full = await page.getByTestId('swap-hash-0').getAttribute('data-value');
  expect(full).toMatch(/^0x[0-9a-f]{64}$/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(full);
  await ctx.close();
});

test('FE-AC-17 on /activity: glossary tooltips open with keyboard focus and Escape closes them', async ({ page }) => {
  await openPath(page, '/activity');
  for (const [k, text] of [['tx-hash', /hash|băm/i], ['tick-range', /tick/i], ['lp-nft', /NFT/]] as const) {
    const term = page.getByTestId(`term-${k}`).first().locator('button');
    const tip = page.getByTestId(`tip-${k}`).first();
    await term.focus();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(text);
    expect(await term.getAttribute('aria-describedby')).toBe(await tip.getAttribute('id'));
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
  }
});

test('FE-AC-17 on /activity: a tap opens a tooltip at 360 px, it stays open, adds no horizontal scroll, and a tap elsewhere closes it', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  const m = await ctx.newPage();
  await openPath(m, '/activity');
  const term = m.getByTestId('term-tx-hash').first().locator('button');
  await term.scrollIntoViewIfNeeded();
  await term.tap();
  const tip = m.getByTestId('tip-tx-hash').first();
  await expect(tip).toBeVisible();
  expect(await noHorizontalOverflow(m)).toBe(true);
  await m.waitForTimeout(500);
  await expect(tip).toBeVisible();
  await m.getByTestId('activity-card').locator('h2').tap();
  await expect(tip).toBeHidden();
  await ctx.close();
});

test('touch: the load-more button and the tabs are tappable at 360 px', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  const m = await ctx.newPage();
  await openPath(m, '/activity');
  await expect(rows(m)).toHaveCount(20);
  await m.getByTestId('load-more').tap();
  await expect(rows(m)).toHaveCount(40);
  await m.getByTestId('tab-liquidity').tap();
  await expect(m.getByTestId('liquidity-row')).toHaveCount(20);
  await ctx.close();
});
