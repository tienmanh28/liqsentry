import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { formatUnits, parseAbi, type Address } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { installTestWallet } from './wallet.ts';

const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;
const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)']);
const receipts: { step: string; hash: string; block: string; status: string; gasUsed: string }[] = [];

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 8945, outFiles: [join(DIST, 'deployment.local.json')] });
});
test.afterAll(() => {
  stack?.stop();
  console.log(JSON.stringify({ WP3_E2E_RECEIPTS: receipts }));
});

const acct = (role: 'trader' | 'alice' | 'bob') => stack.node.accounts[role];
const tokens = () => stack.config['tokens'] as { address: Address; symbol: string; decimals: number }[];
const token = (sym: string) => tokens().find((t) => t.symbol === sym) as { address: Address; decimals: number };
const bal = (t: Address, w: Address) => stack.node.client.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [w] });
const fmt6 = (v: bigint, d: number) => {
  const [i, f = ''] = formatUnits(v, d).split('.');
  const frac = f.slice(0, 6).replace(/0+$/, '');
  return frac === '' ? i : `${i}.${frac}`;
};

async function open(page: Page, role: 'trader' | 'alice' | 'bob', chainId = '0x7a69') {
  await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: acct(role), chainId });
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
  await page.getByTestId('connect').click();
  await expect(page.getByTestId('account')).toBeVisible();
}

/** Records every tx the test wallet sent since `from`, with its mined receipt. */
async function recordSent(page: Page, step: string, from: number): Promise<number> {
  const sent = (await page.evaluate(() => (window as unknown as { __wallet: { sent: string[] } }).__wallet.sent)) as string[];
  for (const h of sent.slice(from)) {
    const r = await stack.node.client.getTransactionReceipt({ hash: h as `0x${string}` });
    receipts.push({ step, hash: h, block: r.blockNumber.toString(), status: r.status, gasUsed: r.gasUsed.toString() });
  }
  return sent.length;
}

test('Gate A: connect, quote and swap through the UI on local Anvil', async ({ page }) => {
  await open(page, 'trader');
  await expect(page.getByTestId('token-in')).toHaveText('WETH');
  await expect(page.getByTestId('balance-in')).not.toHaveText(/—/);
  const usdc = token('mUSDC-A');
  const before = await bal(usdc.address, acct('trader'));
  await page.getByTestId('amount').fill('1');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  const quoted = (await page.getByTestId('quoted-amount').textContent())?.replace(' mUSDC-A', '').trim();
  await expect(page.getByTestId('min-received')).toBeVisible();
  await page.getByTestId('swap-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED');
  await recordSent(page, 'swap 1 WETH -> mUSDC-A (approvals + swap)', 0);
  const got = (await bal(usdc.address, acct('trader'))) - before;
  expect(fmt6(got, usdc.decimals)).toBe(quoted);
  expect(receipts.every((r) => r.status === 'success')).toBe(true);
});
