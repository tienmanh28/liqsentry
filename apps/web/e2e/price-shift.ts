import type { Page } from '@playwright/test';
import { decodeAbiParameters, encodeAbiParameters, toFunctionSelector } from 'viem';

/**
 * Simulated pool price move for the B-I5 / R-09 drift tests: StateView.getSlot0 answers are shifted in the browser
 * only (the node is untouched), so the preview and the click-time rebuild see different prices.
 */
const SLOT0 = toFunctionSelector('getSlot0(bytes32)');
const SLOT0_ABI = [{ type: 'uint160' }, { type: 'int24' }, { type: 'uint24' }, { type: 'uint24' }] as const;
const sqrtAt = (tick: number): bigint => {
  const x = Math.sqrt(1.0001 ** tick) * 2 ** 56; // keep 53-bit precision, scale back by 2^40
  return BigInt(Math.round(x)) << 40n;
};

/** While `shift.ticks !== 0`, every StateView.getSlot0 answer is moved by that many ticks. */
export async function installPriceShift(page: Page, rpc: string) {
  const shift = { ticks: 0 };
  await page.route(rpc, async (route) => {
    const req = route.request();
    if (shift.ticks === 0 || req.method() !== 'POST') return route.continue();
    const body = JSON.parse(req.postData() ?? 'null') as unknown;
    const isSlot0 = (m: { method?: string; params?: { data?: string; input?: string }[] }) => m.method === 'eth_call' && ((m.params?.[0]?.data ?? m.params?.[0]?.input) ?? '').startsWith(SLOT0);
    const list = Array.isArray(body) ? (body as { id: number; method?: string; params?: { data?: string; input?: string }[] }[]) : [body as { id: number; method?: string; params?: { data?: string; input?: string }[] }];
    if (!list.some(isSlot0)) return route.continue();
    const res = await route.fetch();
    const out = (await res.json()) as unknown;
    const answers = Array.isArray(out) ? (out as { id: number; result?: string }[]) : [out as { id: number; result?: string }];
    for (const a of answers) {
      const call = list.find((m) => m.id === a.id);
      if (call === undefined || !isSlot0(call) || a.result === undefined) continue;
      const [, tick, pf, lf] = decodeAbiParameters(SLOT0_ABI, a.result as `0x${string}`);
      const t = tick + shift.ticks;
      a.result = encodeAbiParameters(SLOT0_ABI, [sqrtAt(t), t, pf, lf]);
    }
    return route.fulfill({ response: res, json: out });
  });
  return shift;
}
