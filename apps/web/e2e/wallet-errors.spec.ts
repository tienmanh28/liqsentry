import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installTestWallet } from './wallet.ts';

/** p5fix-03: wallet errors are shown in plain language (VI/EN, Easy/Expert); no double submit. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9365, outFiles: [join(DIST, 'deployment.local.json')] });
});
test.afterAll(() => stack?.stop());

type W = { __wallet: { failNextCode: number; hold: boolean; release: () => void; requests: unknown[] } };

async function ready(page: Page) {
  await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: stack.node.accounts.trader, chainId: '0x7a69' });
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
  await page.getByTestId('connect').click();
  await expect(page.getByTestId('account')).toBeVisible();
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
}

const VI_32002 = 'MetaMask đang có một yêu cầu chờ bạn xử lý.';
const EN_32002 = 'MetaMask already has a request waiting for you.';

test('wallet -32002 on swap: plain sentence in Easy, code + original message in Expert; VI/EN switch', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => ((window as unknown as W).__wallet.failNextCode = -32002));
  await page.getByTestId('swap-submit').click();
  const f = page.getByTestId('tx-failure');
  await expect(f).toContainText(VI_32002);
  await expect(f).not.toContainText('-32002');
  await expect(f).not.toContainText('Requested resource');
  await page.getByTestId('lang-toggle').click();
  await expect(f).toContainText(EN_32002);
  await page.getByTestId('display-expert').click();
  await expect(f).toContainText('wallet code -32002');
  await expect(f).toContainText('Requested resource not available.');
  await page.getByTestId('lang-toggle').click();
  await expect(f).toContainText('mã ví -32002');
});

test('unknown wallet code: generic sentence (Easy); original detail kept (Expert)', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => ((window as unknown as W).__wallet.failNextCode = 5555));
  await page.getByTestId('swap-submit').click();
  const f = page.getByTestId('tx-failure');
  await expect(f).toContainText('Ví trả về một lỗi không nhận ra');
  await expect(f).not.toContainText('5555');
  await page.getByTestId('display-expert').click();
  await expect(f).toContainText('5555');
  await expect(f).toContainText('wallet error 5555');
});

test('double click on swap sends ONE wallet request (no -32002 from our own duplicate)', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => ((window as unknown as W).__wallet.hold = true));
  const btn = page.getByTestId('swap-submit');
  await btn.dblclick();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', /AWAITING_WALLET|NEEDS_APPROVAL/);
  await expect(btn).toBeDisabled();
  expect(await page.evaluate(() => (window as unknown as W).__wallet.requests.length)).toBe(1);
  await expect(page.getByTestId('tx-failure')).toHaveCount(0);
  await page.evaluate(() => {
    (window as unknown as W).__wallet.hold = false;
    (window as unknown as W).__wallet.release();
  });
});
