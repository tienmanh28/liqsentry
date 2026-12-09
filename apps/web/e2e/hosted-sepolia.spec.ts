import { expect, test, type Page, type Route } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { headersFor, parseCsp, parseHeaders } from '../scripts/security-headers.ts';
import { FAKE_PORT, FakeApi } from './fake-api.ts';
import { StaticHeadersServer } from './static-headers.ts';

/**
 * P7-5: the HOSTED Sepolia build (VITE_LIQSENTRY_NETWORK=sepolia) in a real browser. It is built here, into its own temp dir, with
 * the headers of the `_headers` that build WROTE, served by the loopback static host (like Cloudflare Pages). The API and RPC origins are
 * https names that do not exist: page.route answers them (the API from the local fake), so no request leaves the machine. What this
 * proves: the page reads /deployment.sepolia.json (never the local file), the CSP is exactly 'self' + the two origins, the strict
 * CSP blocks a third origin, and the cold-start hint shows only where a sleeping free server causes the state. What it cannot prove
 * (a real Render / Pages host, a real Sepolia RPC) is listed in the P7-5 report.
 */
const WEB = join(import.meta.dirname, '..');
const API = 'https://liqsentry-api.onrender.example';
const RPC = 'https://rpc.sepolia.example';
const LOGS = 'https://sepolia.gateway.tenderly.co'; // P7-6c-1: the default LP-scan RPC (the build sets no LIQSENTRY_WEB_LOGS_RPC_URL); every request to it is mocked
const HASH = `0x${'ab'.repeat(32)}`;
const HOST_PORT = 5320;
const OUT = mkdtempSync(join(tmpdir(), 'liqsentry-hosted-e2e-'));
const host = new StaticHeadersServer(OUT, HOST_PORT, []);
const api = new FakeApi(host.origin);

test.beforeAll(async () => {
  const r = spawnSync(process.execPath, [join(WEB, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', OUT, '--emptyOutDir'], {
    cwd: WEB, encoding: 'utf8', timeout: 180_000,
    env: { PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '', VITE_LIQSENTRY_NETWORK: 'sepolia', VITE_LIQSENTRY_API_URL: API, LIQSENTRY_WEB_RPC_URL: RPC, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH },
  });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  host.rules = parseHeaders(readFileSync(join(OUT, '_headers'), 'utf8'));
  await api.start();
  await host.start();
});
test.afterAll(async () => {
  await api.stop();
  await host.stop();
  rmSync(OUT, { recursive: true, force: true });
});
test.beforeEach(() => api.reset());

/** the chain RPC answers every call with a JSON-RPC error: /activity never reads the chain, so the deployment banner just says it cannot verify */
async function mockRoutes(page: Page, o: { wrongChain?: boolean } = {}): Promise<{ requested: string[]; apiUrls: string[]; rpcCalls: number[]; wrongChain: boolean }> {
  const seen = { requested: [] as string[], apiUrls: [] as string[], rpcCalls: [] as number[], wrongChain: o.wrongChain === true };
  const cors = { 'Access-Control-Allow-Origin': host.origin, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
  page.on('request', (rq) => {
    const p = new URL(rq.url());
    if (p.origin === host.origin && p.pathname.startsWith('/deployment.')) seen.requested.push(p.pathname);
  });
  await page.route(`${RPC}/**`, async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    seen.rpcCalls.push(1);
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'not available in this test' } }) });
  });
  await page.route(`${LOGS}/**`, async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'not available in this test' } }) });
  });
  await page.route(`${API}/**`, async (route: Route) => {
    const u = new URL(route.request().url());
    seen.apiUrls.push(`${u.pathname}${u.search}`);
    // the fake API sets Access-Control-Allow-Origin for the page's origin, exactly like the real API does for the one configured origin
    try {
      const r = await route.fetch({ url: `http://127.0.0.1:${FAKE_PORT}${u.pathname}${u.search}`, headers: { ...route.request().headers(), origin: host.origin } });
      // the shared fixtures describe the local chain (31337); this site is Sepolia, so the fake API answers for chain 11155111 unless a test asks for the wrong chain
      const body = seen.wrongChain ? await r.text() : (await r.text()).replaceAll('"chainId":"31337"', '"chainId":"11155111"');
      return await route.fulfill({ status: r.status(), headers: { ...r.headers(), 'content-length': String(Buffer.byteLength(body)) }, body });
    } catch {
      return await route.abort('failed'); // the fake API dropped the connection (a server that is not answering)
    }
  });
  return seen;
}

type Violation = { directive: string; blocked: string };
async function watchCsp(page: Page): Promise<Violation[]> {
  const v: Violation[] = [];
  await page.exposeFunction('__cspReport', (directive: string, blocked: string) => v.push({ directive, blocked }));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => void (window as unknown as { __cspReport: (d: string, b: string) => void }).__cspReport(e.violatedDirective, e.blockedURI));
  });
  return v;
}

test('the build wrote a CSP with connect-src exactly \'self\' <api> <rpc> <logs rpc>, no local file, the Sepolia runtime', () => {
  const csp = parseCsp(headersFor(host.rules, '/')['Content-Security-Policy'] ?? '');
  expect(csp.get('connect-src')).toEqual(["'self'", API, RPC, LOGS]);
  expect(csp.get('script-src')).toEqual(["'self'"]);
  const rt = JSON.parse(readFileSync(join(OUT, 'deployment.sepolia.json'), 'utf8')) as { chainId: number; rpcUrl: string; logsRpcUrl: string };
  expect(rt.chainId).toBe(11155111);
  expect(rt.rpcUrl).toBe(RPC);
  expect(rt.logsRpcUrl).toBe(LOGS);
  expect(() => readFileSync(join(OUT, 'deployment.local.json'))).toThrow();
});

test('/activity on the hosted build: reads deployment.sepolia.json (never the local file), talks to the API origin, no CSP violation, says Sepolia', async ({ page }) => {
  const violations = await watchCsp(page);
  const seen = await mockRoutes(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const res = await page.goto(`${host.origin}/activity`);
  expect(res?.headers()['content-security-policy']).toBe(headersFor(host.rules, '/activity')['Content-Security-Policy']);
  await expect(page.getByTestId('sync-badge')).toHaveAttribute('data-kind', 'synced');
  await expect(page.getByTestId('disclaimer')).toContainText('Sepolia');
  await expect(page).toHaveTitle(/Sepolia/); // P7-6b: the hosted tab title is set at run time, it is not the static "local lab" one
  expect(await page.title()).not.toMatch(/local/i);
  await expect(page.getByTestId('cold-start-hint')).toHaveCount(0); // synced: nothing to explain
  await expect(page.locator('body')).not.toContainText('31337'); // no local-chain wording on the Sepolia site (wallet help, banners)
  await expect(page.locator('body')).not.toContainText('Anvil local');
  expect(seen.requested).toContain('/deployment.sepolia.json');
  expect(seen.requested).not.toContain('/deployment.local.json');
  expect(seen.apiUrls.some((u) => u.startsWith('/v1/sync'))).toBe(true);
  expect(seen.rpcCalls.length).toBeGreaterThan(0); // the RPC origin is the one in the runtime file, and the CSP lets the page reach it
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});

test('the strict CSP blocks another origin and still lets the API, the RPC and the logs RPC origin through', async ({ page }) => {
  const violations = await watchCsp(page);
  await mockRoutes(page);
  await page.route('https://evil.example/**', (r) => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'x' }));
  await page.goto(`${host.origin}/lab`);
  const outcome = await page.evaluate(async ({ api, rpc, logs }) => {
    const tryFetch = (u: string) => fetch(u, { mode: 'cors' }).then(() => 'ok', () => 'blocked');
    return { evil: await tryFetch('https://evil.example/x'), api: await tryFetch(`${api}/v1/sync`), rpc: await tryFetch(`${rpc}/`), logs: await tryFetch(`${logs}/`) };
  }, { api: API, rpc: RPC, logs: LOGS });
  expect(outcome.evil).toBe('blocked');
  expect(outcome.api).toBe('ok');
  expect(outcome.rpc).toBe('ok');
  expect(outcome.logs).toBe('ok');
  expect(violations.filter((v) => v.directive === 'connect-src').map((v) => v.blocked)).toEqual(['https://evil.example/x']);
});

for (const [name, meta] of [
  ['catching_up', { syncStatus: 'CATCHING_UP', worker: { lagBlocks: '40' } }],
  ['stale', { syncStatus: 'STALE', worker: { stale: true, ageSeconds: 500, lagBlocks: null } }],
] as const) {
  test(`cold-start hint on the hosted build while the indexer is ${name}: shown, and the state and its flag are untouched`, async ({ page }) => {
    await mockRoutes(page);
    api.meta = meta as unknown as typeof api.meta;
    await page.goto(`${host.origin}/activity`);
    await expect(page.getByTestId('sync-badge')).toHaveAttribute('data-kind', name);
    const hint = page.getByTestId('cold-start-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('15');
    if (name === 'stale') await expect(page.getByTestId('flag-outdated')).toBeVisible(); // the warning stays, the hint only adds the reason
  });
}

test('cold-start hint when the API does not answer at all (a sleeping server): shown next to the failure', async ({ page }) => {
  await mockRoutes(page);
  api.down = true;
  await page.goto(`${host.origin}/activity`);
  await expect(page.locator('[data-testid$="-cold-start"]').first()).toBeVisible({ timeout: 60_000 });
});

test('an API that answers for another chain (the local 31337 dataset behind the Sepolia site) is refused: no data is shown', async ({ page }) => {
  await mockRoutes(page, { wrongChain: true });
  await page.goto(`${host.origin}/activity`);
  await expect(page.getByTestId('chain-mismatch')).toBeVisible();
  await expect(page.getByTestId('chain-mismatch')).toContainText('11155111');
  await expect(page.getByTestId('history-card')).toHaveCount(0);
});
