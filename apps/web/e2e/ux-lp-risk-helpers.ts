import { expect, type Page } from '@playwright/test';
import { keccak256, type Address, type Hex } from 'viem';
import type { DevStack } from '../scripts/devstack.ts';
import { freezeWallClock, installTestWallet, type TestWalletInit } from './wallet.ts';

/** Shared helpers of the three P5 UX LP/Risk specs. Each spec calls `useStack` once its devstack is up. */
let stack: DevStack;
export const useStack = (s: DevStack) => {
  stack = s;
};
export const getStack = () => stack;

export type Role = 'trader' | 'alice' | 'bob' | 'mallory';
export const acct = (role: Role) => stack.node.accounts[role];
export const posm = () => (stack.config['deployment'] as { positionManager: Address }).positionManager;
export const tokens = () => stack.config['tokens'] as { address: Address; symbol: string }[];
export const wethIs0 = () => {
  const w = tokens().find((t) => t.symbol === 'WETH') as { address: Address };
  const u = tokens().find((t) => t.symbol === 'mUSDC-A') as { address: Address };
  return w.address.toLowerCase() < u.address.toLowerCase();
};

export async function load(page: Page, wallet: Partial<TestWalletInit> | 'none', role: Role = 'bob') {
  if (wallet !== 'none') await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: acct(role), chainId: '0x7a69', ...wallet });
  await freezeWallClock(page);
  await page.goto('/');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
}
export async function connect(page: Page) {
  await page.getByTestId('connect').click();
  await expect(page.getByTestId('wallet-state')).toHaveAttribute('data-state', 'CONNECTED');
}
export const setView = (page: Page, v: 'easy' | 'expert') => page.getByTestId(`display-${v}`).click();
export const setLang = async (page: Page, l: 'vi' | 'en') => {
  if ((await page.getByTestId('lang-toggle').getAttribute('data-lang')) !== l) await page.getByTestId('lang-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('lang', l);
};
export const noHorizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
export type SendRequest = { from: string; to: string; data?: string; input?: string; value?: string };
export const requests = (page: Page) => page.evaluate(() => (window as unknown as { __wallet: { requests: SendRequest[] } }).__wallet.requests);
export const rejectTo = (page: Page, to: string) => page.evaluate((a) => ((window as unknown as { __wallet: { rejectTo: string } }).__wallet.rejectTo = a), to);
export const data = (r: SendRequest) => (r.data ?? r.input) as Hex;

/** Opens Liquidity and returns the first LP NFT id of the connected account. */
export async function firstPosition(page: Page): Promise<string> {
  await page.getByTestId('nav-positions').click();
  const first = page.locator('article.pos').first();
  await expect(first).toBeVisible();
  return ((await first.getAttribute('data-testid')) ?? '').replace('position-', '');
}
export async function fillMint(page: Page) {
  await page.getByTestId('preset-MEDIUM').click();
  await page.getByTestId('mint-amount0').fill(wethIs0() ? '0.1' : '300');
  await page.getByTestId('mint-amount1').fill(wethIs0() ? '300' : '0.1');
}
/** One confirmed LP transaction (collect) so the Activity table has a row. */
export async function collectOnce(page: Page, id: string) {
  await page.getByTestId(`collect-${id}`).click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'CONFIRMED');
}

export const MODES = [
  ['easy', 'vi'],
  ['expert', 'vi'],
  ['expert', 'en'],
  ['easy', 'en'],
] as const;

/**
 * Clicks `button` and returns once THIS click's operation is over: the wallet has received its request to
 * `target` (the last one of the operation, rejected by the test wallet via `rejectTo`) and the status reads
 * REJECTED. Returns every request of this click, approvals first.
 * Waiting for REJECTED alone is not enough: while the click builds its plan (RPC reads) the button stays
 * enabled and the status still shows the PREVIOUS operation's REJECTED, so a slow runner would start the
 * next round early and that late request would be counted in it (CI flake after merge #5).
 */
export async function clickSettled(page: Page, button: string, target: string): Promise<SendRequest[]> {
  const before = (await requests(page)).length;
  await expect(page.getByTestId(button)).toBeEnabled();
  await page.getByTestId(button).click();
  const reached = async () => (await requests(page)).slice(before).some((r) => r.to.toLowerCase() === target.toLowerCase());
  await expect.poll(reached, { message: `${button}: no request to ${target} after the click` }).toBe(true);
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  return (await requests(page)).slice(before);
}

/** Clicks `button` once per mode/language with every PositionManager send rejected; returns the 4 requests. */
export async function fourRounds(page: Page, button: string): Promise<SendRequest[]> {
  const out: SendRequest[] = [];
  for (const [v, l] of MODES) {
    await setView(page, v);
    await setLang(page, l);
    const sent = await clickSettled(page, button, posm());
    expect(sent.length, `${button} ${v}/${l}: exactly one request, the LP action (no approvals left)`).toBe(1);
    out.push(sent[0] as SendRequest);
  }
  return out;
}
export function expectIdentical(rs: SendRequest[]) {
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

/**
 * F1 (FE-AC-19): on the current page, (a) every glossary tooltip, when opened, lies fully inside the
 * viewport horizontally, and (b) a label that is only a glossary Term in a label–value table is
 * left-aligned like the other labels (every text line starts at the label's left edge).
 * Returns human-readable problems (empty = OK).
 */
export async function termLayoutIssues(page: Page): Promise<string[]> {
  const align = await page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll('.kv > span:nth-child(odd)').forEach((label) => {
      // a label that is just one Term (its hidden tooltip text is inside the same span)
      const btn = label.children.length === 1 && label.firstElementChild?.classList.contains('term') ? label.querySelector(':scope > .term > .term-btn') : null;
      if (btn === null) return;
      const l = label.getBoundingClientRect().left;
      const r = document.createRange();
      r.selectNodeContents(btn);
      for (const q of Array.from(r.getClientRects())) if (q.width > 0 && Math.abs(q.left - l) > 1.5) out.push(`label "${(btn.textContent ?? '').trim()}" line starts ${q.left.toFixed(1)} vs label left ${l.toFixed(1)}`);
    });
    return out;
  });
  const keys = await page.locator('.term').evaluateAll((els) => els.map((e) => (e.getAttribute('data-testid') ?? '').replace('term-', '')));
  const tips: string[] = [];
  for (const [i, k] of keys.entries()) {
    const term = page.locator('.term').nth(i);
    if (!(await term.isVisible())) continue;
    await term.locator('button').focus();
    const box = await term.locator('.tip').boundingBox();
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    if (box === null) tips.push(`tip ${k} not shown`);
    else if (box.x < -0.5 || box.x + box.width > vw + 0.5) tips.push(`tip ${k} x=${box.x.toFixed(1)} w=${box.width.toFixed(1)} vw=${vw}`);
    await page.keyboard.press('Escape');
  }
  return [...align, ...tips];
}
