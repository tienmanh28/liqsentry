import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, data, expectIdentical, fillMint, firstPosition, fourRounds, load, MODES, posm, rejectTo, requests, setLang, setView, useStack, type SendRequest } from './ux-lp-risk-helpers.ts';

/** P5 L3: configurable LP slippage. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9305, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

test('L3: slippage changes the amounts and calldata; 4 mode × language combinations stay identical; >1 % warns; <0.05 % / >5 % / junk block', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page, {}, 'bob');
  await connect(page);
  const id = await firstPosition(page);
  await setView(page, 'expert');
  await setLang(page, 'en');
  await fillMint(page);
  const slip = page.getByTestId('lp-slippage');
  await expect(slip).toHaveValue('0.5');
  const max0 = page.getByTestId('mint-raw-max0');
  const calldataOf = async () => (await page.getByTestId('mint-raw-calldata').getAttribute('data-value')) as string;
  await expect(max0).toBeVisible();
  const m05 = BigInt((await max0.textContent()) ?? '0');
  const c05 = await calldataOf();
  await slip.fill('1');
  await expect(max0).not.toHaveText(m05.toString());
  const m1 = BigInt((await max0.textContent()) ?? '0');
  expect(m1 > m05).toBe(true);
  expect(await calldataOf()).not.toBe(c05);
  await expect(page.getByTestId('lp-slippage-warn')).toBeHidden(); // 1 % itself is not "high"

  // Above 1 %: a warning, no block; the text never speaks of MEV.
  await slip.fill('2');
  await expect(page.getByTestId('lp-slippage-warn')).toBeVisible();
  await expect(page.getByTestId('lp-slippage-warn')).not.toContainText(/MEV/i);
  await expect(page.getByTestId('mint-submit')).toBeEnabled();
  await setLang(page, 'vi');
  await expect(page.getByTestId('lp-slippage-warn')).toContainText('xấu hơn dự kiến');
  await setLang(page, 'en');

  // Refused values block mint / increase / decrease / burn but never collect; errors in both languages.
  for (const [val, en, vi] of [
    ['5.01', 'above 5%', 'trên 5%'],
    ['0.04', 'Minimum slippage', 'tối thiểu'],
    ['abc', 'as a percent', 'phần trăm'],
  ] as const) {
    await slip.fill(val);
    const err = page.getByTestId('lp-slippage-error');
    await expect(err).toContainText(en);
    await expect(page.getByTestId('mint-submit')).toBeDisabled();
    for (const a of ['increase', 'decrease', 'burn']) await expect(page.getByTestId(`${a}-${id}`)).toBeDisabled();
    await expect(page.getByTestId(`collect-${id}`)).toBeEnabled();
    await setLang(page, 'vi');
    await expect(err).toContainText(vi);
    await setLang(page, 'en');
  }
  await page.getByTestId('lp-slippage-reset').click();
  await expect(slip).toHaveValue('0.5');
  await expect(page.getByTestId('mint-submit')).toBeEnabled();
  await expect(page.getByTestId('lp-slippage-error')).toBeHidden();
  await slip.fill('5'); // upper limit is allowed
  await expect(page.getByTestId('lp-slippage-error')).toBeHidden();
  await slip.fill('0.05'); // lower limit is allowed
  await expect(page.getByTestId('lp-slippage-error')).toBeHidden();

  // Same value, 4 mode × language combinations: identical sent calldata. A different value: different calldata.
  await rejectTo(page, posm());
  await slip.fill('1');
  await page.getByTestId('mint-submit').click(); // approvals are mined once, then the main send is rejected
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  const at1 = await fourRounds(page, 'mint-submit');
  expectIdentical(at1);
  await slip.fill('3');
  const at3 = await fourRounds(page, 'mint-submit');
  expectIdentical(at3);
  expect(data(at3[0] as SendRequest)).not.toBe(data(at1[0] as SendRequest));
});

test('L3: the SAME slippage drives increase / decrease / burn previews (min and max move with it)', async ({ page }) => {
  test.setTimeout(180_000);
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  const id = await firstPosition(page);
  await setView(page, 'expert');
  await setLang(page, 'en');
  const pos = page.getByTestId(`position-${id}`);
  const slip = page.getByTestId('lp-slippage');
  await pos.getByTestId(`decrease-pct-${id}`).fill('50');
  await pos.locator('input.small').nth(1).fill('0.001');
  await pos.locator('input.small').nth(2).fill('1');
  const amount = async (kind: string, n: 0 | 1) => {
    const box = page.getByTestId(`lp-prev-${kind}-${id}`);
    if ((await box.getAttribute('open')) === null) await box.locator('summary').click();
    const el = page.getByTestId(`lp-prev-${kind}-${id}-amount${n}`);
    await expect(el).toBeVisible();
    return BigInt((await el.textContent()) ?? '0');
  };
  const at = async (v: string) => {
    await slip.fill(v);
    // Wait for each preview to rebuild for the new value before reading.
    await page.waitForTimeout(700);
    return { dec: await amount('decrease', 0), burn: await amount('burn', 0), inc: await amount('increase', 0) };
  };
  const a = await at('0.5');
  const b = await at('2');
  expect(b.dec < a.dec).toBe(true); // wider tolerance: lower minimum
  expect(b.burn < a.burn).toBe(true);
  expect(b.inc > a.inc).toBe(true); // wider tolerance: higher maximum
  await setView(page, 'easy');
  await expect(page.getByTestId(`lp-prev-decrease-${id}-summary`)).toContainText('slippage 2%');
});
