import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, firstPosition, load, requests, setLang, setView, useStack, wethIs0 } from './ux-lp-risk-helpers.ts';

/** p5fix-06: "budget too small for this range" is shown as a plain sentence (VI/EN, Easy/Expert); nothing is sent. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9385, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const VI = 'Giá hiện tại đang nằm trong khoảng bạn chọn nên cần gửi cả hai token. Hãy nhập số lượng cho cả hai ô.';
const EN = 'The current price is inside the range you picked, so both tokens are needed. Enter an amount in both fields.';

test('mint with one amount only: plain sentence in the preview; Expert keeps the original error; no wallet request', async ({ page }) => {
  await load(page, {});
  await connect(page);
  await firstPosition(page);
  await page.getByTestId('preset-MEDIUM').click();
  await page.getByTestId(wethIs0() ? 'mint-amount0' : 'mint-amount1').fill(wethIs0() ? '0.1' : '300');
  const err = page.getByTestId('mint-preview-error');
  await setLang(page, 'vi');
  await setView(page, 'easy');
  await expect(err).toContainText(VI);
  await expect(err).not.toContainText('INVALID_INPUT');
  await setLang(page, 'en');
  await expect(err).toContainText(EN);
  await setView(page, 'expert');
  await expect(err).toContainText(EN);
  await expect(err).toContainText('INVALID_INPUT');
  await expect(err).toContainText('budget too small for this range');
  expect(await requests(page)).toHaveLength(0);
});
