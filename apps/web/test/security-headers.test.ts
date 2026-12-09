import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API_TOKEN, LOGS_RPC_TOKEN, RPC_TOKEN, buildOrigins, headersFor, originOf, parseCsp, parseHeaders, readTemplate, renderHeaders, withoutSource } from '../scripts/security-headers.ts';
import { DEFAULT_API_URL } from '../src/lib/indexer/client.ts';

/** P7-1 gate 1 (FB4-N2): the shipped public/_headers carries a strict CSP and the basic security headers. */
const template = readTemplate();
const rules = parseHeaders(template);
const all = headersFor(rules, '/');
const csp = parseCsp(all['Content-Security-Policy'] ?? '');
const src = (d: string) => csp.get(d) ?? [];

test('_headers: one rule for every path (/*), so the CSP also covers /activity, /lab and unknown paths', () => {
  assert.deepEqual(rules.map((r) => r.pattern), ['/*']);
  for (const p of ['/', '/positions', '/risk', '/activity', '/lab', '/no-such-page', '/assets/x.js']) {
    assert.equal(headersFor(rules, p)['Content-Security-Policy'], all['Content-Security-Policy'], p);
  }
});

test('CSP: the required directives with exactly the required sources', () => {
  assert.deepEqual(src('default-src'), ["'self'"]);
  assert.deepEqual(src('script-src'), ["'self'"]);
  assert.deepEqual(src('style-src'), ["'self'"]);
  assert.deepEqual(src('object-src'), ["'none'"]);
  assert.deepEqual(src('base-uri'), ["'none'"]);
  assert.deepEqual(src('form-action'), ["'none'"]);
  assert.deepEqual(src('frame-ancestors'), ["'none'"]);
  assert.deepEqual(src('img-src'), ["'self'", 'data:']);
  assert.deepEqual(src('connect-src'), ["'self'", API_TOKEN, RPC_TOKEN, LOGS_RPC_TOKEN]);
});

test('CSP: nothing that re-opens script or style injection, and no address written into the file', () => {
  const value = all['Content-Security-Policy'] ?? '';
  for (const bad of ["'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", "'wasm-unsafe-eval'", "'strict-dynamic'", 'blob:', 'filesystem:', ' * ', ' *;', 'http:', 'https:']) {
    assert.ok(!value.includes(bad), `CSP contains ${bad}`);
  }
  for (const d of ['script-src', 'style-src', 'default-src', 'object-src']) assert.ok(!src(d).includes('data:'), `${d} allows data:`);
  assert.doesNotMatch(template, /\d+\.\d+\.\d+\.\d+|localhost|\[[0-9a-f:]+\]|:\d{2,5}\b/i, 'an address or port is hardcoded in public/_headers');
  for (const d of csp.keys()) assert.match(d, /^[a-z-]+$/);
});

test('the other security headers', () => {
  assert.equal(all['X-Content-Type-Options'], 'nosniff');
  assert.equal(all['X-Frame-Options'], 'DENY');
  assert.equal(all['Referrer-Policy'], 'no-referrer');
  const pp = all['Permissions-Policy'] ?? '';
  for (const f of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) assert.match(pp, new RegExp(`(^|, )${f}=\\(\\)(,|$)`), f);
});

test('build origins: the API origin is the one the app client uses (default and VITE_LIQSENTRY_API_URL); RPC from LIQSENTRY_WEB_RPC_URL', () => {
  assert.equal(buildOrigins({}).api, new URL(DEFAULT_API_URL).origin);
  assert.equal(buildOrigins({ VITE_LIQSENTRY_API_URL: 'https://api.example.test/base/' }).api, 'https://api.example.test');
  assert.equal(buildOrigins({ LIQSENTRY_WEB_RPC_URL: 'https://rpc.example.test:8443/v1?x=1' }).rpc, 'https://rpc.example.test:8443');
  assert.equal(buildOrigins({ LIQSENTRY_WEB_RPC_URL: 'http://[::1]:8545' }).rpc, 'http://[::1]:8545');
  for (const bad of ['ftp://x.test', 'http://u:p@x.test', 'not a url', 'javascript:alert(1)', "http://x.test; script-src 'unsafe-inline'"]) {
    assert.throws(() => buildOrigins({ LIQSENTRY_WEB_RPC_URL: bad }), /LIQSENTRY_WEB_RPC_URL/, bad);
  }
  assert.throws(() => buildOrigins({ VITE_LIQSENTRY_API_URL: 'ftp://x.test' }), /VITE_LIQSENTRY_API_URL/);
  assert.throws(() => originOf('data:text/plain,x', 'X'), /http or https/);
});

test('render: fills both tokens with origins only, leaves no token, refuses a template without them', () => {
  const out = renderHeaders(template, { api: 'https://api.example.test/p', rpc: 'https://rpc.example.test' });
  assert.doesNotMatch(out, /__LIQSENTRY_/);
  const c = parseCsp(headersFor(parseHeaders(out), '/')['Content-Security-Policy'] ?? '');
  assert.deepEqual(c.get('connect-src'), ["'self'", 'https://api.example.test', 'https://rpc.example.test']);
  assert.deepEqual(c.get('script-src'), ["'self'"]);
  assert.throws(() => renderHeaders(template.replace(API_TOKEN, ''), { api: 'https://a.test', rpc: 'https://b.test' }), /API_ORIGIN__ missing/);
  assert.throws(() => renderHeaders(`${template}\n  X-Other: __LIQSENTRY_OTHER__\n`, { api: 'https://a.test', rpc: 'https://b.test' }), /unfilled token/);
});

test('parsers: comments and blank lines are skipped, a header line before any pattern is an error, a repeated directive is an error', () => {
  assert.deepEqual(parseHeaders('# c\n\n/a\n  X-A: 1\n/b*\n  X-B: 2:3\n'), [
    { pattern: '/a', headers: [['X-A', '1']] },
    { pattern: '/b*', headers: [['X-B', '2:3']] },
  ]);
  assert.throws(() => parseHeaders('  X-A: 1\n'), /bad line/);
  assert.throws(() => parseCsp("script-src 'self'; script-src *"), /duplicate/);
  assert.equal(withoutSource("a 'self' x y; b z", 'a', 'x'), "a 'self' y; b z");
});
