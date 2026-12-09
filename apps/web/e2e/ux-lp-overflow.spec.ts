import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, fillMint, firstPosition, load, noHorizontalOverflow, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/**
 * P7-6c-4 G1: nothing in a position card (article.pos) or in the "Open a new position" card (mint-card) sticks out
 * past the card's edges, and the page never scrolls sideways. Checked at 320 and 360 px (and 768 / 1440 px),
 * vi and en, Easy and Expert, with the mint preview shown. Before the fix the "Add liquidity" button of a
 * position stuck out 9 px past the card at 360 px en (its inline-flex row could not wrap).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9545, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

type Offender = { card: string; el: string; text: string; pastRight: number; pastLeft: number };

/** Every rendered descendant of each card whose box goes past the card's right (or left) border edge by > 0.5 px. */
const offenders = (page: Page) =>
  page.evaluate(() => {
    const out: Offender[] = [];
    let maxPastRight = -Infinity; // the furthest right edge of any descendant, relative to its card's right edge (px)
    const cards = [...document.querySelectorAll<HTMLElement>('article.pos, [data-testid="mint-card"]')];
    for (const card of cards) {
      const c = card.getBoundingClientRect();
      for (const el of card.querySelectorAll<HTMLElement>('*')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue; // not rendered (closed fold, display:none tooltip)
        const pastRight = Math.round((r.right - c.right) * 100) / 100;
        const pastLeft = Math.round((c.left - r.left) * 100) / 100;
        maxPastRight = Math.max(maxPastRight, pastRight);
        if (pastRight > 0.5 || pastLeft > 0.5) {
          const name = `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : ''}`;
          out.push({ card: card.dataset['testid'] ?? '', el: `${name}${el.dataset['testid'] ? `[${el.dataset['testid']}]` : ''}`, text: (el.textContent ?? '').trim().slice(0, 40), pastRight, pastLeft });
        }
      }
    }
    return { cards: cards.length, maxPastRight, out };
  }) as Promise<{ cards: number; maxPastRight: number; out: Offender[] }>;

test('P7-6c-4: position cards and the mint card stay inside their edges at 320/360/768/1440 px (vi, en; Easy, Expert); no horizontal scroll', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page, {}, 'bob');
  await connect(page);
  await firstPosition(page);
  await fillMint(page);
  await expect(page.getByTestId('mint-preview')).toBeVisible();
  const report: Record<string, unknown> = {};
  const failures: string[] = [];
  for (const width of [320, 360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const lang of ['vi', 'en'] as const) {
      await setLang(page, lang);
      for (const view of ['easy', 'expert'] as const) {
        await setView(page, view);
        await page.waitForTimeout(150);
        const { cards, maxPastRight, out } = await offenders(page);
        const noScroll = await noHorizontalOverflow(page);
        const key = `${width}-${lang}-${view}`;
        report[key] = { cards, maxPastRight, offenders: out.length, noHorizontalScroll: noScroll };
        expect(cards, `${key}: the mint card and at least one position card are on the page`).toBeGreaterThanOrEqual(2);
        if (out.length > 0) failures.push(`${key}: ${JSON.stringify(out)}`);
        if (!noScroll) failures.push(`${key}: page scrolls horizontally`);
      }
    }
  }
  console.log('LPOVERFLOW', JSON.stringify(report));
  expect(failures, failures.join('\n')).toEqual([]);
});
