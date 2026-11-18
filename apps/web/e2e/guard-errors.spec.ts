import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { toFunctionSelector, type Address } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { connect, load, requests, setLang, setView, useStack } from './ux-lp-risk-helpers.ts';
import { pickGuardPool, setOracle, verdictAfter } from './guard-helpers.ts';
import { translate, type StringKey } from '../src/i18n/strings.ts';
import { tradeGuardErrorsAbi } from '../src/lib/tradeguardErrors.ts';

/**
 * P5 Phase 2, Gate 3 (p5guard-03): every revert below is a REAL hook/oracle revert on Anvil (the mock
 * oracle is moved by the harness, deployer = updater). The UI names it by the exact decoded error:
 * a VI/EN message in both modes; Expert adds name, selector and raw data. Same mapping for the
 * preview (guard-revert), the quote (quote-revert) and a swap whose simulation fails (tx-revert).
 */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9185, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const selectorOf = (name: string) => {
  const e = tradeGuardErrorsAbi.find((x) => x.name === name);
  if (e === undefined) throw new Error(`no ABI entry ${name}`);
  return toFunctionSelector(`${e.name}(${e.inputs.map((i) => i.type).join(',')})`);
};
const msg = (lang: 'vi' | 'en', name: string) => translate(lang, `guard.err.${name}` as StringKey);

/** Checks one rendered revert block in the 4 display combinations. */
async function checkRevert(page: Page, testId: string, name: string) {
  const box = page.getByTestId(testId);
  await expect(box).toHaveAttribute('data-error', name);
  await expect(box).toHaveAttribute('data-selector', selectorOf(name));
  for (const [v, l] of [['easy', 'vi'], ['easy', 'en'], ['expert', 'vi'], ['expert', 'en']] as const) {
    await setView(page, v);
    await setLang(page, l);
    await expect(page.getByTestId(`${testId}-msg`), `${name} ${v}/${l}`).toHaveText(msg(l, name));
    const raw = page.getByTestId(`${testId}-raw`);
    if (v === 'easy') {
      await expect(raw, `${name} easy hides raw`).toHaveCount(0);
    } else {
      await expect(raw).toContainText(name);
      await expect(raw).toContainText(selectorOf(name));
      await expect(page.getByTestId(`${testId}-data`)).toHaveAttribute('data-value', new RegExp(`^${selectorOf(name)}`));
    }
  }
  await setLang(page, 'vi');
}

const ORACLE_CASES: [string, Parameters<typeof setOracle>[1]][] = [
  ['StaleOraclePrice', { offsetBps: 0n, ageSeconds: 4000n }],
  ['NoOracleTimestamp', { offsetBps: 0n, updatedAt: 0n }],
  ['BadOraclePrice', { answer: 0n }],
  ['FutureOracleTimestamp', { offsetBps: 0n, ageSeconds: -1000n }],
  ['OracleDecimalsMismatch', { offsetBps: 0n, decimals: 8 }],
  // Price out of domain: answer above P_MAX = 2^192 - 1 (decimals 18).
  ['OraclePriceOverflow', { answer: 2n ** 192n }],
];

test('Gate 3: oracle stale / missing / bad / future / decimals / out-of-domain — preview and quote name the exact error (VI/EN, both modes)', async ({ browser }) => {
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  await pickGuardPool(page, 'WETH');
  await page.getByTestId('amount').fill('0.001');
  for (const [name, round] of ORACLE_CASES) {
    const b = await setOracle(stack, round);
    expect(await verdictAfter(page, b), name).toBe('ORACLE_FAIL_CLOSED');
    await checkRevert(page, 'guard-revert', name);
    await page.getByTestId('get-quote').click();
    await checkRevert(page, 'quote-revert', name);
    await expect(page.getByTestId('quote')).toHaveCount(0);
  }
  await page.close();
});

test('Gate 3: deviation > M on the worsening side — WorseningSwapBlocked with its arguments in Expert', async ({ browser }) => {
  const b = await setOracle(stack, { offsetBps: 500n });
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  await pickGuardPool(page, 'WETH');
  await page.getByTestId('amount').fill('0.001');
  expect(await verdictAfter(page, b)).toBe('BLOCKED');
  await checkRevert(page, 'guard-revert', 'WorseningSwapBlocked');
  await page.getByTestId('get-quote').click();
  await checkRevert(page, 'quote-revert', 'WorseningSwapBlocked');
  await setView(page, 'expert');
  await expect(page.getByTestId('quote-revert-raw')).toContainText('args');
  await page.close();
});

test('Gate 3: oracle goes stale after a good quote — the swap simulation fails, nothing reaches the router, tx-revert names StaleOraclePrice', async ({ browser }) => {
  const fresh = await setOracle(stack, { offsetBps: 0n });
  const page = await browser.newPage();
  await load(page, {}, 'trader');
  await connect(page);
  await pickGuardPool(page, 'WETH');
  await page.getByTestId('amount').fill('0.001');
  expect(await verdictAfter(page, fresh)).toBe('ALLOWED');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await setOracle(stack, { offsetBps: 0n, ageSeconds: 4000n });
  await page.getByTestId('swap-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'FAILED');
  await checkRevert(page, 'tx-revert', 'StaleOraclePrice');
  const router = (stack.config['deployment'] as { universalRouter: Address }).universalRouter.toLowerCase();
  expect((await requests(page)).filter((r) => r.to?.toLowerCase() === router)).toHaveLength(0);
  await page.close();
});
