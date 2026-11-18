import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { keccak256, type Address } from 'viem';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { normalizedHash } from '../test/normalize.ts';
import { connect, data, expectIdentical, fillMint, firstPosition, fourRounds, getStack, load, MODES, posm, rejectTo, requests, setLang, setView, useStack, type SendRequest } from './ux-lp-risk-helpers.ts';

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

  // Inputs for increase / decrease (refilled per round: a rejected send refreshes the list).
  const pos = page.getByTestId(`position-${id}`);
  const fillInputs = async () => {
    await pos.locator('input.small').nth(1).fill('0.001');
    await pos.locator('input.small').nth(2).fill('1');
    await pos.getByTestId(`decrease-pct-${id}`).fill('25');
  };
  await fillInputs();

  for (const kind of ['collect', 'decrease', 'increase', 'burn'] as const) {
    await fillInputs();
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
    await fillInputs(); // a rejected send reloads the list and resets the row's inputs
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

  const fillInputs = async () => {
    await pos.locator('input.small').nth(1).fill('0.001');
    await pos.locator('input.small').nth(2).fill('1');
    await pos.getByTestId(`decrease-pct-${id}`).fill('25');
  };
  /** Like fourRounds, but refills the row inputs and retries a click lost to the list reload (never sends twice). */
  const rounds = async (button: string): Promise<SendRequest[]> => {
    const out: SendRequest[] = [];
    for (const [v, l] of MODES) {
      await setView(page, v);
      await setLang(page, l);
      const before = (await requests(page)).length;
      await expect(async () => {
        if ((await requests(page)).length === before) {
          await fillInputs();
          await page.getByTestId(button).click({ timeout: 2000 });
        }
        expect((await requests(page)).length).toBe(before + 1);
      }).toPass({ timeout: 20_000 });
      await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
      out.push((await requests(page)).at(-1) as SendRequest);
    }
    return out;
  };
  const hashes: Record<string, string[]> = {};
  const note = (flow: string, rs: SendRequest[]) => {
    hashes[flow] = rs.map((r) => normalizedHash(data(r)));
    expectIdentical(rs.map((r) => r)); // raw identical too (no block between rounds)
  };

  // LP flows: approvals are mined in round 0 (rejected main), then four rounds.
  await rejectTo(page, posm());
  await page.getByTestId(`increase-${id}`).click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  await page.getByTestId('nav-positions').click();
  for (const flow of ['collect', 'decrease', 'increase', 'burn'] as const) note(flow, await rounds(`${flow}-${id}`));

  await setView(page, 'expert');
  await fillMint(page);
  await page.getByTestId('mint-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  note('mint', await fourRounds(page, 'mint-submit'));

  // Swap
  await page.getByTestId('nav-swap').click();
  await rejectTo(page, router());
  await page.getByTestId('amount').fill('0.5');
  await page.getByTestId('get-quote').click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.getByTestId('swap-submit').click();
  await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
  const swaps: SendRequest[] = [];
  for (const [v, l] of MODES) {
    await setView(page, v);
    await setLang(page, l);
    const before = (await requests(page)).length;
    await page.getByTestId('get-quote').click();
    await expect(page.getByTestId('quote')).toBeVisible();
    await expect(page.getByTestId('swap-submit')).toBeEnabled();
    await page.getByTestId('swap-submit').click();
    await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(before);
    await expect(page.getByTestId('tx-status')).toHaveAttribute('data-state', 'REJECTED');
    swaps.push((await requests(page)).at(-1) as SendRequest);
  }
  hashes['swap'] = swaps.map((r) => normalizedHash(data(r)));

  for (const flow of ['swap', 'mint', 'increase', 'decrease', 'collect', 'burn']) {
    const h = hashes[flow] ?? [];
    expect(h.length, flow).toBe(4);
    expect(new Set(h).size, `${flow}: ${h.join(',')}`).toBe(1);
  }
  console.log(JSON.stringify({ P5LP05_NORMALIZED_HASH_ANVIL: Object.fromEntries(Object.entries(hashes).map(([k, v]) => [k, v[0]])) }));
});
