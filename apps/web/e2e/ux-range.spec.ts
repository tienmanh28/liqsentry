import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { getAddress, parseAbi, type Address } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { decodePositionInfo } from '../../../packages/sdk/src/index.ts';
import { connect, expectIdentical, fourRounds, load, noHorizontalOverflow, posm, rejectTo, setLang, setView, useStack, wethIs0 } from './ux-lp-risk-helpers.ts';

/** P5 L1: custom tick range in the Mint form — normal pool and TradeGuard pool, both modes × VI/EN, 360 px. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9265, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const posmAbi = parseAbi(['function nextTokenId() view returns (uint256)', 'function getPoolAndPositionInfo(uint256) view returns ((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks), uint256)']);
const nextId = () => stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName: 'nextTokenId' }) as Promise<bigint>;

async function selectPool(page: Page, kind: 'plain' | 'guard') {
  await expect(page.getByTestId('mint-pool')).toBeVisible(); // P7-1: the Positions page is a lazy chunk; allTextContents does not wait
  const opts = await page.getByTestId('mint-pool').locator('option').allTextContents();
  const idx = opts.findIndex((o) => (kind === 'guard' ? o.includes('TradeGuard') : !o.includes('TradeGuard')));
  expect(idx).toBeGreaterThanOrEqual(0);
  await page.getByTestId('mint-pool').selectOption(String(idx));
}
async function amounts(page: Page) {
  await page.getByTestId('mint-amount0').fill(wethIs0() ? '0.1' : '300');
  await page.getByTestId('mint-amount1').fill(wethIs0() ? '300' : '0.1');
}
/** Expert tick inputs; returns the preset's own ticks (a range known to straddle the price) and the spacing. */
async function baseRange(page: Page) {
  await setView(page, 'expert');
  await setLang(page, 'en');
  await amounts(page);
  await page.getByTestId('preset-MEDIUM').click();
  await expect(page.getByTestId('mint-raw-tickLower')).toBeVisible();
  const lower = Number(await page.getByTestId('mint-raw-tickLower').textContent());
  const upper = Number(await page.getByTestId('mint-raw-tickUpper').textContent());
  await page.getByTestId('preset-CUSTOM').click();
  const help = (await page.getByTestId('custom-range').locator('p.fine').first().textContent()) ?? '';
  const spacing = Number(/tickSpacing = (\d+)/.exec(help)?.[1]);
  expect(spacing).toBeGreaterThan(0);
  return { lower, upper, spacing };
}
async function typeTicks(page: Page, lower: number | string, upper: number | string) {
  await page.getByTestId('custom-lower').fill(String(lower));
  await page.getByTestId('custom-upper').fill(String(upper));
}

for (const kind of ['plain', 'guard'] as const) {
  test(`custom range on the ${kind} pool: real mint lands on the typed ticks; calldata identical across mode × language`, async ({ page }) => {
    test.setTimeout(240_000);
    await load(page, {}, 'alice');
    await connect(page);
    await page.getByTestId('nav-positions').click();
    await selectPool(page, kind);
    const { lower, upper, spacing } = await baseRange(page);
    const want = { lower: lower - spacing, upper: upper + spacing };
    await typeTicks(page, want.lower, want.upper);
    await expect(page.getByTestId('mint-raw-tickLower')).toHaveText(String(want.lower));
    await expect(page.getByTestId('mint-raw-tickUpper')).toHaveText(String(want.upper));
    await expect(page.getByTestId('custom-rounding')).toContainText('No rounding needed');

    const id = await nextId();
    await page.getByTestId('mint-submit').click();
    await expect.poll(async () => (await nextId()) > id, { timeout: 90_000 }).toBe(true);
    await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED', { timeout: 60_000 });
    const [key, info] = (await stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName: 'getPoolAndPositionInfo', args: [id] })) as unknown as [{ hooks: Address; tickSpacing: number }, bigint];
    expect(key.tickSpacing).toBe(spacing);
    expect(getAddress(key.hooks) === getAddress('0x0000000000000000000000000000000000000000')).toBe(kind === 'plain');
    const d = decodePositionInfo(info);
    expect([d.tickLower, d.tickUpper]).toEqual([want.lower, want.upper]);

    // Same range, 4 combinations of mode × language (price in Easy is converted back from the same ticks).
    await page.getByTestId('mint-amount0').fill(wethIs0() ? '0.02' : '60');
    await page.getByTestId('mint-amount1').fill(wethIs0() ? '60' : '0.02');
    await rejectTo(page, posm());
    const rounds = await fourRounds(page, 'mint-submit');
    expectIdentical(rounds);
    await setView(page, 'expert');
    await expect(page.getByTestId('custom-lower')).toHaveValue(String(want.lower));
  });
}

test('mode flip never commits a tick under a price label (value sampled right after the click handler)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await load(page, {}, 'bob');
  await connect(page);
  await page.getByTestId('nav-positions').click();
  await selectPool(page, 'plain');
  const { lower, upper } = await baseRange(page);
  await typeTicks(page, lower, upper);
  await page.evaluate(() => {
    const w = window as unknown as { __seen: string[] };
    w.__seen = [];
    const el = document.querySelector('[data-testid="custom-lower"]') as HTMLInputElement;
    document.addEventListener('click', () => { queueMicrotask(() => w.__seen.push(el.value)); setTimeout(() => w.__seen.push(el.value), 0); });
  });
  await setView(page, 'easy');
  await expect.poll(async () => Number(await page.getByTestId('custom-lower').inputValue())).toBeGreaterThan(0);
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(seen.length).toBeGreaterThanOrEqual(2);
  expect(seen).not.toContain(String(lower)); // a tick (e.g. -196800) must never be visible in the price field
  for (const v of seen) expect(Number(v)).toBeGreaterThan(0);
});

test('errors block submit and read correctly in VI/EN × Easy/Expert; warnings do not block; no overflow at 360 px', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await load(page, {}, 'bob');
  await connect(page);
  await page.getByTestId('nav-positions').click();
  await selectPool(page, 'plain');
  const { lower, upper, spacing } = await baseRange(page);
  const err = page.getByTestId('custom-range-error');
  const submit = page.getByTestId('mint-submit');

  const expert: [string, string, string, string, string][] = [
    // lower, upper, code, EN fragment, VI fragment
    [String(lower + 1), String(upper), 'NOT_ALIGNED', 'multiple of tickSpacing', 'bội của tickSpacing'],
    [String(upper), String(lower), 'LOWER_GE_UPPER', 'must be below', 'phải nhỏ hơn'],
    ['1.5', String(upper), 'NOT_INTEGER', 'whole number', 'số nguyên'],
    ['-900000', String(upper), 'OUT_OF_BOUNDS', 'Out of bounds', 'Ngoài miền'],
  ];
  for (const lang of ['en', 'vi'] as const) {
    await setLang(page, lang);
    await setView(page, 'expert');
    for (const [l, u, code, en, vi] of expert) {
      await typeTicks(page, l, u);
      await expect(err).toHaveAttribute('data-code', code);
      await expect(err).toContainText(lang === 'en' ? en : vi);
      await expect(submit).toBeDisabled();
      await expect(page.getByTestId('mint-preview')).toBeHidden();
      expect(await noHorizontalOverflow(page)).toBe(true);
    }
    await setView(page, 'easy');
    for (const [l, u, code] of [['0', '2000', 'PRICE_INVALID'], ['abc', '2000', 'PRICE_INVALID'], ['2000', '1000', 'LOWER_GE_UPPER']] as const) {
      await typeTicks(page, l, u);
      await expect(err).toHaveAttribute('data-code', code);
      await expect(submit).toBeDisabled();
      expect(await noHorizontalOverflow(page)).toBe(true);
    }
  }

  // Easy: prices are rounded outward; both the typed and the used range are shown.
  await setLang(page, 'vi');
  await setView(page, 'expert');
  await typeTicks(page, lower, upper);
  await setView(page, 'easy'); // converts the ticks to prices (same range)
  await expect.poll(async () => Number(await page.getByTestId('custom-lower').inputValue())).toBeGreaterThan(0);
  const lowText = await page.getByTestId('custom-lower').inputValue();
  const highText = await page.getByTestId('custom-upper').inputValue();
  expect(Number(lowText)).toBeGreaterThan(0);
  await expect(page.getByTestId('custom-used')).toContainText(`tick ${lower} → ${upper}`);
  await page.getByTestId('custom-lower').fill(String(Number(lowText) * 1.0123));
  await page.getByTestId('custom-upper').fill(String(Number(highText) * 0.9871));
  await expect(page.getByTestId('custom-rounding')).toContainText('Đã làm tròn');
  const used = (await page.getByTestId('custom-used').textContent()) ?? '';
  const m = /tick (-?\d+) → (-?\d+)/.exec(used);
  expect(Number(m?.[1]) % spacing === 0 && Number(m?.[2]) % spacing === 0).toBe(true);
  expect(Number(m?.[1])).toBeLessThanOrEqual(lower + 120 * spacing); // sanity: inside the neighbourhood of the preset
  expect(await noHorizontalOverflow(page)).toBe(true);

  // Warnings: above the price (one-sided), narrow, never blocking.
  await setView(page, 'expert');
  await setLang(page, 'en');
  await typeTicks(page, upper + spacing, upper + 4 * spacing);
  await expect(page.getByTestId('custom-warn-OUT_OF_RANGE_BELOW')).toContainText('earns no fees until the price moves up');
  await expect(submit).toBeEnabled();
  await typeTicks(page, lower, lower + spacing);
  await expect(page.getByTestId('custom-warn-NARROW')).toBeVisible();
  await expect(submit).toBeEnabled();
  await setView(page, 'easy');
  await expect(page.getByTestId('custom-warn-NARROW')).toContainText('In plain words');
  expect(await noHorizontalOverflow(page)).toBe(true);
  await setLang(page, 'vi');
  await expect(page.getByTestId('custom-warn-NARROW')).toContainText('Khoảng rất hẹp');
});
