import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startDevStack, type DevStack } from '../scripts/devstack.ts';
import { buildOrigins, headersFor, parseHeaders, readTemplate, renderHeaders, withoutSource, type HeaderRule } from '../scripts/security-headers.ts';
import { FAKE_PORT, FakeApi } from './fake-api.ts';
import { setLang, type Lang, type Mode } from './activity-helpers.ts';
import { StaticHeadersServer } from './static-headers.ts';
import { installTestWallet } from './wallet.ts';

/**
 * P7-1 gate 1 (FB4-N2): the production build served WITH the headers of public/_headers on every page, both display modes and both
 * languages. A small loopback static host (static-headers.ts) adds the headers of each path, like Cloudflare Pages; the origins are
 * this run's build config (fake indexer API, devstack RPC). A CSP violation is caught twice: the `securitypolicyviolation` event in
 * the page and Chrome's console report. The red canaries at the end prove the detector sees a missing source or injected inline code.
 */
const DIST = join(import.meta.dirname, '..', 'dist');
const HOST_PORT = 5319;
const API_ORIGIN = `http://127.0.0.1:${FAKE_PORT}`;
const host = new StaticHeadersServer(DIST, HOST_PORT, []);
const api = new FakeApi(host.origin);
let stack: DevStack;

const renderedText = (): string => renderHeaders(readTemplate(), { api: API_ORIGIN, rpc: stack.node.rpc });
const cspOf = (rules: readonly HeaderRule[], path: string) => headersFor(rules, path)['Content-Security-Policy'];
/** the rendered rules with one source taken out of connect-src (red canaries) */
const rulesWithout = (source: string): HeaderRule[] => {
  const rules = parseHeaders(renderedText());
  const csp = cspOf(rules, '/') ?? '';
  return parseHeaders(renderedText().replace(csp, withoutSource(csp, 'connect-src', source)));
};

test.beforeAll(async () => {
  stack = await startDevStack({ fromPort: 9505, outFiles: [join(DIST, 'deployment.local.json')] });
  await api.start();
  await host.start();
});
test.afterAll(async () => {
  stack?.stop();
  await api.stop();
  await host.stop();
});
test.beforeEach(() => {
  api.reset();
  host.rules = parseHeaders(renderedText());
});

type Violation = { directive: string; blocked: string; source: 'event' | 'console' };
type Watch = { violations: Violation[]; errors: string[] };

/** records CSP violations (event + console) and uncaught page errors for the whole test */
async function watch(page: Page): Promise<Watch> {
  const w: Watch = { violations: [], errors: [] };
  await page.exposeFunction('__cspReport', (directive: string, blocked: string) => w.violations.push({ directive, blocked, source: 'event' }));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => void (window as unknown as { __cspReport: (d: string, b: string) => void }).__cspReport(e.violatedDirective, e.blockedURI));
  });
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) w.violations.push({ directive: m.text().slice(0, 300), blocked: '', source: 'console' });
  });
  page.on('pageerror', (e) => w.errors.push(e.message));
  return w;
}

/** what each page must show to count as "the app still works" under the CSP */
const PAGES: ReadonlyArray<{ path: string; ready: (p: Page) => Promise<void> }> = [
  {
    path: '/',
    ready: async (p) => {
      await expect(p.getByTestId('token-in')).toHaveText('WETH');
      await expect(p.getByTestId('balance-in')).not.toHaveText(/—/);
      await p.getByTestId('amount').fill('0.01');
      await p.getByTestId('get-quote').click();
      await expect(p.getByTestId('quoted-amount')).toBeVisible(); // V4Quoter eth_call through the RPC origin of connect-src
    },
  },
  { path: '/positions', ready: async (p) => await expect(p.getByTestId('lp-layout').first()).toBeVisible() },
  { path: '/risk', ready: async (p) => await expect(p.getByTestId('risk-layout')).toBeVisible() },
  { path: '/activity', ready: async (p) => await expect(p.getByTestId('sync-badge')).toHaveAttribute('data-kind', 'synced') }, // API origin
  { path: '/lab', ready: async (p) => await expect(p.locator('[data-testid^="scenario-L"]')).toHaveCount(11) }, // same-origin JSON
];

async function visit(page: Page, path: string, ready: (p: Page) => Promise<void>): Promise<void> {
  const res = await page.goto(`${host.origin}${path}`);
  expect(res?.headers()['content-security-policy'], `${path} served without the CSP`).toBe(cspOf(host.rules, path));
  expect(res?.headers()['x-content-type-options']).toBe('nosniff');
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'true');
  const connect = page.getByTestId('connect');
  if (await connect.isVisible()) {
    await connect.click();
    await expect(page.getByTestId('account')).toBeVisible();
  }
  await ready(page);
}

test('dist/_headers is public/_headers filled with the build origins; no token left', () => {
  const built = readFileSync(join(DIST, '_headers'), 'utf8');
  const env = { VITE_LIQSENTRY_API_URL: process.env['VITE_LIQSENTRY_API_URL'], LIQSENTRY_WEB_RPC_URL: process.env['LIQSENTRY_WEB_RPC_URL'] };
  expect(built).toBe(renderHeaders(readTemplate(), buildOrigins(env)));
  expect(built).not.toContain('__LIQSENTRY_');
});

for (const mode of ['easy', 'expert'] as const satisfies readonly Mode[]) {
  for (const lang of ['vi', 'en'] as const satisfies readonly Lang[]) {
    test(`strict CSP, ${mode} / ${lang}: every page works and no CSP violation`, async ({ page }) => {
      const w = await watch(page);
      await page.addInitScript(installTestWallet, { rpc: stack.node.rpc, account: stack.node.accounts.trader, chainId: '0x7a69' });
      await page.goto(`${host.origin}/`);
      await setLang(page, lang);
      await page.getByTestId(`display-${mode}`).click();
      for (const p of PAGES) {
        await visit(page, p.path, p.ready);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page.getByTestId('display-mode')).toHaveAttribute('data-mode', mode);
        // in-app navigation as well (History API, no reload): the next tab renders under the same document's CSP
        await page.getByTestId('nav-lab').click();
        await expect(page.getByTestId('lab-header')).toBeVisible();
        expect(w.violations, `${p.path}: ${JSON.stringify(w.violations)}`).toEqual([]);
      }
      expect(w.errors).toEqual([]);
    });
  }
}

// Red canaries: the detector above is not blind. Each removes one needed source (or injects inline code) and MUST see a violation.
test('red canary: connect-src without the API origin -> /activity is blocked and reported', async ({ page }) => {
  host.rules = rulesWithout(API_ORIGIN);
  expect(cspOf(host.rules, '/')).not.toContain(API_ORIGIN);
  const w = await watch(page);
  await page.goto(`${host.origin}/activity`);
  await expect(page.getByTestId('activity-view')).toBeVisible();
  await expect.poll(() => w.violations.filter((v) => v.source === 'event' && v.blocked.startsWith(API_ORIGIN)).length).toBeGreaterThan(0);
  expect(w.violations.some((v) => v.source === 'console')).toBe(true);
});

test('red canary: connect-src without the RPC origin -> the deployment check cannot reach the chain', async ({ page }) => {
  host.rules = rulesWithout(stack.node.rpc);
  expect(cspOf(host.rules, '/')).not.toContain(stack.node.rpc);
  const w = await watch(page);
  await page.goto(`${host.origin}/`);
  await expect(page.getByTestId('deployment-status')).toHaveAttribute('data-ok', 'false');
  await expect.poll(() => w.violations.filter((v) => v.source === 'event' && v.blocked.startsWith(stack.node.rpc)).length).toBeGreaterThan(0);
});

test('red canary: inline <script>, inline handler and <style> injected into the page do not run and are reported', async ({ page }) => {
  const w = await watch(page);
  await page.goto(`${host.origin}/lab`);
  await expect(page.getByTestId('lab-header')).toBeVisible();
  await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__inline = 1';
    document.body.append(s);
    const st = document.createElement('style');
    st.textContent = ':root { --csp-probe: injected }';
    document.head.append(st);
    const i = document.createElement('img');
    i.src = 'data:,x'; // allowed by img-src, not an image: onerror fires
    i.setAttribute('onerror', 'window.__inline = 2');
    document.body.append(i);
  });
  await expect.poll(() => w.violations.filter((v) => v.source === 'event').map((v) => v.directive).sort()).toEqual(['script-src-attr', 'script-src-elem', 'style-src-elem']);
  expect(await page.evaluate(() => (window as unknown as { __inline?: number }).__inline)).toBeUndefined();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--csp-probe'))).toBe('');
});
