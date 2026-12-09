import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SEPOLIA_LOGS_RPC_URL, assertHostedHeaders, hostedOrigins, hostedRuntime, readSepoliaPublic } from '../scripts/hosted-build.ts';
import { LOGS_RPC_TOKEN, headersFor, parseCsp, parseHeaders, readTemplate, renderHeaders } from '../scripts/security-headers.ts';

/** P7-6c-1 G2: the LP-scan RPC origin of the hosted build (LIQSENTRY_WEB_LOGS_RPC_URL, default the Tenderly public gateway) and its one CSP source. */
const API = 'https://liqsentry-api.onrender.example';
const RPC = 'https://rpc.sepolia.example';
const LOGS = 'https://logs.sepolia.example';
const TENDERLY = 'https://sepolia.gateway.tenderly.co';
const HASH = `0x${'ab'.repeat(32)}`;
const good = { VITE_LIQSENTRY_API_URL: API, LIQSENTRY_WEB_RPC_URL: RPC, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH };
const connectSrc = (text: string): string[] => parseCsp(headersFor(parseHeaders(text), '/')['Content-Security-Policy'] ?? '').get('connect-src') ?? [];

test('the default LP-scan RPC is exactly the Tenderly public Sepolia gateway (no key, bare origin)', () => {
  assert.equal(DEFAULT_SEPOLIA_LOGS_RPC_URL, TENDERLY);
  assert.equal(hostedOrigins(good).logs, TENDERLY);
  assert.equal(hostedOrigins({ ...good, LIQSENTRY_WEB_LOGS_RPC_URL: '' }).logs, TENDERLY);
  assert.equal(hostedOrigins({ ...good, LIQSENTRY_WEB_LOGS_RPC_URL: `${LOGS}/` }).logs, LOGS);
});

test('LIQSENTRY_WEB_LOGS_RPC_URL is checked like LIQSENTRY_WEB_RPC_URL (a key, a path, http, local: refused) and may not be the API origin', () => {
  for (const bad of ['http://logs.sepolia.example', `${LOGS}/v2/0123456789abcdef`, `${LOGS}/?apikey=x`, 'https://u:p@logs.sepolia.example', 'https://localhost:8545', 'https://127.0.0.1', 'https://*.tenderly.co', 'x']) {
    assert.throws(() => hostedOrigins({ ...good, LIQSENTRY_WEB_LOGS_RPC_URL: bad }), /LIQSENTRY_WEB_LOGS_RPC_URL/, bad);
  }
  assert.throws(() => hostedOrigins({ ...good, LIQSENTRY_WEB_LOGS_RPC_URL: API }), /different/);
  assert.equal(hostedOrigins({ ...good, LIQSENTRY_WEB_LOGS_RPC_URL: RPC }).logs, RPC, 'pointing it back at the main RPC is allowed (rollback)');
});

test('hostedRuntime writes logsRpcUrl; a public file that already holds one is refused', () => {
  assert.equal(hostedRuntime(readSepoliaPublic(), good)['logsRpcUrl'], TENDERLY);
  assert.equal(hostedRuntime(readSepoliaPublic(), { ...good, LIQSENTRY_WEB_LOGS_RPC_URL: LOGS })['logsRpcUrl'], LOGS);
  assert.throws(() => hostedRuntime({ ...readSepoliaPublic(), logsRpcUrl: LOGS }, good), /logsRpcUrl/);
});

test('CSP template: connect-src holds the logs token after the RPC one', () => {
  assert.deepEqual(parseCsp(headersFor(parseHeaders(readTemplate()), '/')['Content-Security-Policy'] ?? '').get('connect-src')?.at(-1), LOGS_RPC_TOKEN);
});

test('render: the logs origin is added once to connect-src; without one (local build) or equal to the RPC, connect-src stays \'self\' <api> <rpc>', () => {
  assert.deepEqual(connectSrc(renderHeaders(readTemplate(), { api: API, rpc: RPC, logs: TENDERLY })), ["'self'", API, RPC, TENDERLY]);
  assert.deepEqual(connectSrc(renderHeaders(readTemplate(), { api: API, rpc: RPC })), ["'self'", API, RPC]);
  assert.deepEqual(connectSrc(renderHeaders(readTemplate(), { api: API, rpc: RPC, logs: RPC })), ["'self'", API, RPC]);
  assert.throws(() => renderHeaders(readTemplate().replace(LOGS_RPC_TOKEN, ''), { api: API, rpc: RPC }), /LOGS_RPC_ORIGIN__ missing/);
});

test('assertHostedHeaders: connect-src must be exactly \'self\' <api> <rpc> <logs>; nothing else, nothing missing', () => {
  const o = hostedOrigins(good);
  const ok = renderHeaders(readTemplate(), o);
  assert.deepEqual(connectSrc(ok), ["'self'", API, RPC, TENDERLY]);
  assert.doesNotThrow(() => assertHostedHeaders(ok, o));
  assert.throws(() => assertHostedHeaders(ok.replace(` ${TENDERLY}`, ''), o), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace(`${TENDERLY};`, `${TENDERLY} https://extra.example;`), o), /connect-src/);
  assert.throws(() => assertHostedHeaders(ok.replace(TENDERLY, 'https://*.tenderly.co'), o), /connect-src/);
  const rollback = hostedOrigins({ ...good, LIQSENTRY_WEB_LOGS_RPC_URL: RPC });
  assert.doesNotThrow(() => assertHostedHeaders(renderHeaders(readTemplate(), rollback), rollback));
});
