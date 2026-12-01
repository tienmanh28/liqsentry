import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installPriceShift } from './price-shift.ts';
import { connect, firstPosition, load, noHorizontalOverflow, posm, rejectTo, requests, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/**
 * R-09: increase / decrease / burn get the B-I5 gate of mint. When the pool price moves between the preview the user
 * opened and the click, the click-time plan's min / max amounts can differ from the ones shown. Above the slippage,
 * nothing goes to the wallet: the old and new amounts are shown and a second click is required.
 * The price move is simulated by shifting StateView.getSlot0 in the browser (the node is untouched); every wallet
 * request to the PositionManager is rejected, so no position changes between tests.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9465, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const KINDS = ['increase', 'decrease', 'burn'] as const;
type Kind = (typeof KINDS)[number];
const TITLE = {
  increase: { vi: 'Số token tối đa đã đổi', en: 'The maximum amounts changed' },
  decrease: { vi: 'Số token tối thiểu bạn nhận đã đổi', en: 'The minimum amounts you receive changed' },
  burn: { vi: 'Số token tối thiểu bạn nhận đã đổi', en: 'The minimum amounts you receive changed' },
} as const;
const CONFIRM = { vi: 'Đồng ý số mới & gửi', en: 'Accept new amounts & send' } as const;
const COMBOS = [
  ['vi', 'easy'],
  ['vi', 'expert'],
  ['en', 'easy'],
  ['en', 'expert'],
] as const;

/** Opens Liquidity, fills the row inputs, opens the preview of `kind` in Expert and returns the shown amounts. */
async function openPreview(page: Page, kind: Kind) {
  const shift = await installPriceShift(page, stack.node.rpc);
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  const id = await firstPosition(page);
  await setView(page, 'expert');
  const pos = page.getByTestId(`position-${id}`);
  await pos.getByTestId(`decrease-pct-${id}`).fill('50');
  await pos.locator('input.small').nth(1).fill('0.001');
  await pos.locator('input.small').nth(2).fill('1');
  const box = page.getByTestId(`lp-prev-${kind}-${id}`);
  await box.locator('summary').click();
  const a0 = page.getByTestId(`lp-prev-${kind}-${id}-amount0`);
  await expect(a0).toBeVisible();
  const shown = [await a0.innerText(), await page.getByTestId(`lp-prev-${kind}-${id}-amount1`).innerText()];
  return { shift, id, shown };
}

for (const kind of KINDS) {
  test(`R-09 control ${kind}: no price move -> the click goes straight to the wallet`, async ({ page }) => {
    const { id } = await openPreview(page, kind);
    await page.getByTestId(`${kind}-${id}`).click();
    await expect.poll(async () => (await requests(page)).length, `${kind} reached the wallet`).toBeGreaterThan(0);
    await expect(page.getByTestId(`lp-drift-${kind}-${id}`)).toHaveCount(0);
  });
}

for (const kind of KINDS) {
  test(`R-09 ${kind}: price moved above slippage -> old and new amounts shown, nothing sent, second click proceeds (VI/EN, Easy/Expert, 360/1440)`, async ({ page }) => {
    const { shift, id, shown } = await openPreview(page, kind);
    shift.ticks = 300; // ~3 % > the default 0.5 % slippage
    const button = page.getByTestId(`${kind}-${id}`);
    await button.click();
    const notice = page.getByTestId(`lp-drift-${kind}-${id}`);
    await expect(notice).toBeVisible();
    expect(await requests(page), 'the wallet was NOT opened on the first click').toHaveLength(0);
    await expect(page.getByTestId('tx-status'), 'no operation started on the first click').toHaveCount(0);
    const raw = await page.getByTestId(`lp-drift-${kind}-${id}-raw`).innerText();
    expect(raw).toContain(shown[0]);
    expect(raw).toContain(shown[1]);
    for (const size of [360, 1440] as const) {
      await page.setViewportSize({ width: size, height: 900 });
      for (const [lang, view] of COMBOS) {
        await setLang(page, lang);
        await setView(page, view);
        await expect(notice).toContainText(TITLE[kind][lang]);
        await expect(notice).not.toContainText(/MEV/i);
        await expect(button).toHaveText(CONFIRM[lang]);
        await expect(page.getByTestId(`lp-drift-${kind}-${id}-raw`)).toHaveCount(view === 'expert' ? 1 : 0);
        expect(await noHorizontalOverflow(page), `no horizontal overflow at ${size}px ${lang}/${view}`).toBe(true);
      }
    }
    expect(await requests(page), 'still nothing sent after switching language and mode').toHaveLength(0);
    // Second click, price unchanged since the notice: the user accepted the new amounts, so the operation starts.
    await button.click();
    await expect(page.getByTestId('tx-status')).toBeVisible();
    await expect(notice).toHaveCount(0);
  });
}

test('R-09: changing the row input clears the notice', async ({ page }) => {
  const { shift, id } = await openPreview(page, 'decrease');
  await setLang(page, 'en');
  shift.ticks = 300;
  await page.getByTestId(`decrease-${id}`).click();
  await expect(page.getByTestId(`lp-drift-decrease-${id}`)).toBeVisible();
  await page.getByTestId(`decrease-pct-${id}`).fill('40');
  await expect(page.getByTestId(`lp-drift-decrease-${id}`)).toHaveCount(0);
  await expect(page.getByTestId(`decrease-${id}`)).not.toHaveText(CONFIRM.en);
  expect(await requests(page)).toHaveLength(0);
});

test('R-09 Anvil PoC: a REAL swap by another account between the preview and the click -> decrease stops on the first click', async ({ page, browser }) => {
  test.setTimeout(240_000);
  // No browser-side price shift here: the pool price really moves on the node.
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  const id = await firstPosition(page);
  await setView(page, 'expert');
  await setLang(page, 'en');
  await page.getByTestId(`decrease-pct-${id}`).fill('50');
  await page.getByTestId(`lp-prev-decrease-${id}`).locator('summary').click();
  const a0 = page.getByTestId(`lp-prev-decrease-${id}-amount0`);
  await expect(a0).toBeVisible();
  const shown = [await a0.innerText(), await page.getByTestId(`lp-prev-decrease-${id}-amount1`).innerText()];

  const trader = await browser.newPage();
  await load(trader, {}, 'trader');
  await connect(trader);
  await trader.getByTestId('amount').fill('20');
  await trader.getByTestId('get-quote').click();
  await expect(trader.getByTestId('quote')).toBeVisible();
  await trader.getByTestId('swap-submit').click();
  await expect(trader.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED', { timeout: 90_000 });
  await trader.close();

  // bob's preview still shows the old numbers (nothing of bob's changed); the click rebuilds at the moved price.
  await expect(a0).toHaveText(shown[0] as string);
  await page.getByTestId(`decrease-${id}`).click();
  const notice = page.getByTestId(`lp-drift-decrease-${id}`);
  await expect(notice).toBeVisible();
  expect(await requests(page), 'the wallet was NOT opened on the first click').toHaveLength(0);
  const raw = await page.getByTestId(`lp-drift-decrease-${id}-raw`).innerText();
  expect(raw).toContain(shown[0]);
  expect(raw).toContain(shown[1]);
  // Second click: the user accepted the new minima; the plan reaches the wallet (rejected there, nothing mined).
  await page.getByTestId(`decrease-${id}`).click();
  await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(0);
  await expect(notice).toHaveCount(0);
});
