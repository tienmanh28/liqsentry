/** P7-5 G1: the read-only hosted smoke script against two local fake servers (a fake API and a fake web host on loopback). */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { exitCode, OG_IMAGE_MAX_BYTES, parseArgs, parseOrigin, previewImageUrl, runSmoke, SEPOLIA_LOGS_RPC_ORIGIN, SmokeUsageError, type Check, type SmokeOptions } from '../../scripts/smoke-hosted.ts';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVICE_ROOT } from '../helpers/db-fixture.ts';

const CHAIN = '11155111';
const DEP = 'd-0a1b2c3d';
const RPC = 'https://rpc.sepolia.example';
/** the logs RPC origin a hosted build puts in connect-src by default (P7-6c-1): written out here, not taken from the script under test */
const LOGS = 'https://sepolia.gateway.tenderly.co';
const POOL = `0x${'ab'.repeat(32)}`;

type ApiMode = {
  /** the Origin the fake API allows (the real one allows exactly one) */
  allow: string | undefined;
  wildcard: boolean;
  chain: string;
  syncStatus: string;
  weakHeaders: boolean;
  noPools: boolean;
};
type WebMode = { api: string; connect: string | undefined; bundleApi: string | undefined; localLeak: boolean; noNosniff: boolean; preview: string | undefined; image: OgImage };
/** P7-6c-2b: what the fake host answers at /og.png */
type OgImage = { status: number; type: string; size: number };
const GOOD_IMAGE: OgImage = { status: 200, type: 'image/png', size: 48_000 };
/** P7-6c-2: the link-preview tags of the hosted index.html, written as the web build writes them; og:image is on the fake web host (loopback) */
const OG_URL = 'https://liqsentry.pages.dev/og.png';
const preview = (): string => PREVIEW.replace(OG_URL, `${webOrigin}/og.png`);
const PREVIEW = [
  '<meta name="description" content="DEX Uniswap v4 … Demo trên Sepolia testnet, token giả." />',
  '<meta property="og:title" content="LiqSentry — bản demo Sepolia (token giả)" />',
  '<meta property="og:description" content="DEX Uniswap v4 … Demo trên Sepolia testnet, token giả." />',
  '<meta property="og:image" content="https://liqsentry.pages.dev/og.png" />',
  '<meta name="twitter:card" content="summary_large_image" />',
].join('');

const apiMode: ApiMode = { allow: undefined, wildcard: false, chain: CHAIN, syncStatus: 'READY', weakHeaders: false, noPools: false };
const webMode: WebMode = { api: '', connect: undefined, bundleApi: undefined, localLeak: false, noNosniff: false, preview: undefined, image: GOOD_IMAGE };
let apiServer: Server;
let webServer: Server;
let apiOrigin = '';
let webOrigin = '';
const hits: string[] = [];

const meta = () => ({ apiVersion: '1', chainId: apiMode.chain, deploymentId: DEP, datasetRevision: '7', syncStatus: apiMode.syncStatus, worker: { status: 'LIVE', ageSeconds: 3, stale: false, lagBlocks: '0' } });
const secure = (res: ServerResponse): void => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', apiMode.weakHeaders ? 'SAMEORIGIN' : 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
};
function reply(res: ServerResponse, status: number, body: unknown): void {
  secure(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}
const err = (res: ServerResponse, status: number, code: string): void => reply(res, status, { error: { code, message: 'x', requestId: 'r-1', retryable: false }, meta: meta() });

function apiHandler(req: IncomingMessage, res: ServerResponse): void {
  const u = new URL(req.url ?? '/', 'http://x');
  hits.push(`${req.method} ${u.pathname}`);
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (apiMode.wildcard) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (origin !== undefined && origin === apiMode.allow) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET');
  }
  const p = u.pathname;
  if (p === '/v1/health') return reply(res, 200, { data: { status: 'ok', database: 'up', worker: apiMode.syncStatus }, meta: { apiVersion: '1', syncStatus: apiMode.syncStatus } });
  if (p === '/v1/sync') {
    return reply(res, 200, { data: { status: apiMode.syncStatus, workerStatus: 'LIVE', observedHead: { number: '100', hash: '0x1' }, target: '99', indexedThrough: { number: '99', hash: '0x2' }, ...(apiMode.syncStatus === 'DEGRADED' ? { lagBlocks: null, lagUnknownReason: 'worker_degraded' } : { lagBlocks: '1', lagUnknownReason: null }), confirmations: '2', window: 64, datasetRevision: '7', lastErrorClass: null }, meta: meta() });
  }
  if (p === '/v1/no-such-route') return err(res, 404, 'NOT_FOUND');
  if (u.searchParams.get('chainId') !== apiMode.chain) return err(res, 400, 'SCOPE_MISMATCH');
  if (p === '/v1/pools') return reply(res, 200, { data: apiMode.noPools ? [] : [{ poolId: POOL }], meta: meta() });
  if (p.startsWith('/v1/pools/') && p.endsWith('/guard')) return reply(res, 200, { data: { mode: 'x' }, meta: meta() });
  if (p.startsWith('/v1/pools/') || p === '/v1/positions' || p === '/v1/activity') return reply(res, 200, { data: [], meta: meta() });
  if (p.startsWith('/v1/tx/')) return err(res, 404, 'NOT_FOUND');
  return err(res, 404, 'NOT_FOUND');
}

function webHandler(req: IncomingMessage, res: ServerResponse): void {
  const p = new URL(req.url ?? '/', 'http://x').pathname;
  const csp = `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src ${webMode.connect ?? `'self' ${webMode.api} ${RPC} ${LOGS}`}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  res.setHeader('Content-Security-Policy', csp);
  if (!webMode.noNosniff) res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  const send = (type: string, body: string, status = 200): void => {
    res.statusCode = status;
    res.setHeader('Content-Type', type);
    res.end(body);
  };
  if (p === '/deployment.sepolia.json') return send('application/json', JSON.stringify({ chainId: 11155111, rpcUrl: RPC }));
  if (p === '/deployment.local.json') return webMode.localLeak ? send('application/json', JSON.stringify({ chainId: 31337, rpcUrl: 'http://127.0.0.1:8545' })) : send('text/html', '<html></html>'); // Pages-style SPA fallback
  if (p === '/og.png') {
    res.statusCode = webMode.image.status;
    res.setHeader('Content-Type', webMode.image.type);
    return void res.end(Buffer.alloc(webMode.image.size, 7));
  }
  if (p === '/assets/index-abc.js') return send('text/javascript', `fetch("${webMode.bundleApi ?? webMode.api}/v1/sync")`);
  return send('text/html; charset=utf-8', `<!doctype html><html lang="vi"><head><script type="module" src="/assets/index-abc.js"></script>${webMode.preview ?? preview()}</head><body></body></html>`);
}

const listen = async (s: Server): Promise<string> => {
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

before(async () => {
  apiServer = createServer(apiHandler);
  webServer = createServer(webHandler);
  apiOrigin = await listen(apiServer);
  webOrigin = await listen(webServer);
  apiMode.allow = webOrigin;
  webMode.api = apiOrigin;
});
after(async () => {
  apiServer.close();
  webServer.close();
});

const opts = (o: Partial<SmokeOptions> = {}): SmokeOptions => ({ apiUrl: apiOrigin, webUrl: webOrigin, chainId: CHAIN, wakeTimeoutMs: 5_000, timeoutMs: 5_000, paceMs: 0, requireSynced: false, skipWeb: false, ...o });
const reset = (): void => {
  Object.assign(apiMode, { allow: webOrigin, wildcard: false, chain: CHAIN, syncStatus: 'READY', weakHeaders: false, noPools: false });
  Object.assign(webMode, { api: apiOrigin, connect: undefined, bundleApi: undefined, localLeak: false, noNosniff: false, preview: undefined, image: GOOD_IMAGE });
  hits.length = 0;
};
const failed = (cs: Check[]): string[] => cs.filter((c) => c.status === 'FAIL').map((c) => c.name);
const named = (cs: Check[], name: string): Check | undefined => cs.find((c) => c.name === name);

test('a correct deployment: no FAIL, exit 0, every check family ran, and only GET requests were sent', async () => {
  reset();
  const cs = await runSmoke(opts());
  assert.deepEqual(failed(cs), [], JSON.stringify(cs.filter((c) => c.status !== 'PASS' && c.status !== 'INFO')));
  assert.equal(exitCode(cs), 0);
  for (const n of ['/v1/health', '/v1/sync schema', '/v1/pools', '/v1/pools/<poolId>/guard', '/v1/activity', 'CORS: the web origin is allowed', 'CORS: a foreign origin is NOT allowed', 'WEB CSP connect-src', 'WEB the built script holds this API origin', 'WEB the local deployment file is not served', 'WEB link preview', 'WEB og:image served']) {
    assert.equal(named(cs, n)?.status, 'PASS', n);
  }
  assert.ok(cs.some((c) => c.name === 'sync latency' && c.detail.includes('lag 1 blocks')), 'the latency line is printed');
  assert.ok(cs.some((c) => c.name === 'wake-up'));
  assert.ok(hits.every((h) => h.startsWith('GET ')), `GET only: ${hits.join(', ')}`);
});

test('LIM-16: a DEGRADED API reports lag null + lagUnknownReason; the smoke prints "unknown" and the reason, never "lag 0"', async () => {
  reset();
  apiMode.syncStatus = 'DEGRADED';
  const cs = await runSmoke(opts());
  const line = named(cs, 'sync latency')?.detail ?? '';
  assert.match(line, /lag unknown \(worker_degraded\)/);
  assert.doesNotMatch(line, /lag 0/);
});

test('CORS: an API that allows every origin ("*") or a second origin fails', async () => {
  reset();
  apiMode.wildcard = true;
  const a = await runSmoke(opts());
  assert.ok(failed(a).includes('CORS: the web origin is allowed'), 'a wildcard is not the exact origin');
  assert.ok(failed(a).includes('CORS: a foreign origin is NOT allowed'));
  assert.equal(exitCode(a), 1);
  reset();
  apiMode.allow = 'https://evil.example'; // allows the wrong origin: the web origin is refused and the foreign one is allowed
  const b = await runSmoke(opts());
  assert.ok(failed(b).includes('CORS: the web origin is allowed'));
  assert.ok(failed(b).includes('CORS: a foreign origin is NOT allowed'));
});

test('API security headers: a weak X-Frame-Options fails and names the header', async () => {
  reset();
  apiMode.weakHeaders = true;
  const cs = await runSmoke(opts());
  const c = named(cs, 'API security headers');
  assert.equal(c?.status, 'FAIL');
  assert.ok(c?.detail.includes('x-frame-options'));
});

test('the API serves another chain: the chain check and the scope refusal both show it', async () => {
  reset();
  apiMode.chain = '31337';
  const cs = await runSmoke(opts());
  assert.equal(named(cs, 'chain')?.status, 'FAIL');
  assert.equal(exitCode(cs), 1);
});

test('indexer not READY: WARN with the wake-up explanation; FAIL under --require-synced; a refusing state always fails', async () => {
  reset();
  apiMode.syncStatus = 'CATCHING_UP';
  const warn = await runSmoke(opts());
  assert.equal(named(warn, 'indexer sync')?.status, 'WARN');
  assert.equal(exitCode(warn), 0);
  const strict = await runSmoke(opts({ requireSynced: true }));
  assert.equal(named(strict, 'indexer sync')?.status, 'FAIL');
  assert.equal(exitCode(strict), 1);
  apiMode.syncStatus = 'RESYNC_REQUIRED';
  assert.equal(named(await runSmoke(opts()), 'indexer sync')?.status, 'FAIL');
});

test('no pool listed yet: a WARN, not a failure, and the pool routes are skipped', async () => {
  reset();
  apiMode.noPools = true;
  const cs = await runSmoke(opts());
  assert.equal(named(cs, '/v1/pools/<poolId>/*')?.status, 'WARN');
  assert.deepEqual(failed(cs), []);
});

test('web: a CSP whose connect-src names another API, adds a fifth origin, or a page built for another API fails', async () => {
  reset();
  webMode.connect = `'self' https://other-api.example ${RPC} ${LOGS}`;
  assert.equal(named(await runSmoke(opts()), 'WEB CSP connect-src')?.status, 'FAIL');
  reset();
  webMode.connect = `'self' ${apiOrigin} ${RPC} ${LOGS} https://extra.example`;
  assert.equal(named(await runSmoke(opts()), 'WEB CSP connect-src')?.status, 'FAIL');
  reset();
  webMode.connect = `'self' ${apiOrigin} ${RPC} ${LOGS} *`;
  const star = await runSmoke(opts());
  assert.equal(named(star, 'WEB CSP connect-src')?.status, 'FAIL');
  assert.equal(named(star, 'WEB CSP has no wildcard or unsafe source')?.status, 'FAIL');
  reset();
  webMode.bundleApi = 'https://other-api.example';
  assert.equal(named(await runSmoke(opts()), 'WEB the built script holds this API origin')?.status, 'FAIL');
});

test('web: connect-src must be exactly the four origins (P7-6c-1b): without the logs RPC, with another one instead, or reordered, it fails', async () => {
  reset();
  assert.equal(named(await runSmoke(opts()), 'WEB CSP connect-src')?.status, 'PASS');
  for (const connect of [
    `'self' ${apiOrigin} ${RPC}`, // the old three: a build without the logs origin
    `'self' ${apiOrigin} ${RPC} https://other-logs.example`, // another logs origin
    `'self' ${apiOrigin} ${LOGS}`, // the logs origin instead of the main RPC
    `'self' ${apiOrigin} ${LOGS} ${RPC}`, // the same four in another order
    `'self' ${apiOrigin} ${RPC} ${LOGS} ${LOGS}`, // a duplicate
  ]) {
    reset();
    webMode.connect = connect;
    const c = named(await runSmoke(opts()), 'WEB CSP connect-src');
    assert.equal(c?.status, 'FAIL', connect);
    assert.match(c?.detail ?? '', /got /, connect);
  }
});

test('the logs RPC origin the smoke expects is the web build default (apps/web/scripts/hosted-build.ts), read as text', () => {
  assert.equal(SEPOLIA_LOGS_RPC_ORIGIN, LOGS);
  const src = readFileSync(join(SERVICE_ROOT, '..', '..', 'apps/web/scripts/hosted-build.ts'), 'utf8');
  const m = /export const DEFAULT_SEPOLIA_LOGS_RPC_URL = '([^']+)';/.exec(src);
  assert.ok(m !== null, 'the web build no longer declares DEFAULT_SEPOLIA_LOGS_RPC_URL as one string literal');
  assert.equal(new URL(m[1] ?? '').origin, SEPOLIA_LOGS_RPC_ORIGIN);
});

test('web: the local deployment file served from the hosted site, or a missing nosniff, fails', async () => {
  reset();
  webMode.localLeak = true;
  assert.equal(named(await runSmoke(opts()), 'WEB the local deployment file is not served')?.status, 'FAIL');
  reset();
  webMode.noNosniff = true;
  const c = named(await runSmoke(opts()), 'WEB security headers');
  assert.equal(c?.status, 'FAIL');
  assert.ok(c?.detail.includes('x-content-type-options'));
});

test('web: link preview (P7-6c-2): og:title, og:description, an absolute https og:image and twitter:card summary_large_image, in any attribute order', async () => {
  reset();
  webMode.preview = preview().replace(/<meta (name|property)="([^"]+)" content="([^"]*)" \/>/g, "<meta content='$3' $1='$2'>");
  assert.equal(named(await runSmoke(opts()), 'WEB link preview')?.status, 'PASS', 'single quotes, content first, no self-closing slash');
  const cases: [string, string, RegExp][] = [
    ['no tag at all', '', /og:title.*og:description.*og:image.*twitter:card/],
    ['no og:title', preview().replace(/<meta property="og:title"[^>]*>/, ''), /og:title/],
    ['empty og:description', preview().replace(/(property="og:description" content=")[^"]*/, '$1'), /og:description/],
    ['relative og:image', preview().replace(`${webOrigin}/og.png`, '/og.png'), /og:image/],
    ['http og:image', preview().replace(`${webOrigin}/og.png`, 'http://liqsentry.pages.dev/og.png'), /og:image/],
    ['no twitter:card', preview().replace(/<meta name="twitter:card"[^>]*>/, ''), /twitter:card/],
    ['small twitter card', preview().replace('summary_large_image', 'summary'), /twitter:card/],
    ['tags in the body only', '</head><body>' + preview(), /og:title/],
  ];
  for (const [what, preview, detail] of cases) {
    reset();
    webMode.preview = preview;
    const c = named(await runSmoke(opts()), 'WEB link preview');
    assert.equal(c?.status, 'FAIL', what);
    assert.match(c?.detail ?? '', detail, what);
  }
});

test('web: og:image served (P7-6c-2b): the URL of og:image answers 200 image/png, 0 < size < 300 kB', async () => {
  reset();
  webServer.on('request', function seen(r: IncomingMessage) { if (r.url === '/og.png') { hits.push(`${r.method} /og.png (web)`); webServer.off('request', seen); } });
  const good = named(await runSmoke(opts()), 'WEB og:image served');
  assert.equal(good?.status, 'PASS', good?.detail);
  assert.match(good?.detail ?? '', /200.*image\/png.*48000 bytes/);
  assert.ok(hits.includes('GET /og.png (web)'), 'the image is fetched with GET, at the og:image URL');
  reset();
  webMode.preview = preview().replace(`${webOrigin}/og.png`, `${webOrigin}/img/card.png?v=2`);
  webServer.on('request', function moved(r: IncomingMessage) { if (r.url === '/img/card.png?v=2') { hits.push('moved'); webServer.off('request', moved); } });
  assert.equal(named(await runSmoke(opts()), 'WEB og:image served')?.status, 'FAIL', 'the URL is read from og:image: the fake host has nothing at the new path');
  assert.ok(hits.includes('moved'), 'the moved og:image URL was the one fetched');
  reset();
  webMode.image = { ...GOOD_IMAGE, size: OG_IMAGE_MAX_BYTES - 1 };
  assert.equal(named(await runSmoke(opts()), 'WEB og:image served')?.status, 'PASS', 'just under 300 kB');
  const cases: [string, Partial<OgImage> | string, RegExp][] = [
    ['404', { status: 404 }, /status 404/],
    ['SPA fallback: 200 text/html', { type: 'text/html; charset=utf-8' }, /text\/html/],
    ['a jpeg', { type: 'image/jpeg' }, /image\/jpeg/],
    ['empty', { size: 0 }, /0 bytes/],
    ['exactly 300 kB', { size: OG_IMAGE_MAX_BYTES }, /307200 bytes/],
    ['over 300 kB', { size: 400_000 }, /400000 bytes/],
    ['no og:image', preview().replace(/<meta property="og:image"[^>]*>/, ''), /og:image.*not fetched/],
    ['relative og:image', preview().replace(`${webOrigin}/og.png`, '/og.png'), /og:image.*not fetched/],
    ['http og:image off loopback', preview().replace(`${webOrigin}/og.png`, 'http://liqsentry.pages.dev/og.png'), /og:image.*not fetched/],
  ];
  for (const [what, change, detail] of cases) {
    reset();
    if (typeof change === 'string') webMode.preview = change;
    else webMode.image = { ...GOOD_IMAGE, ...change };
    const c = named(await runSmoke(opts()), 'WEB og:image served');
    assert.equal(c?.status, 'FAIL', what);
    assert.match(c?.detail ?? '', detail, what);
  }
  assert.equal(OG_IMAGE_MAX_BYTES, 300 * 1024, 'the same limit as apps/web/test/og-image.test.ts');
});

test('previewImageUrl: https anywhere; plain http only on loopback and only when the web origin itself is a loopback http one', () => {
  assert.equal(previewImageUrl('https://liqsentry.pages.dev/og.png', 'https://liqsentry.pages.dev')?.href, 'https://liqsentry.pages.dev/og.png');
  assert.equal(previewImageUrl('https://cdn.example/og.png', 'https://liqsentry.pages.dev')?.href, 'https://cdn.example/og.png');
  assert.equal(previewImageUrl('http://127.0.0.1:5/og.png', 'http://127.0.0.1:4')?.href, 'http://127.0.0.1:5/og.png');
  for (const [img, web] of [
    ['http://127.0.0.1:5/og.png', 'https://liqsentry.pages.dev'], // a hosted page must not point crawlers at loopback
    ['http://localhost/og.png', 'https://liqsentry.pages.dev'],
    ['http://liqsentry.pages.dev/og.png', 'http://127.0.0.1:4'],
    ['/og.png', 'https://liqsentry.pages.dev'],
    ['og.png', 'https://liqsentry.pages.dev'],
    ['ftp://liqsentry.pages.dev/og.png', 'https://liqsentry.pages.dev'],
    ['https://user:pw@liqsentry.pages.dev/og.png', 'https://liqsentry.pages.dev'],
    [undefined, 'https://liqsentry.pages.dev'],
  ] as const) assert.equal(previewImageUrl(img, web), undefined, `${String(img)} on ${web}`);
});

test('--skip-web: the API and CORS checks run, the web site is not touched at all', async () => {
  reset();
  const webHits: string[] = [];
  webServer.on('request', (r: IncomingMessage) => webHits.push(r.url ?? ''));
  const cs = await runSmoke(opts({ skipWeb: true }));
  assert.deepEqual(failed(cs), []);
  assert.ok(cs.some((c) => c.name === 'CORS: the web origin is allowed' && c.status === 'PASS'));
  assert.ok(!cs.some((c) => c.name.startsWith('WEB ') && c.status !== 'INFO'));
  assert.deepEqual(webHits, []);
  assert.deepEqual(parseArgs(['--api', 'https://a.example', '--web', 'https://b.example', '--skip-web']).skipWeb, true);
});

test('an API that does not answer: FAIL, the API checks are skipped, the web checks still run, exit 1', async () => {
  reset();
  const cs = await runSmoke(opts({ apiUrl: 'http://127.0.0.1:9', wakeTimeoutMs: 3_000, timeoutMs: 3_000 }));
  assert.equal(exitCode(cs), 1);
  assert.ok(cs.some((c) => c.name === 'API' && c.status === 'FAIL'));
  assert.ok(cs.some((c) => c.name.startsWith('WEB')));
});

test('arguments: origins only (no path, query, credentials, plain http outside loopback); values are never echoed', () => {
  assert.equal(parseOrigin('https://liqsentry.pages.dev', '--web'), 'https://liqsentry.pages.dev');
  assert.equal(parseOrigin('http://127.0.0.1:8787', '--api'), 'http://127.0.0.1:8787');
  const secret = 'sentinel-secret-xyz';
  for (const bad of [`https://user:${secret}@x.example`, `https://x.example/path?k=${secret}`, `https://x.example/?k=${secret}`, `http://x.example`, `https://x.example/#${secret}`, `${secret}`, '']) {
    assert.throws(() => parseOrigin(bad, '--api'), (e: Error) => e instanceof SmokeUsageError && !e.message.includes(secret), bad);
  }
  assert.throws(() => parseArgs(['--api', 'https://a.example']), SmokeUsageError); // --web missing
  assert.throws(() => parseArgs(['--api', 'https://a.example', '--web', 'https://b.example', '--bogus']), SmokeUsageError);
  assert.throws(() => parseArgs(['--api', 'https://a.example', '--web', 'https://b.example', '--chain-id', 'x']), SmokeUsageError);
  const o = parseArgs(['--api', 'https://a.example', '--web', 'https://b.example', '--require-synced', '--wake-timeout-s', '30']);
  assert.deepEqual([o.chainId, o.requireSynced, o.wakeTimeoutMs], [CHAIN, true, 30_000]);
});

/** the script as a real process with only PATH in its environment */
async function runScript(args: string[]): Promise<{ code: number | null; out: string }> {
  const p = spawn(process.execPath, [join(SERVICE_ROOT, 'scripts/smoke-hosted.ts'), ...args], { env: { PATH: process.env['PATH'] ?? '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (c: Buffer) => { out += c.toString(); });
  p.stderr.on('data', (c: Buffer) => { out += c.toString(); });
  const [code] = (await once(p, 'close')) as [number | null];
  return { code, out };
}

test('the script as a process: usage error -> exit 2 with a JSON line, no value echoed; a run against the fakes -> exit 0, no response body printed', async () => {
  const bad = await runScript(['--api', 'https://user:pw-sentinel@x.example', '--web', 'https://y.example']);
  assert.equal(bad.code, 2, bad.out);
  assert.ok(!bad.out.includes('pw-sentinel'));
  assert.equal((JSON.parse(bad.out.trim().split('\n').at(-1) as string) as { done: boolean }).done, false);
  reset();
  const ok = await runScript(['--api', apiOrigin, '--web', webOrigin, '--pace-ms', '0']);
  assert.equal(ok.code, 0, ok.out);
  assert.ok(ok.out.includes('summary:'));
  assert.ok(!ok.out.includes(POOL), 'no response body is printed');
});
