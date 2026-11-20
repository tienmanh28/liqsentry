import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { keccak256, type Address } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { normalizedHash } from '../test/normalize.ts';
import { clickSettled, connect, data, expectIdentical, fillMint, firstPosition, fourRounds, getStack, load, MODES, posm, rejectTo, requests, setLang, setView, useStack, wethIs0, type SendRequest } from './ux-lp-risk-helpers.ts';

/** P5 L2: calldata previews for increase / decrease / collect / burn, and normalised hashes across mode × language. */
const DIST = join(import.meta.dirname, '..', 'dist');
let stack: DevStack;

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9285, outFiles: [join(DIST, 'deployment.local.json')] });
  useStack(stack);
});
test.afterAll(() => stack?.stop());

const router = () => (getStack().config['deployment'] as { universalRouter: Address }).universalRouter;

async function openPreview(page: Page, kind: string, id: string) {
  const box = page.getByTestId(`lp-prev-${kind}-${id}`);
  if ((await box.getAttribute('open')) === null) await box.locator('summary').click();
  await expect(box).toHaveAttribute('open', '');
}

test('previews of increase/decrease/collect/burn equal the calldata the button sends; Easy explains, Expert shows raw; burn warns; exit not blocked', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  const id = await firstPosition(page);
  await setLang(page, 'en');
  const sentLast = async () => {
    const r = await requests(page);
    return r[r.length - 1] as SendRequest;
  };

  // Inputs for increase / decrease: typed once; a rejected send reloads the list but keeps them (L7).
  const pos = page.getByTestId(`position-${id}`);
  await pos.locator('input.small').nth(1).fill('0.001');
  await pos.locator('input.small').nth(2).fill('1');
  await pos.getByTestId(`decrease-pct-${id}`).fill('25');

  for (const kind of ['collect', 'decrease', 'increase', 'burn'] as const) {
    await setView(page, 'expert');
    await openPreview(page, kind, id);
    const calldata = page.getByTestId(`lp-prev-${kind}-${id}-calldata`);
    await expect(calldata).toBeVisible();
    const previewData = (await calldata.getAttribute('data-value')) as string;
    await expect(page.getByTestId(`lp-prev-${kind}-${id}-hash`)).toHaveAttribute('data-value', keccak256(previewData as `0x${string}`));
    if (kind === 'decrease' || kind === 'burn') await expect(page.getByTestId(`lp-prev-${kind}-${id}-amount0`)).toBeVisible();
    if (kind === 'increase') await expect(page.getByTestId(`lp-prev-${kind}-${id}-body`)).toContainText('Permit2');
    // The real button sends exactly that calldata (the click rebuilds at the same block: nothing was mined).
    const before = (await requests(page)).length;
    await page.getByTestId(`${kind}-${id}`).click();
    await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(before);
    await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
    expect(data(await sentLast()), kind).toBe(previewData);
    // Easy: a plain sentence, no raw table. The exit message is shown for decrease/collect/burn.
    await setView(page, 'easy');
    await setLang(page, 'vi');
    await openPreview(page, kind, id);
    await expect(page.getByTestId(`lp-prev-${kind}-${id}-summary`)).toBeVisible();
    await expect(page.getByTestId(`lp-prev-${kind}-${id}-raw`)).toBeHidden();
    if (kind !== 'increase') await expect(page.getByTestId(`lp-prev-${kind}-${id}`)).toContainText('không bị oracle hay TradeGuard chặn');
    await setLang(page, 'en');
  }
  // Burn warning is visible without opening anything, in both modes and languages.
  for (const [v, l] of MODES) {
    await setView(page, v);
    await setLang(page, l);
    await expect(page.getByTestId(`lp-prev-burn-${id}-warn`)).toContainText(l === 'vi' ? 'Không hoàn tác được' : 'Cannot be undone');
  }
  // Invalid inputs: no preview, a hint instead; the exit actions stay enabled.
  await pos.getByTestId(`decrease-pct-${id}`).fill('0');
  await setView(page, 'expert');
  await openPreview(page, 'decrease', id);
  await expect(page.getByTestId(`lp-prev-decrease-${id}-calldata`)).toBeHidden();
  await expect(page.getByTestId(`lp-prev-decrease-${id}`)).toContainText('valid amount');
  await expect(page.getByTestId(`collect-${id}`)).toBeEnabled();
  await expect(page.getByTestId(`burn-${id}`)).toBeEnabled();
});

test('normalised calldata hash (deadline fixed) is identical across the 4 mode × language combinations for swap, mint, increase, decrease, collect, burn', async ({ page }) => {
  test.setTimeout(300_000);
  await load(page, {}, 'bob');
  await connect(page);
  const id = await firstPosition(page);
  const pos = page.getByTestId(`position-${id}`);
  await pos.locator('input.small').nth(1).fill('0.001');
  await pos.locator('input.small').nth(2).fill('1');
  await pos.getByTestId(`decrease-pct-${id}`).fill('25');

  const hashes: Record<string, string[]> = {};
  const note = (flow: string, rs: SendRequest[]) => {
    hashes[flow] = rs.map((r) => normalizedHash(data(r)));
    expectIdentical(rs.map((r) => r)); // raw identical too (no block between rounds)
  };

  // LP flows: approvals are mined in round 0 (rejected main), then four rounds.
  await rejectTo(page, posm());
  await clickSettled(page, `increase-${id}`, posm());
  await page.getByTestId('nav-positions').click();
  // One real click per mode x language round; the typed row inputs survive the reload after each rejection.
  for (const flow of ['collect', 'decrease', 'increase', 'burn'] as const) note(flow, await fourRounds(page, `${flow}-${id}`));

  await setView(page, 'expert');
  await fillMint(page);
  await clickSettled(page, 'mint-submit', posm());
  note('mint', await fourRounds(page, 'mint-submit'));

  // Swap
  await page.getByTestId('nav-swap').click();
  await rejectTo(page, router());
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await clickSettled(page, 'swap-submit', router()); // approvals (if any) are mined, the swap itself is rejected
  const swaps: SendRequest[] = [];
  for (const [v, l] of MODES) {
    await setView(page, v);
    await setLang(page, l);
    await page.getByTestId('get-quote').click();
    await expect(page.getByTestId('quote')).toBeVisible();
    const sent = await clickSettled(page, 'swap-submit', router());
    expect(sent.length, `swap ${v}/${l}: exactly one request, the swap (no approvals left)`).toBe(1);
    swaps.push(sent[0] as SendRequest);
  }
  hashes['swap'] = swaps.map((r) => normalizedHash(data(r)));

  for (const flow of ['swap', 'mint', 'increase', 'decrease', 'collect', 'burn']) {
    const h = hashes[flow] ?? [];
    expect(h.length, flow).toBe(4);
    expect(new Set(h).size, `${flow}: ${h.join(',')}`).toBe(1);
  }
  console.log(JSON.stringify({ P5LP05_NORMALIZED_HASH_ANVIL: Object.fromEntries(Object.entries(hashes).map(([k, v]) => [k, v[0]])) }));
});

test('a slow round 0 is settled before the rounds start: its request never lands in a later round (CI flake after #5)', async ({ page }) => {
  test.setTimeout(180_000);
  // Like a slow CI runner: every RPC call of the page made in the 1.5 s after the round-0 click is held until then,
  // so the plan of that click is still being built (button enabled, old REJECTED status shown) when the rounds start.
  let holdUntil = 0;
  await page.route(getStack().node.rpc, async (r) => {
    const wait = holdUntil - Date.now();
    if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
    await r.continue();
  });
  await load(page, {}, 'bob');
  await connect(page);
  await rejectTo(page, posm());
  await page.getByTestId('nav-positions').click();
  await setView(page, 'expert');
  // A first rejected send, so that the status already reads REJECTED before round 0 (as in the hash test).
  await page.getByTestId(`collect-${await firstPosition(page)}`).click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  await fillMint(page);
  await expect(page.getByTestId('mint-raw-calldata')).toBeVisible();
  const start = (await requests(page)).length;

  // Round 0 with amounts X, slow.
  holdUntil = Date.now() + 1_500;
  const round0 = await clickSettled(page, 'mint-submit', posm());

  // Amounts Y, then the 4 rounds: each must carry Y and be exactly one request.
  const x = (await page.getByTestId('mint-raw-calldata').getAttribute('data-value')) as string;
  await page.getByTestId('mint-amount0').fill(wethIs0() ? '0.2' : '600');
  await page.getByTestId('mint-amount1').fill(wethIs0() ? '600' : '0.2');
  await expect(page.getByTestId('mint-raw-calldata')).not.toHaveAttribute('data-value', x);
  const y = (await page.getByTestId('mint-raw-calldata').getAttribute('data-value')) as string;
  const rounds = await fourRounds(page, 'mint-submit');

  expect(round0.map(data), 'round 0 sent X before the rounds started').toEqual([x]);
  expect(rounds.map(data), 'every round sent Y').toEqual([y, y, y, y]);
  expect((await requests(page)).length - start, 'nothing else was sent').toBe(5);
});
