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

type Role = 'trader' | 'alice' | 'bob' | 'mallory';
const acct = (role: Role) => stack.node.accounts[role];
const tokens = () => stack.config['tokens'] as { address: Address; symbol: string; decimals: number }[];
const token = (sym: string) => tokens().find((t) => t.symbol === sym) as { address: Address; decimals: number };
const bal = (t: Address, w: Address) => stack.node.client.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [w] });
const fmt6 = (v: bigint, d: number) => {
  const [i, f = ''] = formatUnits(v, d).split('.');
  const frac = f.slice(0, 6).replace(/0+$/, '');
  return frac === '' ? i : `${i}.${frac}`;
};

async function open(page: Page, role: Role, chainId = '0x7a69') {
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

const posmAbi = parseAbi([
  'function ownerOf(uint256) view returns (address)',
  'function getPositionLiquidity(uint256) view returns (uint128)',
  'function nextTokenId() view returns (uint256)',
]);
const posm = () => (stack.config['deployment'] as { positionManager: Address }).positionManager;
const onchainLiquidity = (id: bigint) => stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName: 'getPositionLiquidity', args: [id] });

const sentHashes = (page: Page) => page.evaluate(() => (window as unknown as { __wallet: { sent: string[] } }).__wallet.sent);

/** Waits until the wallet has sent a NEW transaction after `prev` sends, and THAT hash is CONFIRMED in the UI
 *  (a stale CONFIRMED from the previous operation must not satisfy the wait). */
async function confirmed(page: Page, prev: number) {
  await expect.poll(async () => (await sentHashes(page)).length).toBeGreaterThan(prev);
  await expect.poll(async () => {
    const all = await sentHashes(page);
    return page.getByTestId('tx-status').getAttribute('data-hash').then((h) => h === all[all.length - 1]);
  }).toBe(true);
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED');
}

async function swapAsTrader(page: Page, amount: string) {
  await open(page, 'trader');
  await page.getByTestId('amount').fill(amount);
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.getByTestId('swap-submit').click();
  await confirmed(page, 0);
}

test('WP3-B: LP lifecycle through the UI — mint, fees, collect, decrease 50%, burn', async ({ page, browser }) => {
  const weth = token('WETH');
  const usdc = token('mUSDC-A');
  const alice = acct('alice');
  await open(page, 'alice');
  await page.getByTestId('nav-positions').click();
  await expect(page.getByTestId('coverage')).toHaveAttribute('data-complete', 'true');
  await expect(page.getByTestId('no-positions')).toBeVisible();

  // ---- mint (MEDIUM ±5%) with budgets in the pool's currency order
  const wethIs0 = weth.address.toLowerCase() < usdc.address.toLowerCase();
  const nextId = await stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName: 'nextTokenId' });
  let sent = 0;
  await page.getByTestId('preset-MEDIUM').click();
  await page.getByTestId('mint-amount0').fill(wethIs0 ? '1' : '4000');
  await page.getByTestId('mint-amount1').fill(wethIs0 ? '4000' : '1');
  await page.getByTestId('mint-submit').click();
  await confirmed(page, sent);
  sent = await recordSent(page, `mint #${nextId} WETH/mUSDC-A MEDIUM`, sent);
  expect(await stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName: 'ownerOf', args: [nextId] })).toBe(alice);
  const L = await onchainLiquidity(nextId);
  expect(L > 0n).toBe(true);
  const id = nextId.toString();
  await expect(page.getByTestId(`position-${id}`)).toBeVisible();
  await expect(page.getByTestId(`position-${id}`)).toHaveAttribute('data-range', 'IN_RANGE');
  await expect(page.getByTestId(`liquidity-${id}`)).toContainText(L.toString());

  // ---- a trader swap (separate page / wallet) makes the position earn fees in WETH
  const tp = await browser.newPage();
  await swapAsTrader(tp, '2');
  await recordSent(tp, 'trader swap 2 WETH (fee generation)', 0);
  await tp.close();
  await page.getByTestId('positions-refresh').click();
  const feeText = page.getByTestId(`fees-${id}`);
  await expect(feeText).not.toContainText(wethIs0 ? /^0 WETH/ : /\+ 0 WETH/);

  // ---- collect: fees actually arrive in alice's wallet; liquidity untouched
  const wethBefore = await bal(weth.address, alice);
  await page.getByTestId(`collect-${id}`).click();
  await confirmed(page, sent);
  sent = await recordSent(page, `collect fees #${id}`, sent);
  expect((await bal(weth.address, alice)) > wethBefore).toBe(true);
  expect(await onchainLiquidity(nextId)).toBe(L);

  // ---- decrease 50%: exactly floor(L * 50 / 100) removed
  await page.getByTestId(`decrease-pct-${id}`).fill('50');
  await page.getByTestId(`decrease-${id}`).click();
  await confirmed(page, sent);
  sent = await recordSent(page, `decrease #${id} by 50%`, sent);
  const L2 = L - (L * 50n) / 100n;
  expect(await onchainLiquidity(nextId)).toBe(L2);
  await expect(page.getByTestId(`liquidity-${id}`)).toContainText(L2.toString());

  // ---- risk panel shows position-derived signals with provenance
  await page.getByTestId('nav-risk').click();
  await expect(page.getByTestId('flag-FEE_ESTIMATE_ONLY')).toContainText('StateView');
  await expect(page.getByTestId('activity-row')).toHaveCount(sent);
  await expect(page.locator('[data-testid="activity-row"][data-state="CONFIRMED"]')).toHaveCount(sent);

  // ---- burn (withdraw remaining + burn NFT)
  await page.getByTestId('nav-positions').click();
  await page.getByTestId(`burn-${id}`).click();
  await confirmed(page, sent);
  sent = await recordSent(page, `burn #${id}`, sent);
  await expect(stack.node.client.readContract({ address: posm(), abi: posmAbi, functionName: 'ownerOf', args: [nextId] })).rejects.toThrow();
  await expect(page.getByTestId(`position-${id}`)).toHaveCount(0);
  await expect(page.getByTestId('no-positions')).toBeVisible();

  // ---- wallet account switch (accountsChanged): view re-scopes to bob's seeded NFTs
  const bob = acct('bob');
  await page.evaluate((b) => {
    const w = (window as unknown as { __wallet: { account: string }; ethereum: { emit: (e: string, ...a: unknown[]) => void } });
    w.__wallet.account = b;
    w.ethereum.emit('accountsChanged', [b]);
  }, bob);
  await expect(page.getByTestId('account')).toHaveAttribute('title', bob);
  await expect(page.getByTestId(/^position-\d+$/)).toHaveCount(2);
  expect(receipts.every((r) => r.status === 'success')).toBe(true);
});

// ------------------------------------------------------------------ WP3-C: safety paths

test('WP3-C: wrong wallet chain blocks transactions; switching is explicit (no auto-switch)', async ({ page }) => {
  await open(page, 'trader', '0x1');
  await expect(page.getByTestId('wrong-chain')).toBeVisible();
  await expect(page.getByTestId('wallet-chain')).toHaveClass(/badge-bad/);
  await page.getByTestId('amount').fill('0.1');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible(); // reads are allowed (RPC chain verified)
  await expect(page.getByTestId('swap-submit')).toBeDisabled();
  expect(await page.evaluate(() => (window as unknown as { __wallet: { chainId: string } }).__wallet.chainId)).toBe('0x1'); // nothing switched by itself
  await page.getByTestId('switch-chain').click(); // user action
  await expect(page.getByTestId('wrong-chain')).toHaveCount(0);
  await expect(page.getByTestId('swap-submit')).toBeEnabled();
});

test('WP3-C: wallet rejection ends in REJECTED with nothing mined; then a retry succeeds', async ({ page }) => {
  await open(page, 'trader');
  const head = await stack.node.client.getBlockNumber({ cacheTime: 0 });
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __wallet: { rejectNext: boolean } }).__wallet.rejectNext = true;
  });
  await page.getByTestId('swap-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  expect(await stack.node.client.getBlockNumber({ cacheTime: 0 })).toBe(head);
  expect((await sentHashes(page)).length).toBe(0);
  await page.getByTestId('nav-risk').click();
  await expect(page.getByTestId('activity-row')).toHaveCount(0); // a rejected prompt is not an on-chain activity
  await page.getByTestId('nav-swap').click(); // the swap form is remounted: inputs start empty again
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click(); // fresh quote, explicit second click
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.getByTestId('swap-submit').click();
  await confirmed(page, 0);
  await recordSent(page, 'swap 0.5 WETH after a rejected prompt', 0);
});

test('WP3-C: invalid amount and slippage inputs never reach the wallet', async ({ page }) => {
  await open(page, 'trader');
  for (const bad of ['0', '-1', 'abc', '1e3', '0.0000000000000000001']) {
    await page.getByTestId('amount').fill(bad);
    await expect(page.getByTestId('amount-error')).toBeVisible();
    await expect(page.getByTestId('get-quote')).toBeDisabled();
    await expect(page.getByTestId('swap-submit')).toBeDisabled();
  }
  await page.getByTestId('amount').fill('1');
  await page.getByTestId('slippage').fill('25');
  await expect(page.getByTestId('get-quote')).toBeDisabled();
  await page.getByTestId('slippage').fill('0.5');
  await expect(page.getByTestId('get-quote')).toBeEnabled();
  expect((await sentHashes(page)).length).toBe(0);
});

test('WP3-C: a valid quote with an insufficient balance cannot be submitted', async ({ page }) => {
  await open(page, 'mallory'); // holds no WETH in the devstack
  expect(await bal(token('WETH').address, acct('mallory'))).toBe(0n);
  await page.getByTestId('amount').fill('0.1');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await expect(page.getByTestId('insufficient')).toBeVisible();
  await expect(page.getByTestId('swap-submit')).toBeDisabled();
  expect((await sentHashes(page)).length).toBe(0);
});

test('WP3-C: a config that does not match the chain (Anvil restarted) blocks all transactions', async ({ page }) => {
  await page.route('**/deployment.local.json', async (route) => {
    const cfg = { ...stack.config, deploymentBlockHash: `0x${'de'.repeat(32)}` };
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(cfg) });
  });
  await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: acct('trader'), chainId: '0x7a69' });
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('deployment-status')).toContainText('STALE_DEPLOYMENT');
  await expect(page.getByTestId('deployment-blocked')).toBeVisible();
  await page.getByTestId('connect').click();
  await page.getByTestId('amount').fill('0.1');
  await expect(page.getByTestId('swap-submit')).toBeDisabled();
  await page.getByTestId('nav-positions').click();
  await expect(page.getByTestId('mint-submit')).toBeDisabled();
});
