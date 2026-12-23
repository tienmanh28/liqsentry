/**
 * P7-5 G1: the hosted START (src/bin/hosted.ts) as one real process tree against real PostgreSQL and a LOCAL Anvil that pretends to be
 * Sepolia (chain id 11155111, loopback only; the contracts are stand-in code set with anvil_setCode - nothing is signed or sent).
 * Proves: init -> worker + API come up from the public deployment file and the environment only; the API answers with the sync
 * state and CORS for exactly one origin; SIGTERM stops everything with exit 0; a dying child takes the other down (non-zero);
 * a wrong start block hash or a second deployment on the chain is REFUSED (exit 2) before any worker/API starts.
 * NOT proved here (needs a real host): Render's proxy, TLS to Neon, the 15-minute sleep and wake-up, real Sepolia timings.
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
import { createDb, SERVICE_ROOT, type TestDb } from '../helpers/db-fixture.ts';
import { connect, startPg, type PgServer } from '../helpers/pg-harness.ts';

const ORIGIN = 'https://liqsentry.pages.dev';

/** scripts/smoke-hosted.ts as a real process with only PATH in its environment */
async function runSmokeScript(args: string[]): Promise<{ code: number | null; out: string }> {
  const p = spawn(process.execPath, [join(SERVICE_ROOT, 'scripts/smoke-hosted.ts'), ...args], { env: { PATH: process.env['PATH'] ?? '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (c: Buffer) => { out += c.toString(); });
  p.stderr.on('data', (c: Buffer) => { out += c.toString(); });
  const code = await new Promise<number | null>((ok) => p.on('close', ok));
  return { code, out };
}
const GAP = 6000;
let pg: PgServer, admin: Client, anvil: ChildProcess, rpcUrl: string, dir: string, file: string, deployBlock: bigint, deployHash: string;

async function rpcCall<T>(method: string, params: unknown[] = []): Promise<T> {
  const r = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (j.error !== undefined) throw new Error(j.error.message);
  return j.result as T;
}

before(async () => {
  pg = await startPg();
  admin = await connect(pg.config, 'p75-admin');
  const port = await freePort(19950);
  rpcUrl = `http://127.0.0.1:${port}`;
  anvil = spawn('anvil', ['--host', '127.0.0.1', '--port', String(port), '--chain-id', '11155111', '--silent', '--max-persisted-states', '0'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { if (await rpcCall<string>('eth_chainId') === '0xaa36a7') break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  const pub = JSON.parse(readFileSync(DEFAULT_DEPLOYMENT_FILE, 'utf8')) as { deployment: { poolManager: string; positionManager: string }; hookedPools: { oracle: string }[]; deploymentBlock: string };
  for (const a of [pub.deployment.poolManager, pub.deployment.positionManager, pub.hookedPools[0]?.oracle as string]) await rpcCall('anvil_setCode', [a, '0x6001600055']);
  await rpcCall('anvil_mine', ['0x1']);
  deployBlock = BigInt(await rpcCall<string>('eth_blockNumber'));
  await rpcCall('anvil_mine', ['0x8']);
  deployHash = (await rpcCall<{ hash: string }>('eth_getBlockByNumber', [`0x${deployBlock.toString(16)}`, false])).hash;
  dir = mkdtempSync(join(tmpdir(), 'p75-hosted-'));
  file = join(dir, 'deployment.json');
  writeFileSync(file, JSON.stringify({ ...pub, deploymentBlock: deployBlock.toString() }));
});
after(async () => {
  anvil?.kill();
  rmSync(dir, { recursive: true, force: true });
  await admin?.end().catch(() => undefined);
  pg?.stop();
});

type World = { db: TestDb; port: number; env: Record<string, string> };
async function world(over: Record<string, string> = {}): Promise<World> {
  const db = await createDb(pg, admin);
  const port = await freePort(19980);
  const env = {
    LIQSENTRY_DATABASE_URL: db.urlFor('indexer_writer'), LIQSENTRY_API_DATABASE_URL: db.urlFor('api_reader'), LIQSENTRY_RPC_URL: rpcUrl,
    LIQSENTRY_API_ORIGIN: ORIGIN, LIQSENTRY_DEPLOYMENT_BLOCK_HASH: deployHash, LIQSENTRY_DB_TLS: 'off', LIQSENTRY_INTERVAL_MS: '200', PORT: String(port), ...over,
  };
  return { db, port, env };
}
const start = (w: World): Child => runBin('hosted.ts', ['--deployment-file', file, '--stage-delay-ms', '100'], w.env);
const api = (w: World, path: string, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${w.port}${path}`, { headers });
async function until<T>(f: () => Promise<T | undefined>, ms = 40_000, what = 'condition'): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 100))) {
    const v = await f().catch(() => undefined);
    if (v !== undefined) return v;
  }
  throw new Error(`timeout: ${what}`);
}
const syncData = async (w: World) => ((await (await api(w, '/v1/sync')).json()) as { data: Record<string, unknown> }).data;
const noSecrets = (c: Child, w: World): void => {
  for (const url of [w.env['LIQSENTRY_DATABASE_URL'] as string, w.env['LIQSENTRY_API_DATABASE_URL'] as string]) assert.ok(!c.output().includes(decodeURIComponent(new URL(url).password)), 'a database password reached the output');
};

test('init, worker and API come up from the public file + environment; the API serves the sync state; SIGTERM stops everything with exit 0', async () => {
  const w = await world();
  const c = start(w);
  try {
    await c.waitFor((l) => l['event'] === 'plan');
    const ready = await c.waitFor((l) => l['event'] === 'stage_exit' && l['stage'] === 'init', 30_000);
    assert.equal(ready['code'], 0, c.output());
    assert.ok(c.output().includes('namespace_ready'), 'init says what it did');
    await until(async () => ((await api(w, '/v1/health')).status === 200 ? true : undefined), 40_000, 'health 200');
    const sync = await until(async () => { const s = await syncData(w); return s['indexedThrough'] !== null && s['indexedThrough'] !== undefined ? s : undefined; }, 40_000, 'the worker indexed a block');
    assert.ok(['READY', 'CATCHING_UP'].includes(String(sync['status'])), `sync status ${String(sync['status'])}`);
    assert.match(String(sync['datasetRevision']), /^[0-9]+$/);
    const health = (await (await api(w, '/v1/health')).json()) as { data: { status: string; database: string }; meta: { chainId: string } };
    assert.equal(health.data.status, 'ok');
    assert.equal(health.meta.chainId, '11155111');
    // CORS: exactly the configured origin, nothing else
    const own = await api(w, '/v1/health', { Origin: ORIGIN });
    assert.equal(own.headers.get('access-control-allow-origin'), ORIGIN);
    for (const foreign of ['https://evil.example', 'https://liqsentry.pages.dev.evil.example', 'http://liqsentry.pages.dev', 'null']) {
      assert.equal((await api(w, '/v1/health', { Origin: foreign })).headers.get('access-control-allow-origin'), null, `foreign origin ${foreign} must not be allowed`);
    }
    assert.equal((await api(w, '/v1/health')).headers.get('access-control-allow-origin'), null);
    // the read-only smoke script (scripts/smoke-hosted.ts) against this REAL API process: API + CORS checks, no FAIL
    const smoke = await runSmokeScript(['--api', `http://127.0.0.1:${w.port}`, '--web', ORIGIN, '--skip-web', '--pace-ms', '1100']);
    assert.equal(smoke.code, 0, smoke.out);
    for (const n of ['/v1/health', '/v1/sync schema', '/v1/pools', 'API security headers', 'CORS: the web origin is allowed']) assert.match(smoke.out, new RegExp(`PASS ${n.replace(/[/<>.]/g, '\\$&')}`), `${n}\n${smoke.out}`);
    assert.ok(!/^FAIL /m.test(smoke.out) && /, 0 FAIL,/.test(smoke.out), smoke.out); // no FAIL line, and the summary says 0
    // the worker writes with its own role, the API reads with its own
    const roles = (await w.db.owner.query("SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = current_database() AND application_name LIKE 'liqsentry%' ORDER BY 1")).rows.map((r) => (r as { usename: string }).usename);
    assert.ok(roles.includes('indexer_writer') && roles.includes('api_reader'), `connected roles: ${roles.join(',')}`);
    // memory: Render free has 512 MB for the whole container (supervisor + worker + API); measured here after the first sync and some requests
    for (let i = 0; i < 30; i++) await api(w, '/v1/sync');
    const rssKb = (pid: number): number => Number(/VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1]);
    const pids = { hosted: c.proc.pid as number, worker: Number(c.lines.find((l) => l['event'] === 'child_start' && l['child'] === 'worker')?.['pid']), api: Number(c.lines.find((l) => l['event'] === 'child_start' && l['child'] === 'api')?.['pid']) };
    const rss = Object.fromEntries(Object.entries(pids).map(([k, pid]) => [k, Math.round(rssKb(pid) / 1024)]));
    const total = Object.values(rss).reduce((a, b) => a + b, 0);
    console.log(`RSS_MB ${JSON.stringify({ ...rss, total })} (budget: 512 MB container)`);
    assert.ok(total < 400, `supervisor + worker + API use ${total} MB RSS; the guard is 400 MB (the container has 512 MB, part of it for the platform itself)`);
    c.proc.kill('SIGTERM');
    assert.deepEqual(await exitsWithin(c, 20_000), { code: 0, signal: null }, c.output());
    assert.ok(c.lines.filter((l) => l['event'] === 'child_exit').length === 2);
    noSecrets(c, w);
    await assert.rejects(api(w, '/v1/health'), 'the port is closed after the stop');
  } finally {
    c.proc.kill('SIGKILL');
    await w.db.drop().catch(() => undefined);
  }
});

for (const victim of ['api', 'worker'] as const) {
  test(`${victim} killed from outside: the other child is stopped and hosted exits NON-ZERO (the platform restarts the service)`, async () => {
    const w = await world();
    const c = start(w);
    try {
      await until(async () => ((await api(w, '/v1/health')).status === 200 ? true : undefined), 60_000, 'health 200');
      const pid = Number((await c.waitFor((l) => l['event'] === 'child_start' && l['child'] === victim))['pid']);
      process.kill(pid, 'SIGKILL');
      const r = await exitsWithin(c, 30_000);
      assert.equal(r.code, 1, c.output());
      const exits = c.lines.filter((l) => l['event'] === 'child_exit');
      assert.equal(exits.length, 2, 'both children are gone');
      await assert.rejects(api(w, '/v1/health'), 'nothing keeps answering behind a dead supervisor');
    } finally {
      c.proc.kill('SIGKILL');
      await w.db.drop().catch(() => undefined);
    }
  });
}

test('a wrong start block hash is REFUSED by init (exit 2): no worker, no API, nothing written to the database', async () => {
  const w = await world({ LIQSENTRY_DEPLOYMENT_BLOCK_HASH: `0x${'11'.repeat(32)}` });
  const c = start(w);
  try {
    assert.deepEqual(await exitsWithin(c, 30_000), { code: 2, signal: null }, c.output());
    assert.ok(c.lines.some((l) => l['event'] === 'init_refused'));
    assert.ok(!c.lines.some((l) => l['event'] === 'child_start'));
    assert.ok(c.output().includes('deployment_hash_mismatch') || c.output().includes('another hash'), c.output());
    assert.equal(Number(((await w.db.owner.query('SELECT count(*)::text AS n FROM indexer.namespaces')).rows[0] as { n: string }).n), 0);
  } finally {
    c.proc.kill('SIGKILL');
    await w.db.drop().catch(() => undefined);
  }
});

test('a node that is not the chain of the file is refused (chain id): exit 2 before anything starts', async () => {
  const other = await freePort(20050);
  const node = spawn('anvil', ['--host', '127.0.0.1', '--port', String(other), '--chain-id', '31337', '--silent', '--max-persisted-states', '0'], { stdio: 'ignore' });
  const w = await world({ LIQSENTRY_RPC_URL: `http://127.0.0.1:${other}` });
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${other}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' }); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const c = start(w);
    assert.deepEqual(await exitsWithin(c, 30_000), { code: 2, signal: null }, c.output());
    assert.ok(!c.lines.some((l) => l['event'] === 'child_start'));
  } finally {
    node.kill();
    await w.db.drop().catch(() => undefined);
  }
});

test('init-namespace twice on one database: the second run reports created:false, one namespace in total; a second deployment file is refused (exit 2) without retiring the first', async () => {
  const w = await world();
  try {
    const run = () => runBin('init-namespace.ts', ['--deployment-file', file], { ...w.env });
    const a = run();
    assert.deepEqual(await exitsWithin(a, 30_000), { code: 0, signal: null }, a.output());
    const b = run();
    assert.deepEqual(await exitsWithin(b, 30_000), { code: 0, signal: null }, b.output());
    assert.equal(a.lines.at(-1)?.['created'], true);
    assert.equal(b.lines.at(-1)?.['created'], false);
    assert.equal(a.lines.at(-1)?.['ns'], b.lines.at(-1)?.['ns']);
    const otherFile = join(dir, 'other.json');
    const pub = JSON.parse(readFileSync(file, 'utf8')) as { hookedPools: { maxDeviationBps: number }[] };
    writeFileSync(otherFile, JSON.stringify({ ...pub, hookedPools: [{ ...(pub.hookedPools[0] as object), maxDeviationBps: 150 }] }));
    const c = runBin('init-namespace.ts', ['--deployment-file', otherFile], { ...w.env });
    assert.deepEqual(await exitsWithin(c, 30_000), { code: 2, signal: null }, c.output());
    assert.equal(c.lines.at(-1)?.['code'], 'namespace_conflict');
    const rows = (await w.db.owner.query('SELECT status FROM indexer.namespaces')).rows as { status: string }[];
    assert.deepEqual(rows.map((r) => r.status), ['active']);
    noSecrets(c, w);
  } finally {
    await w.db.drop().catch(() => undefined);
  }
});

test('wake-up after a long sleep (6000 blocks behind, ~20 h of Sepolia): the worker catches up from its checkpoint, it ends READY at the head, and the memory stays inside the guard', async () => {
  const w = await world();
  const c = start(w);
  try {
    await until(async () => { const s = await syncData(w); return s['indexedThrough'] !== null && s['indexedThrough'] !== undefined ? s : undefined; }, 60_000, 'first block indexed');
    c.proc.kill('SIGSTOP'); // the container is frozen/asleep: nothing runs
    const children = c.lines.filter((l) => l['event'] === 'child_start').map((l) => Number(l['pid']));
    for (const pid of children) process.kill(pid, 'SIGSTOP');
    await rpcCall('anvil_mine', [`0x${GAP.toString(16)}`]); // ~20 h of Sepolia pass: the worker's memory has to stay flat while it catches up (measured plateau starts at ~5000 blocks)
    const head = BigInt(await rpcCall<string>('eth_blockNumber'));
    for (const pid of children) process.kill(pid, 'SIGCONT');
    c.proc.kill('SIGCONT');
    const t0 = Date.now();
    const rssKb = (pid: number): number => Number(/VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? 0);
    const peaks = { hosted: 0, worker: 0, api: 0 };
    const roleOf = new Map<number, keyof typeof peaks>([[c.proc.pid as number, 'hosted']]);
    for (const l of c.lines.filter((x) => x['event'] === 'child_start')) roleOf.set(Number(l['pid']), String(l['child']) as keyof typeof peaks);
    let peak = 0, sawCatchingUp = false, final: Record<string, unknown> | undefined;
    for (; Date.now() - t0 < 240_000; await new Promise((r) => setTimeout(r, 150))) {
      peak = Math.max(peak, [c.proc.pid as number, ...children].reduce((a, pid) => a + Math.round(rssKb(pid) / 1024), 0));
      for (const [pid, role] of roleOf) peaks[role] = Math.max(peaks[role], Math.round(rssKb(pid) / 1024));
      const s = await syncData(w).catch(() => undefined);
      if (s === undefined) continue;
      if (s['status'] === 'CATCHING_UP') sawCatchingUp = true;
      const through = s['indexedThrough'] as { number: string } | null;
      // the label alone proves nothing right after the wake-up (the row written before the sleep is still "fresh"): wait for the data
      if (through !== null && BigInt(through.number) >= head - BigInt(String(s['confirmations'])) && s['status'] === 'READY') { final = s; break; }
    }
    assert.ok(final !== undefined, `not READY within 120 s; output tail:\n${c.output().slice(-800)}`);
    const secs = (Date.now() - t0) / 1000;
    console.log(`CATCHUP ${JSON.stringify({ blocksBehind: Number(head - deployBlock), seconds: secs, peakRssMB: peak, peaks, sawCatchingUp })}`);
    assert.ok(BigInt((final['indexedThrough'] as { number: string }).number) >= head - BigInt(String(final['confirmations'])), 'it reached the head (minus the confirmation depth)');
    assert.ok(peak < 400, `peak RSS during catch-up ${peak} MB; the guard is 400 MB`);
    c.proc.kill('SIGTERM');
    assert.deepEqual(await exitsWithin(c, 20_000), { code: 0, signal: null }, c.output());
  } finally {
    c.proc.kill('SIGKILL');
    await w.db.drop().catch(() => undefined);
  }
});
