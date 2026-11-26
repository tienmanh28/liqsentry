import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installPriceShift } from './price-shift.ts';
import { connect, fillMint, load, noHorizontalOverflow, requests, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/**
 * rvb-05 (Review B, B-I5): when the pool price moves between the mint preview and the click, the maxima of the
 * rebuilt plan can differ from the ones the user saw. Above the slippage, nothing goes to the wallet: the new
 * maxima are shown and a second click is required (the operation starts only then). VI/EN x Easy/Expert at 360/768/1440 px, no horizontal overflow.
 * The price move is simulated by shifting the answer of StateView.getSlot0 in the browser (the node is untouched).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9425, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const TITLE = { vi: 'Số token tối đa đã đổi', en: 'The maximum amounts changed' } as const;
const CONFIRM = { vi: 'Đồng ý số mới & mở vị thế', en: 'Accept new amounts & mint' } as const;
const NORMAL = { vi: 'Xem lại & mở vị thế', en: 'Review & mint' } as const;
const COMBOS = [
  ['vi', 'easy'],
  ['vi', 'expert'],
  ['en', 'easy'],
  ['en', 'expert'],
] as const;

async function openMint(page: Page) {
  const shift = await installPriceShift(page, stack.node.rpc);
  await load(page, {}, 'bob');
  await connect(page);
  await page.getByTestId('nav-positions').click();
  await fillMint(page);
  await expect(page.getByTestId('mint-preview')).toBeVisible();
  return shift;
}

test('mint: no price move -> the click goes straight to the wallet (control)', async ({ page }) => {
  await openMint(page);
  await page.getByTestId('mint-submit').click();
  await expect(page.getByTestId('mint-drift')).toHaveCount(0);
  await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(0);
});

test('mint: price moved above slippage -> new maxima shown, nothing sent, second click proceeds (VI/EN, Easy/Expert, 360/768/1440)', async ({ page }) => {
  const shift = await openMint(page);
  await setLang(page, 'vi');
  await setView(page, 'expert');
  const before = [await page.getByTestId('mint-raw-max0').innerText(), await page.getByTestId('mint-raw-max1').innerText()];
  shift.ticks = 300; // ~3 % > the default 0.5 % slippage

  await page.getByTestId('mint-submit').click();
  const notice = page.getByTestId('mint-drift');
  await expect(notice).toBeVisible();
  expect(await requests(page), 'the wallet was NOT opened on the first click').toHaveLength(0);
  await expect(page.getByTestId('tx-status'), 'no operation started on the first click').toHaveCount(0);
  await expect(page.getByTestId('mint-submit')).toHaveText(CONFIRM.vi);
  // Expert shows the raw old and new maxima; the old ones are the previewed values.
  const raw = await page.getByTestId('mint-drift-raw').innerText();
  expect(raw).toContain(before[0]);
  expect(raw).toContain(before[1]);

  for (const size of [360, 768, 1440] as const) {
    await page.setViewportSize({ width: size, height: 900 });
    for (const [lang, view] of COMBOS) {
      await setLang(page, lang);
      await setView(page, view);
      await expect(notice).toContainText(TITLE[lang]);
      await expect(page.getByTestId('mint-submit')).toHaveText(CONFIRM[lang]);
      await expect(page.getByTestId('mint-drift-raw')).toHaveCount(view === 'expert' ? 1 : 0);
      expect(await noHorizontalOverflow(page), `no horizontal overflow at ${size}px ${lang}/${view}`).toBe(true);
    }
  }
  expect(await requests(page), 'still nothing sent after switching language and mode').toHaveLength(0);

  // Second click, price unchanged since the notice: the user accepted the new maxima, so the operation starts.
  await page.getByTestId('mint-submit').click();
  // The second click went past the gate: the operation starts (tx-status appears) and no second notice is shown.
  // The shifted price is only a browser-side simulation, so the executor's own eth_call against the real pool may
  // then refuse (SLIPPAGE_CONSTRAINT / MaximumAmountExceeded) - that refusal is the executor's, not this gate's.
  await expect(page.getByTestId('tx-status')).toBeVisible();
  await expect(page.getByTestId('mint-drift')).toHaveCount(0);
});

test('mint: changing an input clears the notice and the button goes back to its normal label', async ({ page }) => {
  const shift = await openMint(page);
  await setLang(page, 'en');
  shift.ticks = 300;
  await page.getByTestId('mint-submit').click();
  await expect(page.getByTestId('mint-drift')).toBeVisible();
  await page.getByTestId('mint-amount0').fill('0.05');
  await expect(page.getByTestId('mint-drift')).toHaveCount(0);
  await expect(page.getByTestId('mint-submit')).toHaveText(NORMAL.en);
  expect(await requests(page)).toHaveLength(0);
});
