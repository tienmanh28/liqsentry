import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { encodeAbiParameters, toFunctionSelector, type Address } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { acct, connect, firstPosition, load, noHorizontalOverflow, posm, rejectTo, requests, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';

/**
 * R-10: the SDK's plan.risk and plan.warnings are shown before the wallet opens. HIGH keeps the send button locked
 * until the user ticks the confirmation for that very risk (Master Spec has no HIGH rule: FB-3 fallback, for the Owner).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9485, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const TEXT = {
  operator: { vi: 'vai trò operator của', en: 'act as operator of' },
  notes: { vi: 'Lưu ý về giao dịch', en: 'Notes on this transaction' },
  burn: { vi: 'sẽ bị hủy; không thể hoàn tác', en: 'is destroyed; this cannot be undone' },
} as const;
const COMBOS = [
  ['vi', 'easy'],
  ['vi', 'expert'],
  ['en', 'easy'],
  ['en', 'expert'],
] as const;

async function quote(page: import('@playwright/test').Page, amount: string) {
  await page.getByTestId('amount').fill(amount);
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
}

test('R-10 control: a normal swap has no risk banner and the button is not locked', async ({ page }) => {
  await load(page, {}, 'trader');
  await connect(page);
  await quote(page, '0.5');
  await expect(page.getByTestId('swap-submit')).toBeEnabled();
  await expect(page.getByTestId('swap-risk')).toHaveCount(0);
});

/**
 * Warnings on a LOW plan, on the real stack: when the caller is not the owner, the SDK adds "acting as operator of #id
 * owned by ..." to collect (still LOW: the fees go to the owner). The web lists only the account's own NFTs, so this is
 * simulated in the browser: PositionManager.ownerOf answers alice and isApprovedForAll(alice, bob) answers true. The
 * node is untouched; every wallet request to the PositionManager is rejected.
 * HIGH is not reachable from the web today (recipient is always the caller / the owner, approvals are exact, and a
 * swap with minimum 0 is refused by the SDK), so the HIGH lock is covered by the unit tests (test/plan-risk.test.ts).
 */
const OWNER_OF = toFunctionSelector('ownerOf(uint256)');
const FOR_ALL = toFunctionSelector('isApprovedForAll(address,address)');
type RpcMsg = { id: number; method?: string; params?: { data?: string; input?: string }[] };
async function installOperatorView(page: Page, rpc: string, owner: Address) {
  const on = { value: false };
  await page.route(rpc, async (route) => {
    const req = route.request();
    if (!on.value || req.method() !== 'POST') return route.continue();
    const body = JSON.parse(req.postData() ?? 'null') as unknown;
    const list = (Array.isArray(body) ? body : [body]) as RpcMsg[];
    const sel = (m: RpcMsg) => (m.method === 'eth_call' ? ((m.params?.[0]?.data ?? m.params?.[0]?.input) ?? '').slice(0, 10) : '');
    if (!list.some((m) => sel(m) === OWNER_OF || sel(m) === FOR_ALL)) return route.continue();
    const res = await route.fetch();
    const out = (await res.json()) as unknown;
    for (const a of (Array.isArray(out) ? out : [out]) as { id: number; result?: string }[]) {
      const call = list.find((m) => m.id === a.id);
      if (call === undefined || a.result === undefined) continue;
      if (sel(call) === OWNER_OF) a.result = encodeAbiParameters([{ type: 'address' }], [owner]);
      if (sel(call) === FOR_ALL) a.result = encodeAbiParameters([{ type: 'bool' }], [true]);
    }
    return route.fulfill({ response: res, json: out });
  });
  return on;
}

test('R-10 LOW with warnings: the SDK operator warning is shown (VI/EN, Easy/Expert, 360/1440), no box, button not locked, the click sends', async ({ page }) => {
  test.setTimeout(180_000);
  const view = await installOperatorView(page, stack.node.rpc, acct('alice'));
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  const id = await firstPosition(page);
  view.value = true; // from here on, #id reads as alice's, with bob as her operator
  await page.getByTestId(`lp-prev-collect-${id}`).locator('summary').click();
  const banner = page.getByTestId(`lp-risk-collect-${id}`);
  const button = page.getByTestId(`collect-${id}`);
  await expect(banner).toHaveAttribute('data-level', 'LOW');
  for (const size of [360, 1440] as const) {
    await page.setViewportSize({ width: size, height: 900 });
    for (const [lang, v] of COMBOS) {
      await setLang(page, lang);
      await setView(page, v);
      await expect(banner).toContainText(TEXT.notes[lang]);
      await expect(banner).toContainText(TEXT.operator[lang]);
      await expect(banner).toContainText(`#${id}`);
      await expect(banner).not.toContainText(/MEV|front-?run|sandwich/i);
      await expect(page.getByTestId(`lp-risk-collect-${id}-ack`)).toHaveCount(0);
      await expect(page.getByTestId(`lp-risk-collect-${id}-raw`)).toHaveCount(v === 'expert' ? 1 : 0);
      if (v === 'expert') await expect(page.getByTestId(`lp-risk-collect-${id}-raw`)).toContainText(`acting as operator of #${id}`);
      await expect(button).toBeEnabled();
      expect(await noHorizontalOverflow(page), `no horizontal overflow at ${size}px ${lang}/${v}`).toBe(true);
    }
  }
  expect(await requests(page)).toHaveLength(0);
  await button.click();
  await expect.poll(async () => (await requests(page)).length, 'a LOW plan is not held back').toBeGreaterThan(0);
});

test('R-10 MEDIUM: burn shows its SDK warning (VI/EN), with no confirmation box and the button not locked', async ({ page }) => {
  await load(page, {}, 'bob');
  await connect(page);
  const id = await firstPosition(page);
  await page.getByTestId(`lp-prev-burn-${id}`).locator('summary').click();
  const banner = page.getByTestId(`lp-risk-burn-${id}`);
  await expect(banner).toHaveAttribute('data-level', 'MEDIUM');
  for (const [lang, view] of COMBOS) {
    await setLang(page, lang);
    await setView(page, view);
    await expect(banner).toContainText(TEXT.burn[lang]);
    await expect(banner).toContainText(`#${id}`);
    await expect(banner).not.toContainText(/MEV/i);
    await expect(page.getByTestId(`lp-risk-burn-${id}-ack`)).toHaveCount(0);
    await expect(page.getByTestId(`burn-${id}`)).toBeEnabled();
  }
  expect(await requests(page)).toHaveLength(0);
});
