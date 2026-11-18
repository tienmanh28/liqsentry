import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { collectOnce, connect, data, fillMint, firstPosition, load, noHorizontalOverflow, setView, termLayoutIssues, useStack } from './ux-lp-risk-helpers.ts';

/** P5 UX part 2 (Master Spec §3.M, FE-AC-17/19): glossary tooltips and 360/768/1440 responsive readability on all three pages. Screenshots are written OUTSIDE the repo only when P5UX_SHOTS is set. */
const DIST = join(import.meta.dirname, '..', 'dist');
const SHOTS = process.env['P5UX_SHOTS'];
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9085, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
  if (SHOTS !== undefined) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => stack?.stop());

// ------------------------------------------------------------------ FE-AC-17 for the new terms

test('FE-AC-17: new glossary tooltips (Liquidity, Risk & Activity) open with keyboard and touch', async ({ page, browser }) => {
  await load(page, {});
  await connect(page);
  await firstPosition(page);
  // L5: some glossary terms live in folded help; open every fold first (as a keyboard user would).
  for (const sum of await page.locator('details.fold > summary').all()) await sum.click();
  for (const [k, text] of [
    ['collect', 'Chuyển phí swap'],
    ['lp-nft', 'NFT đại diện'],
    ['position-manager', 'PositionManager'],
  ] as const) {
    const term = page.getByTestId(`term-${k}`).first().locator('button');
    const tip = page.getByTestId(`tip-${k}`).first();
    await term.focus();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(text);
    expect(await term.getAttribute('aria-describedby')).toBe(await tip.getAttribute('id'));
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
    await term.focus();
    await page.keyboard.press('Tab'); // moving focus away closes it
    await expect(tip).toBeHidden();
  }
  // A real mouse: hover opens, leaving closes.
  const hov = page.getByTestId('term-collect').first();
  await hov.hover();
  await expect(page.getByTestId('tip-collect').first()).toBeVisible();
  await page.getByTestId('positions-card').locator('h2').hover();
  await expect(page.getByTestId('tip-collect').first()).toBeHidden();

  await page.getByTestId('nav-risk').click();
  for (const [k, text] of [
    ['risk-signal', 'không phải bằng chứng tấn công'],
    ['block', 'Số block'],
    ['confidence', 'exact'],
  ] as const) {
    const term = page.getByTestId(`term-${k}`).first().locator('button');
    const tip = page.getByTestId(`tip-${k}`).first();
    await term.focus();
    await expect(tip).toContainText(text);
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
  }

  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  const m = await ctx.newPage();
  await load(m, 'none');
  await m.getByTestId('nav-risk').click();
  const mt = m.getByTestId('term-tx-hash').first().locator('button');
  await mt.scrollIntoViewIfNeeded();
  await mt.tap();
  await expect(m.getByTestId('tip-tx-hash').first()).toBeVisible();
  expect(await noHorizontalOverflow(m)).toBe(true); // regression: a translated tooltip used to add 8 px
  await m.waitForTimeout(500);
  await expect(m.getByTestId('tip-tx-hash').first()).toBeVisible(); // regression: a tap used to close it again at once
  expect(await noHorizontalOverflow(m)).toBe(true);
  await m.getByTestId('risk-card').locator('h2').tap();
  await expect(m.getByTestId('tip-tx-hash').first()).toBeHidden();
  await ctx.close();
});

// ------------------------------------------------------------------ FE-AC-19 on all three pages

async function prepareAllPages(browser: Browser, width: number) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  await load(page, {});
  await connect(page);
  const id = await firstPosition(page);
  await collectOnce(page, id); // one Activity row
  return { ctx, page, id };
}

for (const width of [360, 768, 1440]) {
  test(`FE-AC-19: no horizontal overflow at ${width}px on Swap, Liquidity and Risk & Activity in both modes`, async ({ browser }) => {
    const { ctx, page, id } = await prepareAllPages(browser, width);
    for (const v of ['easy', 'expert'] as const) {
      await setView(page, v);
      for (const tab of ['swap', 'positions', 'risk'] as const) {
        await page.getByTestId(`nav-${tab}`).click();
        if (tab === 'swap') {
          // The Swap form is remounted (empty) each time the tab opens: quote again.
          await expect(page.getByTestId('swap-layout')).toHaveAttribute('data-view', v);
          await page.getByTestId('amount').fill('0.25');
          await page.getByTestId('get-quote').click();
          await expect(page.getByTestId('quote')).toBeVisible();
        }
        if (tab === 'swap' && v === 'expert') await expect(page.getByTestId('raw-calldata-hash')).toBeVisible();
        if (tab === 'positions') {
          await expect(page.getByTestId(`position-${id}`)).toBeVisible();
          await fillMint(page); // the form is remounted (empty) each time the tab opens
          await expect(page.getByTestId('mint-preview')).toBeVisible();
          if (v === 'expert') await expect(page.getByTestId('mint-raw-hash')).toBeVisible();
          for (const b of [`collect-${id}`, `decrease-${id}`, `burn-${id}`, 'mint-submit', 'preset-MEDIUM']) {
            const box = await page.getByTestId(b).boundingBox();
            expect(box?.height ?? 0, `${b} height`).toBeGreaterThanOrEqual(44);
          }
        }
        if (tab === 'risk') {
          await expect(page.getByTestId('activity-row').first()).toBeVisible();
          const copy = await page.locator('[data-testid^="activity-hash-"]').first().getByRole('button').boundingBox();
          expect(copy?.height ?? 0, 'copy button height').toBeGreaterThanOrEqual(44);
        }
        expect(await noHorizontalOverflow(page), `${tab} ${v} ${width}`).toBe(true);
        if (SHOTS !== undefined) await page.screenshot({ path: join(SHOTS, `${tab === 'positions' ? 'liquidity' : tab}-${width}-${v}.png`), fullPage: true });
        expect(await termLayoutIssues(page), `${tab} ${v} ${width}: tooltips inside the viewport, Term labels left-aligned`).toEqual([]);
      }
    }
    await ctx.close();
  });
}

// ------------------------------------------------------------------ FE-AC-19 readability (Owner addendum 18/11)

/**
 * At 360 px in Expert mode every value of a label–value table must be readable: each value element
 * is at least 60 % of its table's width (no 3–4 character columns), and the "Raw details" block is
 * shorter than two viewport heights (long values are clipped head…tail with a copy button).
 */
async function readability(page: Page, table: string) {
  return page.getByTestId(table).evaluate((root) => {
    const kv = root.matches('.kv') ? root : root.querySelector('.kv');
    if (kv === null) return { ok: false, worst: 0, count: 0, height: 0 };
    const w = kv.getBoundingClientRect().width;
    const values = Array.from(kv.children).filter((_, i) => i % 2 === 1);
    const ratios = values.map((v) => v.getBoundingClientRect().width / w);
    const fonts = Array.from(kv.querySelectorAll('.mono')).map((m) => Number.parseFloat(getComputedStyle(m).fontSize));
    return { ok: true, worst: Math.min(...ratios), count: values.length, height: root.getBoundingClientRect().height, minFont: Math.min(...fonts) };
  });
}

test('FE-AC-19 readability: at 360px Expert, every raw value is >= 60% of its table and Raw details < 2 viewports', async ({ browser }) => {
  const vh = 780;
  const ctx = await browser.newContext({ viewport: { width: 360, height: vh } });
  const page = await ctx.newPage();
  await load(page, {});
  await connect(page);
  await setView(page, 'expert');
  await page.getByTestId('amount').fill('0.25');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('raw-calldata-hash')).toBeVisible();
  const report: Record<string, unknown> = {};
  for (const table of ['raw-details', 'pool-raw']) {
    const r = await readability(page, table);
    report[table] = r;
    expect(r.ok && r.count >= 3, `${table} has values`).toBe(true);
    expect(r.worst, `${table}: narrowest value / table width`).toBeGreaterThanOrEqual(0.6);
    expect(r.minFont ?? 0, `${table}: mono font px`).toBeGreaterThanOrEqual(12);
  }
  const raw = (report['raw-details'] as { height: number }).height;
  expect(raw, 'Raw details height').toBeLessThan(2 * vh);
  // Clipped display, full value behind the copy button.
  const cd = page.getByTestId('raw-calldata');
  expect(((await cd.locator('.copyval-text').textContent()) ?? '').length).toBeLessThan(((await cd.getAttribute('data-value')) ?? '').length);
  if (SHOTS !== undefined) await page.getByTestId('raw-details').screenshot({ path: join(SHOTS, 'swap-360-expert-raw.png') });

  const id = await firstPosition(page);
  await fillMint(page);
  await expect(page.getByTestId('mint-raw-hash')).toBeVisible();
  for (const table of ['mint-raw', `position-raw-${id}`]) {
    const r = await readability(page, table);
    report[table] = r;
    expect(r.worst, `${table}: narrowest value / table width`).toBeGreaterThanOrEqual(0.6);
    expect(r.minFont ?? 0, `${table}: mono font px`).toBeGreaterThanOrEqual(12);
  }
  expect((report['mint-raw'] as { height: number }).height, 'mint Raw details height').toBeLessThan(2 * vh);
  if (SHOTS !== undefined) await page.getByTestId('mint-raw').screenshot({ path: join(SHOTS, 'liquidity-360-expert-raw.png') });
  console.log(JSON.stringify({ FE_AC_19_READABILITY_360: report }));
  await ctx.close();
});

// ------------------------------------------------------------------ FE-AC-19 with the L2 previews open (3b)

for (const width of [360, 768, 1440]) {
  test(`FE-AC-19: no horizontal overflow at ${width}px with the increase/decrease/collect/burn previews open, both modes`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { ctx, page, id } = await prepareAllPages(browser, width);
    await page.getByTestId('nav-positions').click();
    const pos = page.getByTestId(`position-${id}`);
    await expect(pos).toBeVisible();
    await pos.locator('input.small').nth(1).fill('0.001');
    await pos.locator('input.small').nth(2).fill('1');
    await pos.getByTestId(`decrease-pct-${id}`).fill('25');
    for (const v of ['easy', 'expert'] as const) {
      await setView(page, v);
      for (const kind of ['collect', 'decrease', 'increase', 'burn'] as const) {
        const box = page.getByTestId(`lp-prev-${kind}-${id}`);
        if ((await box.getAttribute('open')) === null) await box.locator('summary').click();
        await expect(box).toHaveAttribute('open', '');
        // the body is really built (hash in Expert, plain summary in Easy), not an empty shell
        await expect(page.getByTestId(`lp-prev-${kind}-${id}-${v === 'expert' ? 'hash' : 'summary'}`)).toBeVisible();
      }
      expect(await noHorizontalOverflow(page), `previews open ${v} ${width}`).toBe(true);
      expect(await termLayoutIssues(page), `previews open ${v} ${width}: tooltips inside the viewport`).toEqual([]);
      if (SHOTS !== undefined) await page.screenshot({ path: join(SHOTS, `liquidity-previews-${width}-${v}.png`), fullPage: true });
    }
    await ctx.close();
  });
}
