import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRuntimeConfig } from '../src/config/runtime.ts';
import { assertHostedHeaders, hostedOrigins, hostedRuntime, hostedTitle, readSepoliaPublic, withHostedTitle } from '../scripts/hosted-build.ts';
import { headersFor, parseCsp, parseHeaders, readTemplate, renderHeaders } from '../scripts/security-headers.ts';

/** P7-5: the hosted (Cloudflare Pages) build. The API origin is a BUILD variable and goes into connect-src; a wrong or missing one stops the build. */
const API = 'https://liqsentry-api.onrender.example';
const RPC = 'https://rpc.sepolia.example';
const TENDERLY = 'https://sepolia.gateway.tenderly.co'; // P7-6c-1: the default LP-scan (eth_getLogs) RPC of a hosted build
const HASH = `0x${'ab'.repeat(32)}`;
const good = { VITE_LIQSENTRY_API_URL: API, LIQSENTRY_WEB_RPC_URL: RPC, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH };
const connectSrc = (headersText: string): string[] => parseCsp(headersFor(parseHeaders(headersText), '/')['Content-Security-Policy'] ?? '').get('connect-src') ?? [];

test('hostedOrigins: exactly the two https origins, from the environment; a trailing slash is dropped', () => {
  assert.deepEqual(hostedOrigins(good), { api: API, rpc: RPC, logs: TENDERLY });
  assert.deepEqual(hostedOrigins({ ...good, VITE_LIQSENTRY_API_URL: `${API}/`, LIQSENTRY_WEB_RPC_URL: `${RPC}:8443/` }), { api: API, rpc: `${RPC}:8443`, logs: TENDERLY });
});

test('hostedOrigins: a missing or empty API origin stops the build; there is no default (the local default would ship a CSP that blocks the real API)', () => {
  for (const v of [undefined, '']) assert.throws(() => hostedOrigins({ ...good, VITE_LIQSENTRY_API_URL: v }), /VITE_LIQSENTRY_API_URL is required/);
  for (const v of [undefined, '']) assert.throws(() => hostedOrigins({ ...good, LIQSENTRY_WEB_RPC_URL: v }), /LIQSENTRY_WEB_RPC_URL is required/);
});

test('hostedOrigins: a wrong API origin stops the build (not https, loopback, IP, bare host, path, query, credentials, wildcard, several origins)', () => {
  for (const bad of [
    'http://liqsentry-api.onrender.example', 'ftp://x.example', 'https://localhost', 'https://127.0.0.1:8787', 'https://[::1]', 'https://10.1.2.3',
    'https://api', 'https://liqsentry-api.onrender.example/v1', 'https://liqsentry-api.onrender.example/v1/', 'https://liqsentry-api.onrender.example?x=1',
    'https://liqsentry-api.onrender.example#x', 'https://u:p@liqsentry-api.onrender.example', 'https://*.onrender.example', '*', 'not a url',
    "https://a.example; script-src 'unsafe-inline'", `${API} https://other.example`, 'https://',
  ]) {
    assert.throws(() => hostedOrigins({ ...good, VITE_LIQSENTRY_API_URL: bad }), /VITE_LIQSENTRY_API_URL/, bad);
  }
});

test('hostedOrigins: an RPC that could carry a key, or that is local, stops the build; the RPC and the API must be different origins', () => {
  for (const bad of ['http://rpc.sepolia.example', `${RPC}/v2/0123456789abcdef`, `${RPC}/?apikey=x`, 'https://u:p@rpc.sepolia.example', 'https://localhost:8545', 'https://127.0.0.1', 'wss://rpc.sepolia.example', 'x']) {
    assert.throws(() => hostedOrigins({ ...good, LIQSENTRY_WEB_RPC_URL: bad }), /LIQSENTRY_WEB_RPC_URL/, bad);
  }
  assert.throws(() => hostedOrigins({ ...good, LIQSENTRY_WEB_RPC_URL: API }), /different/);
});

test('hostedRuntime: the public file + the RPC origin + the block hash; it parses as the Sepolia runtime config of the app', () => {
  const rt = hostedRuntime(readSepoliaPublic(), good);
  assert.equal(rt['rpcUrl'], RPC);
  assert.equal(rt['deploymentBlockHash'], HASH);
  assert.equal(parseRuntimeConfig(rt, 11155111).chainId, 11155111);
});

test('hostedRuntime: a missing or malformed block hash, or a public file that already holds an RPC / hash, is refused', () => {
  const pub = readSepoliaPublic();
  for (const bad of [undefined, '', '0x1234', `0x${'zz'.repeat(32)}`, 'ab'.repeat(32), `${HASH}00`]) {
    assert.throws(() => hostedRuntime(pub, { ...good, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: bad }), /LIQSENTRY_DEPLOYMENT_BLOCK_HASH/, String(bad));
  }
  assert.throws(() => hostedRuntime({ ...pub, rpcUrl: RPC }, good), /rpcUrl/);
  assert.throws(() => hostedRuntime({ ...pub, deploymentBlockHash: HASH }, good), /deploymentBlockHash/);
  assert.throws(() => hostedRuntime({ ...pub, chainId: 31337 }, good), /chainId/);
});

test('assertHostedHeaders: accepts exactly connect-src \'self\' <api> <rpc>; refuses a wrong, missing, extra or wildcard source', () => {
  const ok = renderHeaders(readTemplate(), { api: API, rpc: RPC });
  assert.deepEqual(connectSrc(ok), ["'self'", API, RPC]);
  assert.doesNotThrow(() => assertHostedHeaders(ok, { api: API, rpc: RPC }));
  assert.throws(() => assertHostedHeaders(ok, { api: 'https://other.example', rpc: RPC }), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace(` ${API}`, ''), { api: API, rpc: RPC }), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace(`${RPC};`, `${RPC} https://extra.example;`), { api: API, rpc: RPC }), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace(`${RPC};`, `${RPC} *;`), { api: API, rpc: RPC }), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace(`${RPC};`, `${RPC} http://127.0.0.1:8545;`), { api: API, rpc: RPC }), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"), { api: API, rpc: RPC }), /script-src/);
  assert.throws(() => assertHostedHeaders('/*\n  X-Frame-Options: DENY\n', { api: API, rpc: RPC }), /Content-Security-Policy/);
});

// ---- B5-2: the static <title> of the hosted output ------------------------------------------------------------------------------------------------
const SOURCE_HTML = '<!doctype html>\n<html>\n  <head>\n    <meta charset="UTF-8" />\n    <title>LiqSentry — local lab</title>\n  </head>\n  <body></body>\n</html>\n';

test('withHostedTitle: replaces the one plain <title> and touches nothing else', () => {
  const out = withHostedTitle(SOURCE_HTML, 'LiqSentry — Sepolia');
  assert.equal(out, SOURCE_HTML.replace('LiqSentry — local lab', 'LiqSentry — Sepolia'));
  assert.doesNotMatch(out, /local lab/);
});

test('withHostedTitle: the new title is escaped and a "$&" in it is not a replacement pattern', () => {
  assert.match(withHostedTitle(SOURCE_HTML, 'a <b> & c'), /<title>a &lt;b&gt; &amp; c<\/title>/);
  assert.match(withHostedTitle(SOURCE_HTML, "x $& $1 $' y"), /<title>x \$&amp; \$1 \$' y<\/title>/);
});

test('withHostedTitle: no <title>, two <title>, an attributed, multi-line or upper-case one: the build fails, never silently', () => {
  for (const [what, html] of [
    ['none', '<html><head></head></html>'],
    ['two', `${SOURCE_HTML}<title>other</title>`],
    ['attribute', '<head><title data-x="1">LiqSentry — local lab</title></head>'],
    ['multi-line', '<head><title>\n  LiqSentry — local lab\n</title></head>'],
    ['upper case', '<head><TITLE>LiqSentry — local lab</TITLE></head>'],
    ['empty tag name prefix', '<head><titles>x</titles></head>'],
  ] as const) assert.throws(() => withHostedTitle(html, 'T'), /exactly one plain <title>/, what);
});

test('withHostedTitle: a title that calls itself local is refused; the title of the default language is the Sepolia one', () => {
  assert.throws(() => withHostedTitle(SOURCE_HTML, 'LiqSentry — local lab'), /must not call itself local/);
  assert.equal(hostedTitle(), 'LiqSentry — bản demo Sepolia (token giả)');
});

// ---- the real build, in a temporary output directory ---------------------------------------------------------------------------------------------
const WEB = join(import.meta.dirname, '..');
function build(env: Record<string, string>): { status: number | null; out: string; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'liqsentry-web-build-'));
  const r = spawnSync(process.execPath, [join(WEB, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', dir, '--emptyOutDir'], {
    cwd: WEB, encoding: 'utf8', env: { PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '', ...env }, timeout: 120_000,
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, dir };
}

test('vite build, VITE_LIQSENTRY_NETWORK=sepolia: dist/_headers has connect-src \'self\' <api> <rpc> <logs rpc> only; dist/deployment.sepolia.json is the Sepolia runtime; no local deployment file ships', () => {
  const b = build({ VITE_LIQSENTRY_NETWORK: 'sepolia', ...good });
  try {
    assert.equal(b.status, 0, b.out);
    const headers = readFileSync(join(b.dir, '_headers'), 'utf8');
    assert.deepEqual(connectSrc(headers), ["'self'", API, RPC, TENDERLY]);
    assert.doesNotMatch(headers, /__LIQSENTRY_|127\.0\.0\.1|localhost/);
    const rt = JSON.parse(readFileSync(join(b.dir, 'deployment.sepolia.json'), 'utf8')) as Record<string, unknown>;
    assert.equal(parseRuntimeConfig(rt, 11155111).deploymentBlock, 12262775n);
    assert.equal(rt['rpcUrl'], RPC);
    assert.equal(rt['logsRpcUrl'], TENDERLY);
    assert.ok(!existsSync(join(b.dir, 'deployment.local.json')), 'the local (Anvil) runtime file must not ship in a hosted build');
    const html = readFileSync(join(b.dir, 'index.html'), 'utf8');
    assert.equal(html.match(/<title>/g)?.length, 1);
    assert.match(html, /<title>LiqSentry — bản demo Sepolia \(token giả\)<\/title>/, 'the static title of a hosted build is the Sepolia one');
    assert.doesNotMatch(html, /local lab/i, 'link previews do not run JS: the hosted index.html must not say "local lab"');
  } finally {
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('vite build, VITE_LIQSENTRY_NETWORK=sepolia: missing / empty / wrong API origin, bad RPC or bad hash STOPS the build (non-zero, names the variable, writes no _headers)', () => {
  const cases: [string, Record<string, string>, RegExp][] = [
    ['API origin missing', { LIQSENTRY_WEB_RPC_URL: RPC, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH }, /VITE_LIQSENTRY_API_URL is required/],
    ['API origin empty', { ...good, VITE_LIQSENTRY_API_URL: '' }, /VITE_LIQSENTRY_API_URL is required/],
    ['API origin http', { ...good, VITE_LIQSENTRY_API_URL: 'http://liqsentry-api.onrender.example' }, /VITE_LIQSENTRY_API_URL/],
    ['API origin loopback', { ...good, VITE_LIQSENTRY_API_URL: 'https://127.0.0.1:8787' }, /VITE_LIQSENTRY_API_URL/],
    ['API origin with a path', { ...good, VITE_LIQSENTRY_API_URL: `${API}/v1` }, /VITE_LIQSENTRY_API_URL/],
    ['RPC missing', { VITE_LIQSENTRY_API_URL: API, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH }, /LIQSENTRY_WEB_RPC_URL is required/],
    ['RPC with a key in the path', { ...good, LIQSENTRY_WEB_RPC_URL: `${RPC}/v2/abcdef` }, /LIQSENTRY_WEB_RPC_URL/],
    ['logs RPC with a key in the path', { ...good, LIQSENTRY_WEB_LOGS_RPC_URL: 'https://sepolia.gateway.tenderly.co/0123456789abcdef' }, /LIQSENTRY_WEB_LOGS_RPC_URL/],
    ['hash missing', { VITE_LIQSENTRY_API_URL: API, LIQSENTRY_WEB_RPC_URL: RPC }, /LIQSENTRY_DEPLOYMENT_BLOCK_HASH/],
    ['hash malformed', { ...good, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: '0x12' }, /LIQSENTRY_DEPLOYMENT_BLOCK_HASH/],
  ];
  for (const [what, env, msg] of cases) {
    const b = build({ VITE_LIQSENTRY_NETWORK: 'sepolia', ...env });
    try {
      assert.notEqual(b.status, 0, `${what}: the build must fail`);
      assert.match(b.out, msg, what);
      assert.ok(!existsSync(join(b.dir, '_headers')) && !existsSync(join(b.dir, 'deployment.sepolia.json')), `${what}: nothing may be written for a refused configuration`);
    } finally {
      rmSync(b.dir, { recursive: true, force: true });
    }
  }
});

test('vite build, an unknown VITE_LIQSENTRY_NETWORK stops the build; the default (no network) is still the local build with the local default origins', () => {
  const bad = build({ VITE_LIQSENTRY_NETWORK: 'mainnet', ...good });
  try {
    assert.notEqual(bad.status, 0);
    assert.match(bad.out, /VITE_LIQSENTRY_NETWORK/);
  } finally {
    rmSync(bad.dir, { recursive: true, force: true });
  }
  const local = build({});
  try {
    assert.equal(local.status, 0, local.out);
    assert.deepEqual(connectSrc(readFileSync(join(local.dir, '_headers'), 'utf8')), ["'self'", 'http://127.0.0.1:8787', 'http://127.0.0.1:8545']);
    assert.ok(!existsSync(join(local.dir, 'deployment.sepolia.json')));
    assert.match(readFileSync(join(local.dir, 'index.html'), 'utf8'), /<title>LiqSentry — local lab<\/title>/, 'the local build keeps the local title');
  } finally {
    rmSync(local.dir, { recursive: true, force: true });
  }
});
