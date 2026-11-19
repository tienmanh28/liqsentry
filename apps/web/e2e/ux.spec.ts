import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { keccak256, type Address, type Hex } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { freezeWallClock, installTestWallet, type TestWalletInit } from './wallet.ts';

/**
 * P5 UX gate part 1 (Master Spec §3.M, FE-AC-16..19): display modes (Easy / Expert), VI/EN,
 * glossary tooltips, the four wallet states and responsive layout of the Swap page.
 * Screenshots are written OUTSIDE the repo only when P5UX_SHOTS is set.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
const SHOTS = process.env['P5UX_SHOTS'];
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 8995, outFiles: [join(DIST, 'deployment.local.json')] });
  if (SHOTS !== undefined) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => stack?.stop());

type Role = 'trader' | 'alice' | 'bob' | 'mallory';
const acct = (role: Role) => stack.node.accounts[role];
const router = () => (stack.config['deployment'] as { universalRouter: Address }).universalRouter;

async function load(page: Page, wallet: Partial<TestWalletInit> | 'none', role: Role = 'trader') {
  if (wallet !== 'none') await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: acct(role), chainId: '0x7a69', ...wallet });
  await freezeWallClock(page);
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
}
async function connect(page: Page) {
  await page.getByTestId('connect').click();
  await expect(page.getByTestId('wallet-state')).toHaveAttribute('data-state', 'CONNECTED');
}
const setView = (page: Page, v: 'easy' | 'expert') => page.getByTestId(`display-${v}`).click();
const noHorizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
type SendRequest = { from: string; to: string; data?: string; input?: string; value?: string };
const requests = (page: Page) => page.evaluate(() => (window as unknown as { __wallet: { requests: SendRequest[] } }).__wallet.requests);

test('first visit is Easy + Vietnamese; the choice survives a reload; blocked storage still works', async ({ page, browser }) => {
  await load(page, {});
  await expect(page.getByTestId('display-mode')).toHaveAttribute('data-mode', 'easy');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.getByTestId('label-in')).toHaveText('Bạn bán');
  await expect(page.getByTestId('mode-in')).toHaveText('Tôi nhập số lượng muốn BÁN');
  await expect(page.getByTestId('disclaimer')).toContainText('chưa được audit');

  await setView(page, 'expert');
  await page.getByTestId('lang-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('label-in')).toHaveText('You sell'); // same label in both modes (Owner 18/11)
  await expect(page.getByTestId('mode-in')).toHaveText('Exact WETH in');
  await expect(page.getByTestId('disclaimer')).toContainText('Local Anvil only · not audited · not production');
  await page.reload();
  await expect(page.getByTestId('display-mode')).toHaveAttribute('data-mode', 'expert');
  await expect(page.getByTestId('mode-in')).toHaveText('Exact WETH in');

  // A browser that throws on any localStorage access: the page still renders and the switch works.
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  const errors: string[] = [];
  p2.on('pageerror', (e) => errors.push(e.message));
  await load(p2, 'none');
  await expect(p2.getByTestId('display-mode')).toHaveAttribute('data-mode', 'easy');
  await setView(p2, 'expert');
  await expect(p2.getByTestId('display-mode')).toHaveAttribute('data-mode', 'expert');
  await expect(p2.getByTestId('mode-in')).toHaveText('Bán đúng số WETH (Exact in)');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('FE-AC-16: same input in Easy and Expert (and VI/EN) sends the identical transaction', async ({ page }) => {
  await load(page, {});
  await connect(page);
  await page.evaluate((to) => ((window as unknown as { __wallet: { rejectTo: string } }).__wallet.rejectTo = to), router());

  // Round 0 (Easy): approvals are mined, the swap itself is rejected, so later rounds need no approval.
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('swap-summary')).toContainText('Bạn bán đúng 0.5 WETH, nhận tối thiểu');
  await expect(page.getByTestId('swap-summary')).toContainText('hết hạn sau 5 phút');
  await page.getByTestId('swap-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  const head0 = await stack.node.client.getBlockNumber();

  const roundTrip = async () => {
    const before = (await requests(page)).length;
    await page.getByTestId('get-quote').click();
    await expect(page.getByTestId('quote')).toBeVisible();
    await expect(page.getByTestId('swap-submit')).toBeEnabled();
    await page.getByTestId('swap-submit').click();
    // Wait for THIS round's wallet request (a REJECTED status from the previous round must not satisfy the wait).
    await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(before);
    await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
    const after = await requests(page);
    expect(after.length).toBe(before + 1); // exactly one request: the swap (no approvals left)
    return after[after.length - 1] as SendRequest;
  };

  const easyVi = await roundTrip();
  await setView(page, 'expert');
  const expertVi = await roundTrip();
  await page.getByTestId('lang-toggle').click();
  const expertEn = await roundTrip();
  await setView(page, 'easy');
  const easyEn = await roundTrip();

  // Rejected sends mine nothing: every round saw the same chain state.
  expect(await stack.node.client.getBlockNumber()).toBe(head0);
  const data = (r: SendRequest) => (r.data ?? r.input) as Hex;
  for (const r of [expertVi, expertEn, easyEn]) {
    expect(r.to.toLowerCase()).toBe(easyVi.to.toLowerCase());
    expect(r.from.toLowerCase()).toBe(easyVi.from.toLowerCase());
    expect(r.value ?? '0x0').toBe(easyVi.value ?? '0x0');
    expect(keccak256(data(r))).toBe(keccak256(data(easyVi)));
  }
  expect(easyVi.to.toLowerCase()).toBe(router().toLowerCase());
  console.log(JSON.stringify({ FE_AC_16: { to: easyVi.to, calldataHash: keccak256(data(easyVi)), rounds: 4, block: head0.toString() } }));

  // The Expert raw view shows the hash of exactly that calldata.
  await setView(page, 'expert');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('raw-calldata-hash')).toHaveAttribute('data-value', keccak256(data(easyVi)));
  await expect(page.getByTestId('raw-calldata')).toHaveAttribute('data-value', data(easyVi));
  await expect(page.getByTestId('raw-approvals')).toHaveText('0');
});

test('FE-AC-18: four wallet states with clear text and actions; a silent wallet never sticks on "connecting"', async ({ page, browser }) => {
  // 1) no wallet at all
  await load(page, 'none');
  await expect(page.getByTestId('wallet-state')).toHaveAttribute('data-state', 'NO_WALLET');
  await expect(page.getByTestId('wallet-state')).toContainText('Không phát hiện ví');
  await expect(page.getByTestId('balance-hint')).toHaveText('Kết nối ví để xem số dư.');
  await expect(page.getByTestId('swap-submit')).toBeDisabled();
  await expect(page.getByTestId('swap-submit')).toHaveText('Kết nối ví để swap');
  await expect(page.getByTestId('get-quote')).toBeDisabled();
  await expect(page.getByTestId('quote-hint')).toContainText('Nhập số lượng hợp lệ');

  // 2) wallet present but silent (locked / no account): "connecting" can be cancelled, on every page
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await load(p2, { hangConnect: true });
  await expect(p2.getByTestId('wallet-state')).toHaveAttribute('data-state', 'NOT_CONNECTED');
  await p2.getByTestId('connect').click();
  await expect(p2.getByTestId('wallet-state')).toHaveAttribute('data-state', 'CONNECTING');
  await expect(p2.getByTestId('connecting')).toHaveText('Đang chờ ví xác nhận…');
  await p2.getByTestId('nav-positions').click();
  await expect(p2.getByTestId('connect-cancel')).toBeVisible();
  await p2.getByTestId('connect-cancel').click();
  await expect(p2.getByTestId('wallet-state')).toHaveAttribute('data-state', 'NOT_CONNECTED');
  await expect(p2.getByTestId('connect')).toBeEnabled();
  await ctx.close();

  // 3) connected, 4) wrong chain
  const ctx3 = await browser.newContext();
  const p3 = await ctx3.newPage();
  await load(p3, {});
  await connect(p3);
  await expect(p3.getByTestId('wallet-chain')).toHaveText('chain 31337');
  await expect(p3.getByTestId('disconnect')).toHaveText('Ngắt kết nối');
  await ctx3.close();

  const ctx4 = await browser.newContext();
  const p4 = await ctx4.newPage();
  await load(p4, { chainId: '0x1' });
  await p4.getByTestId('connect').click();
  await expect(p4.getByTestId('wallet-state')).toHaveAttribute('data-state', 'WRONG_CHAIN');
  await expect(p4.getByTestId('wrong-chain')).toContainText('chain 1');
  await expect(p4.getByTestId('swap-submit')).toHaveText('Chuyển ví sang chain 31337');
  await expect(p4.getByTestId('swap-submit')).toBeDisabled();
  await p4.getByTestId('switch-chain').click();
  await expect(p4.getByTestId('wallet-state')).toHaveAttribute('data-state', 'CONNECTED');
  await ctx4.close();
});

test('FE-AC-17: glossary tooltips open with keyboard and touch, close with Escape / outside tap', async ({ page, browser }) => {
  await load(page, {});
  const term = page.getByTestId('term-slippage').locator('button');
  const tip = page.getByTestId('tip-slippage');
  await expect(tip).toBeHidden();
  await term.focus();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Mức chênh lệch giá tối đa');
  expect(await term.getAttribute('aria-describedby')).toBe(await tip.getAttribute('id'));
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  // Tab moves focus between real controls and opens the next term it reaches.
  await term.focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Tab');
  await expect(tip).toBeHidden();

  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  const m = await ctx.newPage();
  await load(m, {});
  const mt = m.getByTestId('term-permit2').locator('button');
  const mtip = m.getByTestId('tip-permit2');
  await mt.scrollIntoViewIfNeeded();
  await mt.tap();
  await expect(mtip).toBeVisible();
  expect(await noHorizontalOverflow(m)).toBe(true);
  await m.getByTestId('swap-card').locator('h2').tap();
  await expect(mtip).toBeHidden();
  await ctx.close();
});

for (const width of [360, 768, 1440]) {
  test(`FE-AC-19: no horizontal overflow at ${width}px in both modes (Swap page)`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    await load(page, {}, 'bob');
    await connect(page);
    await page.getByTestId('amount').fill('0.25');
    await page.getByTestId('get-quote').click();
    await expect(page.getByTestId('quote')).toBeVisible();
    for (const v of ['easy', 'expert'] as const) {
      await setView(page, v);
      await expect(page.getByTestId('swap-layout')).toHaveAttribute('data-view', v);
      if (v === 'expert') await expect(page.getByTestId('raw-calldata-hash')).toBeVisible();
      // Side column (pool info + protection placeholder) sits beside the form only from 1100 px.
      const side = await page.locator('.swap-side').boundingBox();
      const main = await page.locator('.swap-main').boundingBox();
      expect(side !== null && main !== null).toBe(true);
      if (side !== null && main !== null) expect(side.x > main.x).toBe(width >= 1100);
      await expect(page.getByTestId('guard-status')).toHaveText('Pool này không gắn TradeGuard: không có kiểm tra oracle hay độ lệch giá trước swap.');
      expect(await noHorizontalOverflow(page)).toBe(true);
      // Interactive controls in the form are at least 44 px tall.
      for (const id of ['amount', 'slippage', 'get-quote', 'swap-submit', 'flip', 'mode-in', `display-${v}`, 'lang-toggle']) {
        const b = await page.getByTestId(id).boundingBox();
        expect(b?.height ?? 0, `${id} height`).toBeGreaterThanOrEqual(44);
      }
      if (SHOTS !== undefined) await page.screenshot({ path: join(SHOTS, `swap-${width}-${v}.png`), fullPage: true });
    }
    await ctx.close();
  });
}

test('warnings and errors are shown in both modes (Easy only adds explanations)', async ({ page }) => {
  await load(page, {}, 'mallory'); // holds no WETH in the devstack
  await connect(page);
  for (const v of ['easy', 'expert'] as const) {
    await setView(page, v);
    await page.getByTestId('amount').fill('abc');
    await expect(page.getByTestId('amount-error')).toHaveText('không phải số hợp lệ');
    await page.getByTestId('amount').fill('0.1');
    await page.getByTestId('get-quote').click();
    await expect(page.getByTestId('insufficient')).toBeVisible();
    await expect(page.getByTestId('swap-submit')).toBeDisabled();
    await expect(page.getByTestId('swap-footer')).toContainText('Mô phỏng thành công không bảo đảm');
    await expect(page.getByTestId('disclaimer')).toBeVisible();
    await expect(page.getByTestId('guard-panel')).toBeVisible();
  }
  await expect(page.getByTestId('swap-steps')).toBeHidden(); // Expert: no step explanation...
  await setView(page, 'easy');
  await expect(page.getByTestId('swap-steps')).toContainText('Permit2'); // ...Easy adds it.
});
