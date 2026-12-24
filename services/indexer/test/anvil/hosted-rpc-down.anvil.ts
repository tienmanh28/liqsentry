/**
 * P7-E1: the hosted START while the RPC refuses the host, as on 24/12/2026 (every node call answered "rate limited", so init failed three
 * times, the launcher exited, the platform restarted it, and visitors got no answer at all). Same stand-in chain as hosted.anvil.ts: a
 * loopback Anvil that says it is Sepolia; nothing is signed or sent. The node sits behind a proxy that can refuse.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Client } from 'pg';
import { DEFAULT_DEPLOYMENT_FILE } from '../../src/hosted/plan.ts';
import { freePort } from '../helpers/anvil.ts';
import { exitsWithin, runBin, type Child } from '../helpers/child.ts';
import { createDb, type TestDb } from '../helpers/db-fixture.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';
import { startProxy, type Proxy, type Rule } from '../helpers/proxy-rpc.ts';

const limited: Rule = () => ({ http: { status: 429 } });
let pg: PgServer, admin: Client, anvil: ChildProcess, rpcUrl: string, dir: string, file: string, deployHash: string, first: Proxy, second: Proxy;

async function rpcCall<T>(method: string, params: unknown[] = []): Promise<T> {
  const r = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return ((await r.json()) as { result: T }).result;
}
async function until<T>(f: () => Promise<T | undefined>, what: string, ms = 40_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 100))) {
    const v = await f().catch(() => undefined);
    if (v !== undefined) return v;
  }
  throw new Error(`timeout: ${what}`);
}

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p7e1-admin');
  const port = await freePort(19850);
  rpcUrl = `http://127.0.0.1:${port}`;
  anvil = spawn('anvil', ['--host', '127.0.0.1', '--port', String(port), '--chain-id', '11155111', '--silent', '--max-persisted-states', '0'], { stdio: 'ignore' });
  await until(async () => ((await rpcCall<string>('eth_chainId')) === '0xaa36a7' ? true : undefined), 'anvil');
  const pub = JSON.parse(readFileSync(DEFAULT_DEPLOYMENT_FILE, 'utf8')) as { deployment: { poolManager: string; positionManager: string }; hookedPools: { oracle: string }[] };
  for (const a of [pub.deployment.poolManager, pub.deployment.positionManager, pub.hookedPools[0]?.oracle as string]) await rpcCall('anvil_setCode', [a, '0x6001600055']);
  await rpcCall('anvil_mine', ['0x1']);
  const start = await rpcCall<string>('eth_blockNumber');
  await rpcCall('anvil_mine', ['0x8']);
  deployHash = (await rpcCall<{ hash: string }>('eth_getBlockByNumber', [start, false])).hash;
  dir = mkdtempSync(join(tmpdir(), 'p7e1-hosted-'));
  file = join(dir, 'deployment.json');
  writeFileSync(file, JSON.stringify({ ...pub, deploymentBlock: BigInt(start).toString() }));
  [first, second] = [await startProxy(rpcUrl), await startProxy(rpcUrl)];
});
after(async () => {
  await Promise.all([first?.close(), second?.close()]);
  anvil?.kill();
  rmSync(dir, { recursive: true, force: true });
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

type World = { db: TestDb; port: number; start: (over?: Record<string, string>) => Child };
async function world(): Promise<World> {
  const db = await createDb(pg, admin);
  const port = await freePort(19880);
  const env = {
    LIQSENTRY_DATABASE_URL: db.urlFor('indexer_writer'), LIQSENTRY_API_DATABASE_URL: db.urlFor('api_reader'), LIQSENTRY_RPC_URL: first.url, LIQSENTRY_RPC_FALLBACK_URLS: second.url,
    LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev', LIQSENTRY_DEPLOYMENT_BLOCK_HASH: deployHash, LIQSENTRY_DB_TLS: 'off', LIQSENTRY_INTERVAL_MS: '200', LIQSENTRY_RATE_LIMIT_RETRIES: '0', PORT: String(port),
  };
  return { db, port, start: (over = {}) => runBin('hosted.ts', ['--deployment-file', file, '--stage-delay-ms', '100'], { ...env, ...over }) };
}
type Meta = { syncStatus: string; asOf: { number: string } | null; worker: { status: string; errorClass: string | null; stale: boolean; lagBlocks: string | null } };
const meta = async (w: World): Promise<Meta> => ((await (await fetch(`http://127.0.0.1:${w.port}/v1/sync`)).json()) as { meta: Meta }).meta;
const ready = (w: World) => until(async () => { const m = await meta(w); return m.syncStatus === 'READY' ? m : undefined; }, 'READY');
const stop = async (c: Child) => { c.proc.kill('SIGTERM'); assert.deepEqual(await exitsWithin(c, 20_000), { code: 0, signal: null }, c.output()); };

test('every node refuses at start-up: the API still comes up with the stored data and the reason, and the worker catches up by itself when a node answers again', async () => {
  const w = await world();
  let c = w.start();
  try {
    const stored = (await ready(w)).asOf?.number;
    await stop(c);
    await rpcCall('anvil_mine', ['0x3']);
    first.setRule(limited);
    second.setRule(limited);
    c = w.start();
    const skipped = await c.waitFor((l) => l['event'] === 'init_skipped');
    assert.equal(skipped['reason'], 'rpc_unavailable');
    const m = await until(async () => { const x = await meta(w); return x.worker.errorClass === 'rpc_rate_limited' ? x : undefined; }, 'the API answers and names the reason');
    assert.deepEqual([m.syncStatus, m.worker.status, m.worker.stale, m.worker.lagBlocks, m.asOf?.number], ['DEGRADED', 'DEGRADED', false, null, stored], 'stored data, "degraded", no made-up lag');
    assert.equal((await fetch(`http://127.0.0.1:${w.port}/v1/health`)).status, 200, 'the platform health check passes, so it does not restart the service in a loop');
    assert.ok(c.lines.every((l) => l['event'] !== 'init_failed' && l['event'] !== 'child_exit'), c.output());
    second.setRule(null);
    const back = await ready(w);
    assert.equal(BigInt(back.asOf?.number ?? 0), BigInt(stored ?? 0) + 3n, 'the three blocks of the outage are there');
    await stop(c);
  } finally {
    first.setRule(null);
    second.setRule(null);
    c.proc.kill('SIGKILL');
    await w.db.drop().catch(() => undefined);
  }
});

test('only the first node refuses: init opens the namespace through the second one', async () => {
  const w = await world();
  first.setRule(limited);
  const c = w.start();
  try {
    await ready(w);
    assert.match(c.output(), /"event":"namespace_ready".*"rpcNode":1/);
    await stop(c);
  } finally {
    first.setRule(null);
    c.proc.kill('SIGKILL');
    await w.db.drop().catch(() => undefined);
  }
});

test('an empty database and no node: the API says so instead of inventing data, and the namespace is opened as soon as a node answers', async () => {
  const w = await world();
  first.setRule(limited);
  second.setRule(limited);
  const c = w.start();
  try {
    await c.waitFor((l) => l['event'] === 'init_skipped');
    const r = await until(async () => fetch(`http://127.0.0.1:${w.port}/v1/pools`), 'the API listens');
    assert.notEqual(r.status, 200, 'no pool list without a namespace');
    first.setRule(null);
    await ready(w);
    await stop(c);
  } finally {
    first.setRule(null);
    second.setRule(null);
    c.proc.kill('SIGKILL');
    await w.db.drop().catch(() => undefined);
  }
});
