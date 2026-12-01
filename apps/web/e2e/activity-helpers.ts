import { expect, type Page } from '@playwright/test';
import { addr, h32 } from '../test/fixtures/api.ts';

/** A runtime config for the shell. No chain is needed: /activity and /lab never read the RPC, so the deployment check just fails (banner) and the pages still work. */
export const runtimeConfig = () => ({
  version: 1,
  chainId: 31337,
  rpcUrl: 'http://127.0.0.1:9',
  deployment: { poolManager: addr('1'), positionManager: addr('2'), permit2: addr('3'), universalRouter: addr('4'), stateView: addr('5') },
  quoter: addr('6'),
  deploymentBlock: '1',
  deploymentBlockHash: h32('7'),
  tokens: [
    { address: addr('c'), symbol: 'WETH', decimals: 18 },
    { address: addr('d'), symbol: 'mUSDC-A', decimals: 6 },
  ],
  pools: [{ name: 'WETH/mUSDC-A', tokenA: addr('c'), tokenB: addr('d'), fee: 3000, tickSpacing: 60 }],
});

export type Mode = 'easy' | 'expert';
export type Lang = 'vi' | 'en';

export async function openPath(page: Page, path: string, o: { mode?: Mode; lang?: Lang } = {}): Promise<void> {
  await page.route('**/deployment.local.json', (r) => r.fulfill({ json: runtimeConfig() }));
  await page.goto(path);
  await expect(page.getByTestId('deployment-status')).toBeVisible();
  if (o.lang !== undefined) await setLang(page, o.lang);
  if (o.mode !== undefined) await page.getByTestId(`display-${o.mode}`).click();
}

export async function setLang(page: Page, l: Lang): Promise<void> {
  if ((await page.getByTestId('lang-toggle').getAttribute('data-lang')) !== l) await page.getByTestId('lang-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('lang', l);
}

export const noHorizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
export const pwned = (page: Page) => page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned);
