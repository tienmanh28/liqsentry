import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { keccak256, type Hex } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, data, expectIdentical, fillMint, firstPosition, fourRounds, load, posm, rejectTo, setLang, setView, tokens, type SendRequest, useStack } from './ux-lp-risk-helpers.ts';

/** P5 UX part 2 (Master Spec §3.M, FE-AC-16): Liquidity page — Easy/Expert × VI/EN and LP calldata identity. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9045, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

// ------------------------------------------------------------------ Liquidity page

test('Liquidity: Easy/Expert × VI/EN show the same positions, actions and exit note; Easy explains, Expert adds raw values', async ({ page }) => {
  await load(page, {});
  await connect(page);
  const id = await firstPosition(page);
  const pos = page.getByTestId(`position-${id}`);
  const range = await pos.getAttribute('data-range');
  const title: Record<string, [string, string]> = { IN_RANGE: ['Trong khoảng giá', 'In range'], BELOW_RANGE: ['Dưới khoảng giá', 'Below range'], ABOVE_RANGE: ['Trên khoảng giá', 'Above range'] };
  await fillMint(page);

  for (const [lang, v] of [
    ['vi', 'easy'],
    ['vi', 'expert'],
    ['en', 'expert'],
    ['en', 'easy'],
  ] as const) {
    await setLang(page, lang);
    await setView(page, v);
    await expect(page.getByTestId('lp-layout')).toHaveAttribute('data-view', v);
    const vi = lang === 'vi';
    await expect(page.getByTestId('positions-card').locator('h2')).toHaveText(vi ? 'Vị thế thanh khoản (LP)' : 'Liquidity positions (LP)');
    if (range !== null && range in title) await expect(page.getByTestId(`range-${id}`)).toHaveText((title[range] as [string, string])[vi ? 0 : 1]);
    await expect(page.getByTestId(`rangebar-${id}`)).toBeVisible();
    await expect(page.getByTestId(`collect-${id}`)).toHaveText(vi ? 'Nhận phí' : 'Collect fees');
    await expect(page.getByTestId(`decrease-${id}`)).toHaveText(vi ? 'Rút thanh khoản' : 'Remove liquidity');
    // Exit and collect: same buttons, enabled in both modes; the exit note is always shown.
    await expect(page.getByTestId(`collect-${id}`)).toBeEnabled();
    await expect(page.getByTestId(`decrease-${id}`)).toBeEnabled();
    await expect(page.getByTestId(`burn-${id}`)).toBeEnabled();
    await expect(page.getByTestId('lp-exit-note')).toContainText(vi ? 'không bị TradeGuard hay oracle chặn' : 'not blocked by TradeGuard or the oracle');
    await expect(page.getByTestId('mint-preview')).toBeVisible();
    await expect(page.getByTestId('mint-rangebar')).toBeVisible();
    if (v === 'easy') {
      // L5: the explanation is folded (keyboard-operable <details>); it opens on demand.
      await expect(page.getByTestId(`actions-help-${id}`)).toBeHidden();
      await page.getByTestId(`actions-help-fold-${id}`).locator('summary').click();
      await expect(page.getByTestId(`actions-help-${id}`)).toBeVisible();
      await expect(page.getByTestId(`position-raw-${id}`)).toBeHidden();
      await expect(page.getByTestId('mint-raw')).toBeHidden();
      await expect(pos).toContainText(vi ? 'Thanh ngang là trục giá' : 'The bar is a price axis');
      await expect(page.getByTestId('mint-summary')).toContainText(vi ? 'Bạn gửi tối đa' : 'You deposit at most');
      await expect(page.getByTestId('mint-summary')).toContainText('WETH');
      await expect(page.getByTestId('mint-summary')).toContainText('mUSDC-A');
      await expect(page.getByTestId('mint-summary')).toContainText(vi ? 'hết hạn sau 5 phút' : 'expires 5 minutes');
      await expect(page.getByTestId('mint-steps')).toContainText(vi ? 'Mint: tạo vị thế và nhận LP NFT' : 'Mint: create the position');
    } else {
      await expect(page.getByTestId(`actions-help-${id}`)).toBeHidden();
      await expect(page.getByTestId(`actions-help-fold-${id}`)).toHaveCount(0);
      await expect(page.getByTestId('mint-steps')).toBeHidden();
      await expect(page.getByTestId(`position-raw-${id}`)).toContainText('tickLower');
      await expect(page.getByTestId('mint-raw')).toContainText(posm());
      const cd = (await page.getByTestId('mint-raw-calldata').getAttribute('data-value')) ?? '';
      expect(cd).toMatch(/^0x[0-9a-f]{200,}$/);
      await expect(page.getByTestId('mint-raw-hash')).toHaveAttribute('data-value', keccak256(cd as Hex));
      expect(Number(await page.getByTestId('mint-raw-approvals').textContent())).toBeGreaterThanOrEqual(0);
    }
  }
});

test('Liquidity: empty state and no-wallet guidance in both modes', async ({ page, browser }) => {
  await load(page, {}, 'alice'); // no LP NFT at start in this devstack
  await connect(page);
  await page.getByTestId('nav-positions').click();
  await expect(page.getByTestId('no-positions')).toContainText('Bạn chưa có vị thế thanh khoản nào.');
  await expect(page.getByTestId('no-positions')).toContainText('Bạn nhận một LP NFT');
  await setView(page, 'expert');
  await expect(page.getByTestId('no-positions')).toContainText('Không có LP NFT nào thuộc tài khoản này');
  await expect(page.getByTestId('coverage')).toHaveAttribute('data-complete', 'true');

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await load(p2, 'none');
  await p2.getByTestId('nav-positions').click();
  await expect(p2.getByTestId('lp-no-wallet')).toHaveText('Kết nối ví để xem các LP NFT mà ví đang giữ.');
  await expect(p2.getByTestId('mint-submit')).toBeDisabled();
  await expect(p2.getByTestId('lp-exit-note')).toBeVisible();
  await ctx.close();
});

// ------------------------------------------------------------------ FE-AC-16 for LP actions

test('FE-AC-16 (LP): same mint and collect input in Easy/Expert × VI/EN sends the identical transaction', async ({ page, browser }) => {
  await load(page, {}, 'alice');
  await connect(page);
  await rejectTo(page, posm());
  await page.getByTestId('nav-positions').click();
  await fillMint(page);
  // Round 0: approvals (to the tokens and Permit2) are mined, the mint itself is rejected.
  await page.getByTestId('mint-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  const head0 = await stack.node.client.getBlockNumber();
  const mints = await fourRounds(page, 'mint-submit');
  expect(await stack.node.client.getBlockNumber()).toBe(head0); // rejected sends mine nothing
  expectIdentical(mints);
  // The Expert preview shows exactly that calldata and its hash.
  await setView(page, 'expert');
  await expect(page.getByTestId('mint-raw-calldata')).toHaveAttribute('data-value', data(mints[0] as SendRequest));
  await expect(page.getByTestId('mint-raw-hash')).toHaveAttribute('data-value', keccak256(data(mints[0] as SendRequest)));
  console.log(JSON.stringify({ FE_AC_16_LP_MINT: { to: mints[0]?.to, calldataHash: keccak256(data(mints[0] as SendRequest)), rounds: 4, block: head0.toString() } }));

  const ctx = await browser.newContext();
  const b = await ctx.newPage();
  await load(b, {}, 'bob');
  await connect(b);
  await rejectTo(b, posm());
  const id = await firstPosition(b);
  const collects = await fourRounds(b, `collect-${id}`);
  expectIdentical(collects);
  console.log(JSON.stringify({ FE_AC_16_LP_COLLECT: { tokenId: id, calldataHash: keccak256(data(collects[0] as SendRequest)), rounds: 4 } }));
  await ctx.close();
});

// ------------------------------------------------------------------ Risk & Activity page
