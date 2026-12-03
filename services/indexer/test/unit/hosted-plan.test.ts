/** P7-5 G1: what a hosted start is made of. No network, no database: the plan is decided from the environment and the public deployment file. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { UsageError } from '../../src/bin/usage-error.ts';
import { parseManifest } from '../../src/ingest/config.ts';
import { buildHostedManifest, DEFAULT_DEPLOYMENT_FILE, HOSTED_INTERVAL_MS, hostedApiOrigin, planHosted, planStore, PLACEHOLDER_RPC_URL, readPublicDeployment, SEPOLIA_CHAIN_ID } from '../../src/hosted/plan.ts';
import { REPO_ROOT } from '../../src/chain/event-sources.ts';

const HASH = `0x${'ab'.repeat(32)}`;
const PW = 'pa55w0rd-not-a-real-one';
const KEY = 'keyed-rpc-token-9f3';
const WRITER = `postgres://indexer_writer:${PW}@ep-writer.neon.example/liqsentry`;
const RPW = 'r3ader-other-secret';
const READER = `postgres://api_reader:${RPW}@ep-reader.neon.example/liqsentry`;
const base = (over: Record<string, string | undefined> = {}): Record<string, string | undefined> => ({
  LIQSENTRY_DATABASE_URL: WRITER, LIQSENTRY_API_DATABASE_URL: READER, LIQSENTRY_RPC_URL: `https://rpc.example/v2/${KEY}`,
  LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev', LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH, ...over,
});
const refuses = (f: () => unknown, name: string, ...secrets: string[]): void => {
  assert.throws(f, (e: Error) => {
    assert.ok(e instanceof UsageError, `UsageError expected, got ${e.name}: ${e.message}`);
    assert.ok(e.message.includes(name), `message names ${name}: ${e.message}`);
    for (const s of secrets) assert.ok(!e.message.includes(s), `the message must not echo a secret: ${e.message}`);
    return true;
  });
};

test('the public Sepolia file: chain 11155111, start block 12262775, one TradeGuard pool, and nothing the environment must supply', () => {
  const pub = readPublicDeployment();
  assert.equal(pub.chainId, SEPOLIA_CHAIN_ID);
  assert.equal(pub.deploymentBlock, '12262775');
  const text = readFileSync(DEFAULT_DEPLOYMENT_FILE, 'utf8');
  assert.ok(!/0x[0-9a-fA-F]{64}/.test(text), 'no 64-hex string (block hash, tx hash, pool id, salt, key)');
  assert.ok(!/rpcUrl|deploymentBlockHash|https?:/.test(text), 'no RPC url, no block hash field, no url at all');
  const cfg = parseManifest(buildHostedManifest(pub, { LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH }), { expectedChainId: SEPOLIA_CHAIN_ID });
  assert.equal(cfg.pools.length, 1);
  const p = cfg.pools[0]!;
  assert.equal(p.hooked, true);
  assert.equal(p.fee, 0x800000, 'dynamic-fee flag');
  assert.equal(p.maxDeviationBps, 200);
  assert.equal(p.maxAgeSeconds, 7200);
  assert.equal(p.hooks, '0x6ac6cf7faaa32fedab2786f6ea9cbd8bc7cd4080');
  assert.equal(BigInt(p.hooks) & 0x3fffn, 0x80n, 'the hook address bits are beforeSwap only');
  assert.equal(cfg.deploymentBlock, 12262775n);
  assert.deepEqual(cfg.oracles, ['0x59c92f283546ebf7f43465d7aa27686e4f4fb658']);
});

test('the web copy of the deployment file is byte-for-byte the indexer copy (no drift)', () => {
  assert.equal(readFileSync(join(REPO_ROOT, 'apps/web/deployments/sepolia.json'), 'utf8'), readFileSync(DEFAULT_DEPLOYMENT_FILE, 'utf8'));
});

test('buildHostedManifest: the block hash is required and must be 0x + 64 hex; the file may not carry rpcUrl / deploymentBlockHash', () => {
  const pub = readPublicDeployment();
  for (const bad of [undefined, '', '0x1234', HASH.slice(2), `0x${'zz'.repeat(32)}`, `${HASH}00`]) refuses(() => buildHostedManifest(pub, { LIQSENTRY_DEPLOYMENT_BLOCK_HASH: bad }), 'LIQSENTRY_DEPLOYMENT_BLOCK_HASH');
  const m = buildHostedManifest(pub, { LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH });
  assert.equal(m['deploymentBlockHash'], HASH);
  assert.equal(m['rpcUrl'], PLACEHOLDER_RPC_URL);
  for (const forbidden of ['rpcUrl', 'deploymentBlockHash']) {
    refuses(() => buildHostedManifest({ ...pub, [forbidden]: 'x' } as never, { LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH }), forbidden);
  }
});

test('readPublicDeployment refuses mainnet, a bad start block, a stray rpcUrl / hash and a file it cannot read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p75-dep-'));
  try {
    const pub = JSON.parse(readFileSync(DEFAULT_DEPLOYMENT_FILE, 'utf8')) as Record<string, unknown>;
    const file = (name: string, over: Record<string, unknown>): string => {
      const p = join(dir, name);
      writeFileSync(p, JSON.stringify({ ...pub, ...over }));
      return p;
    };
    assert.equal(readPublicDeployment(file('ok.json', {})).chainId, SEPOLIA_CHAIN_ID);
    refuses(() => readPublicDeployment(file('main.json', { chainId: 1 })), 'deployment file');
    refuses(() => readPublicDeployment(file('zero.json', { chainId: 0 })), 'deployment file');
    refuses(() => readPublicDeployment(file('block.json', { deploymentBlock: 12262775 })), 'deployment file');
    refuses(() => readPublicDeployment(file('rpc.json', { rpcUrl: 'https://x.example' })), 'rpcUrl');
    refuses(() => readPublicDeployment(file('hash.json', { deploymentBlockHash: HASH })), 'deploymentBlockHash');
    writeFileSync(join(dir, 'junk.json'), '{ not json');
    refuses(() => readPublicDeployment(join(dir, 'junk.json')), 'deployment file');
    writeFileSync(join(dir, 'arr.json'), '[]');
    refuses(() => readPublicDeployment(join(dir, 'arr.json')), 'deployment file');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  refuses(() => readPublicDeployment('/nonexistent/none.json'), 'deployment file');
});

test('hostedApiOrigin: exactly one https origin with a real host name; no default, no path, no localhost, no IP, no userinfo', () => {
  assert.equal(hostedApiOrigin({ LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev' }), 'https://liqsentry.pages.dev');
  for (const bad of [undefined, '', 'http://liqsentry.pages.dev', 'https://liqsentry.pages.dev/', 'https://liqsentry.pages.dev/app', 'https://liqsentry.pages.dev?x=1', 'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://10.0.0.5', 'https://liqsentry', 'https://u:p@liqsentry.pages.dev', '*', 'https://a.pages.dev https://b.pages.dev', 'liqsentry.pages.dev', 'http://127.0.0.1:5317']) {
    refuses(() => hostedApiOrigin({ LIQSENTRY_API_ORIGIN: bad }), 'LIQSENTRY_API_ORIGIN');
  }
});

test('planHosted: the worker and the API each get only their own secrets; the API listens on 0.0.0.0:$PORT; defaults are the hosted ones', () => {
  const plan = planHosted(base({ PORT: '10001' }));
  assert.equal(plan.chainId, SEPOLIA_CHAIN_ID);
  assert.equal(plan.port, 10001);
  assert.equal(plan.tls, 'verify', 'TLS is on unless it is explicitly off for loopback');
  assert.deepEqual(Object.keys(plan.workerEnv).sort(), ['LIQSENTRY_CHAIN_ID', 'LIQSENTRY_DATABASE_URL', 'LIQSENTRY_DB_TLS', 'LIQSENTRY_INTERVAL_MS', 'LIQSENTRY_RPC_URL']);
  assert.equal(plan.workerEnv['LIQSENTRY_INTERVAL_MS'], HOSTED_INTERVAL_MS);
  assert.deepEqual(Object.keys(plan.apiEnv).sort(), ['LIQSENTRY_API_DATABASE_URL', 'LIQSENTRY_API_HOST', 'LIQSENTRY_API_ORIGIN', 'LIQSENTRY_API_PORT', 'LIQSENTRY_CHAIN_ID', 'LIQSENTRY_DB_TLS', 'LIQSENTRY_TRUSTED_PROXY_HOPS']);
  assert.equal(plan.apiEnv['LIQSENTRY_API_HOST'], '0.0.0.0');
  assert.equal(plan.apiEnv['LIQSENTRY_API_PORT'], '10001');
  assert.equal(plan.apiEnv['LIQSENTRY_TRUSTED_PROXY_HOPS'], '0');
  const api = JSON.stringify(plan.apiEnv), worker = JSON.stringify(plan.workerEnv);
  assert.ok(!api.includes(PW) && !api.includes(KEY) && !api.includes('ep-writer'), 'the API process sees neither the writer url nor the RPC url');
  assert.ok(!api.includes(RPW) || api.includes('ep-reader'), 'sanity: the API holds the reader url');
  assert.ok(!worker.includes('ep-reader') && !worker.includes(RPW) && !worker.includes('liqsentry.pages.dev'), 'the worker never sees the reader url or the CORS origin');
  assert.equal(planHosted(base()).port, 10000, 'PORT defaults to the platform default');
});

test('planHosted passes the optional tuning variables to the process that reads them and no other', () => {
  const plan = planHosted(base({ LIQSENTRY_WINDOW: '64', LIQSENTRY_MAX_RANGE: '200', LIQSENTRY_API_RATE_PER_MIN: '30', LIQSENTRY_API_STALE_AFTER_S: '180', LIQSENTRY_TRUSTED_PROXY_HOPS: '1', LIQSENTRY_INTERVAL_MS: '20000' }));
  assert.equal(plan.workerEnv['LIQSENTRY_WINDOW'], '64');
  assert.equal(plan.workerEnv['LIQSENTRY_MAX_RANGE'], '200');
  assert.equal(plan.workerEnv['LIQSENTRY_INTERVAL_MS'], '20000');
  assert.equal(plan.apiEnv['LIQSENTRY_WINDOW'], '64');
  assert.equal(plan.apiEnv['LIQSENTRY_API_RATE_PER_MIN'], '30');
  assert.equal(plan.apiEnv['LIQSENTRY_API_STALE_AFTER_S'], '180');
  assert.equal(plan.apiEnv['LIQSENTRY_TRUSTED_PROXY_HOPS'], '1');
  assert.ok(!('LIQSENTRY_MAX_RANGE' in plan.apiEnv) && !('LIQSENTRY_API_RATE_PER_MIN' in plan.workerEnv));
});

test('planHosted refuses, naming the variable and never echoing a secret', () => {
  refuses(() => planHosted(base({ LIQSENTRY_DATABASE_URL: undefined })), 'LIQSENTRY_DATABASE_URL');
  refuses(() => planHosted(base({ LIQSENTRY_API_DATABASE_URL: undefined })), 'LIQSENTRY_API_DATABASE_URL');
  refuses(() => planHosted(base({ LIQSENTRY_RPC_URL: undefined })), 'LIQSENTRY_RPC_URL');
  refuses(() => planHosted(base({ LIQSENTRY_API_ORIGIN: undefined })), 'LIQSENTRY_API_ORIGIN');
  refuses(() => planHosted(base({ LIQSENTRY_DEPLOYMENT_BLOCK_HASH: undefined })), 'LIQSENTRY_DEPLOYMENT_BLOCK_HASH');
  // the pair swapped: the API would run with write rights
  refuses(() => planHosted(base({ LIQSENTRY_DATABASE_URL: READER, LIQSENTRY_API_DATABASE_URL: WRITER })), 'LIQSENTRY_DATABASE_URL', PW, RPW);
  refuses(() => planHosted(base({ LIQSENTRY_API_DATABASE_URL: WRITER })), 'LIQSENTRY_API_DATABASE_URL', PW);
  refuses(() => planHosted(base({ LIQSENTRY_API_DATABASE_URL: `postgres://neondb_owner:${PW}@ep.neon.example/db` })), 'LIQSENTRY_API_DATABASE_URL', PW);
  refuses(() => planHosted(base({ LIQSENTRY_DATABASE_URL: `mysql://indexer_writer:${PW}@h/db` })), 'LIQSENTRY_DATABASE_URL', PW);
  refuses(() => planHosted(base({ LIQSENTRY_DATABASE_URL: `not a url ${PW}` })), 'LIQSENTRY_DATABASE_URL', PW);
  // transport security
  refuses(() => planHosted(base({ LIQSENTRY_RPC_URL: `http://rpc.example/${KEY}` })), 'LIQSENTRY_RPC_URL', KEY);
  refuses(() => planHosted(base({ LIQSENTRY_RPC_URL: `ftp://rpc.example/${KEY}` })), 'LIQSENTRY_RPC_URL', KEY);
  refuses(() => planHosted(base({ LIQSENTRY_DB_TLS: 'off' })), 'LIQSENTRY_DB_TLS', PW);
  refuses(() => planHosted(base({ LIQSENTRY_DB_TLS: 'require' })), 'LIQSENTRY_DB_TLS');
  // chain, port, hops
  refuses(() => planHosted(base({ LIQSENTRY_CHAIN_ID: '31337' })), 'LIQSENTRY_CHAIN_ID');
  refuses(() => planHosted(base({ LIQSENTRY_CHAIN_ID: '1' })), 'LIQSENTRY_CHAIN_ID');
  for (const bad of ['0', '70000', 'abc', '-1', '1e3']) refuses(() => planHosted(base({ PORT: bad })), 'PORT');
  for (const bad of ['11', '-1', 'x', '1.5']) refuses(() => planHosted(base({ LIQSENTRY_TRUSTED_PROXY_HOPS: bad })), 'LIQSENTRY_TRUSTED_PROXY_HOPS');
});

test('plain-text transport is accepted towards loopback only (local tests): TLS off + http RPC on 127.0.0.1', () => {
  const local = { LIQSENTRY_DB_TLS: 'off', LIQSENTRY_RPC_URL: 'http://127.0.0.1:8545', LIQSENTRY_DATABASE_URL: 'postgres://indexer_writer:x@127.0.0.1:5432/db', LIQSENTRY_API_DATABASE_URL: 'postgres://api_reader:x@127.0.0.1:5432/db' };
  const plan = planHosted(base(local));
  assert.equal(plan.tls, 'off');
  refuses(() => planHosted(base({ ...local, LIQSENTRY_API_DATABASE_URL: 'postgres://api_reader:x@db.example:5432/db' })), 'LIQSENTRY_DB_TLS');
  assert.equal(planStore(base(local)).tls, 'off');
});

test('planStore (init-namespace) needs no API variable', () => {
  const s = planStore({ LIQSENTRY_DATABASE_URL: WRITER, LIQSENTRY_RPC_URL: `https://rpc.example/${KEY}`, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH });
  assert.equal(s.chainId, SEPOLIA_CHAIN_ID);
  assert.equal(s.workerEnv['LIQSENTRY_CHAIN_ID'], String(SEPOLIA_CHAIN_ID));
});
