import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { MODES, collectOnce, connect, data, firstPosition, load, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/** P5 UX part 2 (Master Spec §3.M): Risk & Activity page — provenance, caveats, copyable hash, empty states. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9065, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

test('Risk & Activity: Easy/Expert × VI/EN keep provenance and caveats; activity has status text and a copyable hash', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await load(page, {});
  await connect(page);
  await page.getByTestId('nav-risk').click();
  await expect(page.getByTestId('no-activity')).toContainText('Chưa có giao dịch nào trong phiên này.');
  const id = await firstPosition(page); // the Liquidity page reports position signals
  await collectOnce(page, id);
  await page.getByTestId('nav-risk').click();
  const fee = page.getByTestId('flag-FEE_ESTIMATE_ONLY').first();

  for (const [v, l] of MODES) {
    await setView(page, v);
    await setLang(page, l);
    const vi = l === 'vi';
    await expect(page.getByTestId('risk-layout')).toHaveAttribute('data-view', v);
    await expect(page.getByTestId('risk-intro')).toContainText(vi ? 'không phải bằng chứng tấn công' : 'not proof of an attack');
    await expect(page.getByTestId('risk-intro')).toContainText(vi ? 'không có điểm tổng hợp' : 'no aggregate score');
    await expect(fee).toContainText('StateView'); // source
    await expect(page.getByTestId('flag-scope-FEE_ESTIMATE_ONLY').first()).toContainText(`#${id}`); // which position (F2)
    await expect(page.getByTestId('flag-scope-FEE_ESTIMATE_ONLY').first()).toContainText(vi ? 'vị thế LP NFT' : 'LP position (NFT)');
    await expect(fee).toContainText(vi ? 'Phí chỉ là ước tính tại một thời điểm' : 'Fees are a point-in-time estimate');
    const row = page.getByTestId('activity-row').first();
    await expect(row).toHaveAttribute('data-state', 'CONFIRMED');
    if (v === 'easy') {
      await expect(page.getByTestId('flag-severity-FEE_ESTIMATE_ONLY').first()).toHaveText(vi ? 'Mức: thông tin' : 'Severity: info');
      await expect(page.getByTestId('flag-easy-FEE_ESTIMATE_ONLY').first()).toBeVisible();
      await expect(row).toContainText(vi ? 'Thành công — receipt status success' : 'Succeeded — receipt status success');
      await expect(row).toContainText(vi ? 'Nhận phí' : 'Collect fees');
      await expect(page.getByTestId('activity-table').locator('th')).toHaveCount(4);
    } else {
      await expect(page.getByTestId('flag-severity-FEE_ESTIMATE_ONLY').first()).toHaveText('INFO');
      await expect(page.getByTestId('flag-easy-FEE_ESTIMATE_ONLY')).toHaveCount(0);
      await expect(fee).toContainText('fee growth'); // raw SDK condition
      // L4: VI shows the Vietnamese meaning of the code PLUS the verbatim SDK data; EN shows the SDK text only.
      const cond = page.getByTestId('flag-cond-FEE_ESTIMATE_ONLY').first();
      const act = page.getByTestId('flag-act-FEE_ESTIMATE_ONLY').first();
      if (vi) {
        await expect(cond).toContainText('Phí chưa thu được tính từ fee growth tại block này');
        await expect(act).toContainText('Số phí thực nhận phụ thuộc trạng thái pool');
        await expect(page.getByTestId('flag-raw-FEE_ESTIMATE_ONLY').first()).toHaveText('uncollected fees are derived from fee growth at this block');
      } else {
        await expect(cond).toHaveText('uncollected fees are derived from fee growth at this block');
        await expect(act).toHaveText('the amount actually paid depends on the state when the collect is mined');
        await expect(page.getByTestId('flag-raw-FEE_ESTIMATE_ONLY')).toHaveCount(0);
      }
      await expect(row).toContainText('CONFIRMED');
      await expect(page.getByTestId('activity-table').locator('th')).toHaveCount(5); // + Gas
    }
  }
  // Copy button copies the FULL hash, while the cell shows a shortened one.
  const cell = page.locator('[data-testid^="activity-hash-"]').first();
  const full = (await cell.getAttribute('data-value')) ?? '';
  expect(full).toMatch(/^0x[0-9a-f]{64}$/);
  expect(((await cell.locator('.copyval-text').textContent()) ?? '').length).toBeLessThan(full.length);
  await cell.getByRole('button').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(full);
  await expect(cell.getByRole('button')).toHaveText('Copied');
  await ctx.close();
});

test('Risk & Activity: empty states without wallet say "no signal is not no risk"', async ({ page }) => {
  await load(page, 'none');
  await page.getByTestId('nav-risk').click();
  await expect(page.getByTestId('no-flags')).toContainText('Không có tín hiệu không có nghĩa là không có rủi ro.');
  await expect(page.getByTestId('no-activity')).toContainText('Yêu cầu bạn từ chối trong ví không được gửi');
});
