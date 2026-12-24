/** P7-E1: more than one RPC node. Which nodes, when the worker moves on, and what the launcher does when none of them answers. No network. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLBACK_VAR, HOSTED_RPC_FALLBACKS, hostedRpcFallbacks, MAX_FALLBACKS, parseRpcFallbacks } from '../../src/bin/rpc-urls.ts';
import { UsageError } from '../../src/bin/usage-error.ts';
import { INIT_TRIES, initWithRetry, LOCK_HELD_EXIT, RPC_DOWN_EXIT } from '../../src/hosted/init-retry.ts';
import { planHosted, planStore, rpcFallbackEnv } from '../../src/hosted/plan.ts';
import { childSpecs } from '../../src/hosted/specs.ts';
import { RpcPool } from '../../src/ingest/rpc-pool.ts';
import { RpcClient } from '../../src/ingest/rpc.ts';
import type { RunResult } from '../../src/ingest/worker.ts';

const KEY = 'keyed-rpc-token-9f3';
const SEPOLIA = 11155111;
const base = (over: Record<string, string> = {}): Record<string, string> => ({
  LIQSENTRY_DATABASE_URL: 'postgres://indexer_writer:writer-pw@db.example/x', LIQSENTRY_API_DATABASE_URL: 'postgres://api_reader:reader-pw@db.example/x',
  LIQSENTRY_RPC_URL: `https://rpc.example/v2/${KEY}`, LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev', LIQSENTRY_DEPLOYMENT_BLOCK_HASH: `0x${'ab'.repeat(32)}`, ...over,
});

test('parseRpcFallbacks: order kept, the primary and repeats dropped; unset, empty and "none" mean no fallback', () => {
  const p = 'https://a.example';
  assert.deepEqual(parseRpcFallbacks('https://b.example, https://c.example/x', p), ['https://b.example', 'https://c.example/x']);
  assert.deepEqual(parseRpcFallbacks('https://a.example/,https://b.example,https://b.example/', p), ['https://b.example'], 'a trailing slash is the same node');
  for (const v of [undefined, '', '  ', 'none']) assert.deepEqual(parseRpcFallbacks(v, p), []);
  assert.deepEqual(parseRpcFallbacks('http://127.0.0.1:8545', p), ['http://127.0.0.1:8545']);
});

test('parseRpcFallbacks refuses plain http to another host, other schemes, garbage, an empty item and a long list; the message never echoes the value', () => {
  const many = Array.from({ length: MAX_FALLBACKS + 1 }, (_, i) => `https://n${i}.example`).join(',');
  for (const bad of [`http://b.example/${KEY}`, `ftp://b.example/${KEY}`, `nonsense ${KEY}`, `https://b.example/${KEY},,`, many]) {
    assert.throws(() => parseRpcFallbacks(bad, 'https://a.example'), (e: Error) => e instanceof UsageError && e.message.includes(FALLBACK_VAR) && !e.message.includes(KEY) && !e.message.includes('.example'), bad);
  }
});

test('the public nodes of Sepolia: https, no key, no path, at least three; a loopback primary or another chain gets none', () => {
  const list = HOSTED_RPC_FALLBACKS[SEPOLIA] as readonly string[];
  assert.ok(list.length >= 3);
  for (const u of list) assert.deepEqual([new URL(u).protocol, new URL(u).origin], ['https:', u], u);
  assert.deepEqual(hostedRpcFallbacks(undefined, `https://rpc.example/v2/${KEY}`, SEPOLIA), [...list]);
  assert.deepEqual(hostedRpcFallbacks(undefined, `${list[0] as string}/`, SEPOLIA), list.slice(1), 'the primary is not its own fallback');
  assert.deepEqual(hostedRpcFallbacks(undefined, 'http://127.0.0.1:8545', SEPOLIA), [], 'a local test never reaches a public node');
  assert.deepEqual(hostedRpcFallbacks(undefined, 'https://rpc.example', 31337), []);
  assert.deepEqual(hostedRpcFallbacks('none', 'https://rpc.example', SEPOLIA), [], 'the operator can switch it off');
  assert.deepEqual(hostedRpcFallbacks('https://mine.example', 'https://rpc.example', SEPOLIA), ['https://mine.example']);
});

test('the plan hands the nodes to init and the worker, never to the API; "none" is written out', () => {
  const plan = planHosted(base());
  const s = childSpecs(plan, '/m.json');
  const want = (HOSTED_RPC_FALLBACKS[SEPOLIA] as readonly string[]).join(',');
  assert.equal(s.worker.env[FALLBACK_VAR], want);
  assert.equal(s.init.env[FALLBACK_VAR], want);
  assert.ok(!(FALLBACK_VAR in s.api.env));
  assert.deepEqual(rpcFallbackEnv(planStore(base({ [FALLBACK_VAR]: 'none' }))), { [FALLBACK_VAR]: 'none' });
  assert.throws(() => planHosted(base({ [FALLBACK_VAR]: `http://x.example/${KEY}` })), (e: Error) => e instanceof UsageError && !e.message.includes(KEY));
});

const result = (status: RunResult['status'], errorClass?: string): Pick<RunResult, 'status' | 'errorClass'> => ({ status, ...(errorClass === undefined ? {} : { errorClass }) });
const clients = (n: number) => Array.from({ length: n }, (_, i) => new RpcClient({ url: `http://127.0.0.1:${i + 1}` }));

test('RpcPool: moves on after a pass the node spoiled, in a circle, and stays while passes are good', () => {
  const list = clients(3), p = new RpcPool(list);
  assert.equal(p.after(result('SYNCING')), undefined);
  assert.equal(p.current, list[0]);
  assert.deepEqual(p.after(result('DEGRADED', 'rpc_rate_limited')), { from: 0, to: 1 });
  assert.equal(p.current, list[1]);
  assert.equal(p.after(result('SYNCING')), undefined);
  assert.equal(p.current, list[1], 'it does not go back to a node that was limited while this one works');
  assert.deepEqual(p.after(result('DEGRADED', 'receipts_missing')), { from: 1, to: 2 });
  assert.deepEqual(p.after(result('BLOCKED_CONFIG', 'deployment_block_missing')), { from: 2, to: 0 });
});

test('RpcPool: does not move when another node changes nothing, nor when there is only one', () => {
  const p = new RpcPool(clients(2));
  for (const r of [result('DEGRADED', 'cas_lost'), result('LOCK_HELD'), result('RESYNC_REQUIRED', 'reorg_too_deep')]) assert.equal(p.after(r), undefined);
  assert.equal(new RpcPool(clients(1)).after(result('DEGRADED', 'rpc_unavailable')), undefined);
  assert.throws(() => new RpcPool([]));
});

test('launcher: no RPC node answered (init exit 4) -> go on at once, without the 3 tries; a wrong chain is still refused and a held lock still waited out', async () => {
  const run = async (codes: number[]) => {
    let i = 0;
    const lines: Record<string, unknown>[] = [], sleeps: number[] = [];
    const r = await initWithRetry({ run: async () => ({ code: codes[Math.min(i++, codes.length - 1)] as number, interrupted: false }), log: (o) => lines.push(o), delayMs: 5_000, sleep: async (ms) => { sleeps.push(ms); } });
    return { r, runs: i, lines, sleeps };
  };
  const down = await run([RPC_DOWN_EXIT]);
  assert.deepEqual([down.r, down.runs, down.sleeps], ['rpc_down', 1, []]);
  assert.deepEqual([down.lines[0]?.['event'], down.lines[0]?.['reason']], ['init_skipped', 'rpc_unavailable']);
  assert.equal((await run([LOCK_HELD_EXIT, RPC_DOWN_EXIT])).r, 'rpc_down');
  assert.equal((await run([2])).r, 'refused');
  const other = await run([1]);
  assert.deepEqual([other.r, other.runs], ['failed', INIT_TRIES], 'a database that cannot be reached still stops the start');
});
