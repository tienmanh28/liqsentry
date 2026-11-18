import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { keccak256, type Address, type Hex } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installTestWallet, type TestWalletInit } from './wallet.ts';

/**
 * P5 UX gate part 2 (Master Spec §3.M, FE-AC-16..19): Liquidity and Risk & Activity pages in Easy /
 * Expert and VI / EN, LP calldata identity across modes, new glossary tooltips, and the responsive
 * check on all three pages. Screenshots are written OUTSIDE the repo only when P5UX_SHOTS is set.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
const SHOTS = process.env['P5UX_SHOTS'];
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9045, outFiles: [join(DIST, 'deployment.local.json')] });
  if (SHOTS !== undefined) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => stack?.stop());

type Role = 'trader' | 'alice' | 'bob' | 'mallory';
const acct = (role: Role) => stack.node.accounts[role];
const posm = () => (stack.config['deployment'] as { positionManager: Address }).positionManager;
const tokens = () => stack.config['tokens'] as { address: Address; symbol: string }[];
const wethIs0 = () => {
  const w = tokens().find((t) => t.symbol === 'WETH') as { address: Address };
  const u = tokens().find((t) => t.symbol === 'mUSDC-A') as { address: Address };
  return w.address.toLowerCase() < u.address.toLowerCase();
};

async function load(page: Page, wallet: Partial<TestWalletInit> | 'none', role: Role = 'bob') {
  if (wallet !== 'none') await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: acct(role), chainId: '0x7a69', ...wallet });
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
}
async function connect(page: Page) {
  await page.getByTestId('connect').click();
  await expect(page.getByTestId('wallet-state')).toHaveAttribute('data-state', 'CONNECTED');
}
const setView = (page: Page, v: 'easy' | 'expert') => page.getByTestId(`display-${v}`).click();
const setLang = async (page: Page, l: 'vi' | 'en') => {
  if ((await page.getByTestId('lang-toggle').getAttribute('data-lang')) !== l) await page.getByTestId('lang-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('lang', l);
};
const noHorizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
type SendRequest = { from: string; to: string; data?: string; input?: string; value?: string };
const requests = (page: Page) => page.evaluate(() => (window as unknown as { __wallet: { requests: SendRequest[] } }).__wallet.requests);
const rejectTo = (page: Page, to: string) => page.evaluate((a) => ((window as unknown as { __wallet: { rejectTo: string } }).__wallet.rejectTo = a), to);
const data = (r: SendRequest) => (r.data ?? r.input) as Hex;

/** Opens Liquidity and returns the first LP NFT id of the connected account. */
async function firstPosition(page: Page): Promise<string> {
  await page.getByTestId('nav-positions').click();
  const first = page.locator('article.pos').first();
  await expect(first).toBeVisible();
  return ((await first.getAttribute('data-testid')) ?? '').replace('position-', '');
}
async function fillMint(page: Page) {
  await page.getByTestId('preset-MEDIUM').click();
  await page.getByTestId('mint-amount0').fill(wethIs0() ? '0.1' : '300');
  await page.getByTestId('mint-amount1').fill(wethIs0() ? '300' : '0.1');
}
/** One confirmed LP transaction (collect) so the Activity table has a row. */
async function collectOnce(page: Page, id: string) {
  await page.getByTestId(`collect-${id}`).click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED');
}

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

const MODES = [
  ['easy', 'vi'],
  ['expert', 'vi'],
  ['expert', 'en'],
  ['easy', 'en'],
] as const;

/** Clicks `button` once per mode/language with every PositionManager send rejected; returns the 4 requests. */
async function fourRounds(page: Page, button: string): Promise<SendRequest[]> {
  const out: SendRequest[] = [];
  for (const [v, l] of MODES) {
    await setView(page, v);
    await setLang(page, l);
    const before = (await requests(page)).length;
    await expect(page.getByTestId(button)).toBeEnabled();
    await page.getByTestId(button).click();
    await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(before);
    await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
    const after = await requests(page);
    expect(after.length).toBe(before + 1); // exactly one request: the LP action (no approvals left)
    out.push(after[after.length - 1] as SendRequest);
  }
  return out;
}
function expectIdentical(rs: SendRequest[]) {
  const [first, ...rest] = rs;
  expect(first).toBeDefined();
  if (first === undefined) return;
  for (const r of rest) {
    expect(r.to.toLowerCase()).toBe(first.to.toLowerCase());
    expect(r.from.toLowerCase()).toBe(first.from.toLowerCase());
    expect(r.value ?? '0x0').toBe(first.value ?? '0x0');
    expect(keccak256(data(r))).toBe(keccak256(data(first)));
  }
  expect(first.to.toLowerCase()).toBe(posm().toLowerCase());
}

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

// ------------------------------------------------------------------ FE-AC-17 for the new terms

test('FE-AC-17: new glossary tooltips (Liquidity, Risk & Activity) open with keyboard and touch', async ({ page, browser }) => {
  await load(page, {});
  await connect(page);
  await firstPosition(page);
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
