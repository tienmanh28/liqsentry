import { expect, test, type Browser } from '@playwright/test';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installTestWallet } from './wallet.ts';

/**
 * P5 Phase 2 (Owner decision A, 19/11/2026): the devstack has ONE TradeGuard pool next to the unhooked
 * pools; the app allowlists exactly the configured 5-field PoolKey and refuses a config whose hooked
 * entry does not match the hook on-chain (Gate 1, p5guard-01).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9125, outFiles: [join(DIST, 'deployment.local.json')] });
});
test.afterAll(() => stack?.stop());

type Entry = { name: string; poolKey: Record<string, unknown>; hook: string; oracle: string; maxDeviationBps: number; maxAgeSeconds: number };
const guardEntry = () => (stack.config['hookedPools'] as Entry[])[0] as Entry;

async function open(browser: Browser, tamper?: (e: Entry) => Entry) {
  const page = await browser.newPage();
  if (tamper !== undefined) {
    await page.route('**/deployment.local.json', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...stack.config, hookedPools: [tamper(structuredClone(guardEntry()))] }) }),
    );
  }
  await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: stack.node.accounts.trader, chainId: '0x7a69' });
  await page.goto('/');
  return page;
}

test('Gate 1: the TradeGuard pool is listed (dynamic fee, its hook) on Swap and Liquidity when the config matches the chain', async ({ browser }) => {
  const e = guardEntry();
  expect(e.poolKey['hooks']).toBe(e.hook);
  expect(e.poolKey['fee']).toBe(0x800000);
  expect([e.maxDeviationBps, e.maxAgeSeconds]).toEqual([200, 3600]);
  const page = await open(browser);
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
  const opts = await page.getByTestId('pool-select').locator('option').allTextContents();
  expect(opts.length).toBe((stack.config['pools'] as unknown[]).length + 1);
  const guardOpt = opts.findIndex((o) => o.includes('TradeGuard'));
  expect(guardOpt).toBeGreaterThanOrEqual(0);
  expect(opts[guardOpt]).toContain('phí động');
  expect(opts.join(' ')).not.toContain('838');
  await page.getByTestId('pool-select').selectOption(String(guardOpt));
  await expect(page.getByTestId('pool-hooks')).toContainText(e.hook.slice(0, 6));
  await page.getByTestId('nav-positions').click();
  await expect(page.getByTestId('mint-pool').locator('option', { hasText: 'TradeGuard' })).toHaveCount(1);
  await page.close();
});

test('Gate 1: a hooked entry that differs from the hook on-chain blocks the app (fail-closed)', async ({ browser }) => {
  const tokenWithCode = (stack.config['tokens'] as { address: string }[])[0]?.address as string;
  const cases: [string, (e: Entry) => Entry, RegExp][] = [
    ['other hook address (valid bits, no code)', (e) => {
      const h = '0x1234567890abcdef1234567890abcdef12340080';
      return { ...e, hook: h, poolKey: { ...e.poolKey, hooks: h } };
    }, /no code at hook/],
    ['tickSpacing changed', (e) => ({ ...e, poolKey: { ...e.poolKey, tickSpacing: 10 } }), /supportedKey/],
    ['M changed to 300 bps', (e) => ({ ...e, maxDeviationBps: 300 }), /maxDeviationBps/],
    ['maxAge changed', (e) => ({ ...e, maxAgeSeconds: 60 }), /maxAge/],
    ['oracle replaced', (e) => ({ ...e, oracle: tokenWithCode }), /oracle differs/],
  ];
  for (const [what, tamper, re] of cases) {
    const page = await open(browser, tamper);
    await expect(page.getByTestId('deployment-status'), what).toHaveAttribute('data-ok', 'false');
    await expect(page.getByTestId('deployment-status'), what).toContainText('INVALID');
    await expect(page.getByTestId('deployment-status'), what).toContainText(re);
    await expect(page.getByTestId('deployment-blocked'), what).toBeVisible();
    await page.getByTestId('connect').click();
    await page.getByTestId('amount').fill('0.1');
    await expect(page.getByTestId('swap-submit'), what).toBeDisabled();
    await page.close();
  }
});

test('Gate 1: a malformed hooked entry is rejected before any chain read', async ({ browser }) => {
  const cases: [string, (e: Entry) => Entry][] = [
    ['hook differs from poolKey.hooks', (e) => ({ ...e, hook: '0x1234567890abcdef1234567890abcdef12340080' })],
    ['static fee', (e) => ({ ...e, poolKey: { ...e.poolKey, fee: 3000 } })],
    ['extra hook permission bit', (e) => {
      const h = `${e.hook.slice(0, -2)}c0`;
      return { ...e, hook: h, poolKey: { ...e.poolKey, hooks: h } };
    }],
  ];
  for (const [what, tamper] of cases) {
    const page = await open(browser, tamper);
    await expect(page.getByTestId('config-error'), what).toBeVisible();
    await expect(page.getByTestId('swap-submit'), what).toHaveCount(0);
    await page.close();
  }
});
