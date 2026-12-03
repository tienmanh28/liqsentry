/** P7-5 G1: the two new bins as real processes, on the paths that need no database and no node: a bad setup stops them at once (exit 2), says which variable, and never prints a value. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exitsWithin, runBin } from '../helpers/child.ts';

const PW = 'sentinel-writer-pw';
const RPW = 'sentinel-reader-pw';
const KEY = 'sentinel-rpc-key';
const good = {
  LIQSENTRY_DATABASE_URL: `postgres://indexer_writer:${PW}@db.invalid/liqsentry`, LIQSENTRY_API_DATABASE_URL: `postgres://api_reader:${RPW}@db.invalid/liqsentry`,
  LIQSENTRY_RPC_URL: `https://rpc.invalid/${KEY}`, LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev', LIQSENTRY_DEPLOYMENT_BLOCK_HASH: `0x${'ab'.repeat(32)}`,
};
const noValues = (out: string): void => {
  for (const s of [PW, RPW, KEY]) assert.ok(!out.includes(s), `the output must not contain a secret value: ${out.slice(0, 300)}`);
};

for (const missing of ['LIQSENTRY_DATABASE_URL', 'LIQSENTRY_API_DATABASE_URL', 'LIQSENTRY_RPC_URL', 'LIQSENTRY_API_ORIGIN', 'LIQSENTRY_DEPLOYMENT_BLOCK_HASH'] as const) {
  test(`hosted without ${missing}: exit 2 at once, the variable is named, no child process is started`, async () => {
    const env: Record<string, string> = { ...good };
    delete env[missing];
    const c = runBin('hosted.ts', [], env);
    assert.deepEqual(await exitsWithin(c, 15_000), { code: 2, signal: null }, c.output());
    const fatal = c.lines.find((l) => l['event'] === 'fatal');
    assert.ok(fatal !== undefined && String(fatal['message']).includes(missing), c.output());
    assert.ok(!c.lines.some((l) => l['event'] === 'child_start' || l['event'] === 'stage_start'), 'nothing was started');
    noValues(c.output());
  });
}

test('hosted with a swapped pair (the API url is the writer): exit 2, no value printed', async () => {
  const c = runBin('hosted.ts', [], { ...good, LIQSENTRY_API_DATABASE_URL: good.LIQSENTRY_DATABASE_URL });
  assert.deepEqual(await exitsWithin(c, 15_000), { code: 2, signal: null }, c.output());
  noValues(c.output());
});

test('hosted with an unknown option or a bad --stage-delay-ms: exit 2', async () => {
  for (const args of [['--bogus'], ['--stage-delay-ms', 'x'], ['--stage-delay-ms', '999999'], ['stray']]) {
    const c = runBin('hosted.ts', args, good);
    assert.deepEqual(await exitsWithin(c, 15_000), { code: 2, signal: null }, `${args.join(' ')}: ${c.output()}`);
  }
});

test('hosted: when the database cannot be reached the init stage is retried 3 times, then it exits 1 and never starts the worker or the API', async () => {
  // db.invalid never resolves (RFC 2606); TLS verify is the default, so nothing is sent in clear anyway
  const c = runBin('hosted.ts', ['--stage-delay-ms', '50'], { ...good, LIQSENTRY_RPC_URL: 'http://127.0.0.1:9' });
  assert.deepEqual(await exitsWithin(c, 60_000), { code: 1, signal: null }, c.output());
  assert.equal(c.lines.filter((l) => l['event'] === 'stage_start').length, 3);
  assert.ok(c.lines.some((l) => l['event'] === 'init_failed' && l['attempts'] === 3));
  assert.ok(!c.lines.some((l) => l['event'] === 'child_start'));
  noValues(c.output());
});

test('init-namespace: missing variable or bad usage -> exit 2 with a JSON line naming the problem, never a value', async () => {
  const env: Record<string, string> = { ...good };
  delete env['LIQSENTRY_DEPLOYMENT_BLOCK_HASH'];
  const a = runBin('init-namespace.ts', [], env);
  assert.deepEqual(await exitsWithin(a, 15_000), { code: 2, signal: null }, a.output());
  assert.equal(a.lines.at(-1)?.['done'], false);
  assert.ok(String(a.lines.at(-1)?.['message']).includes('LIQSENTRY_DEPLOYMENT_BLOCK_HASH'));
  noValues(a.output());
  const b = runBin('init-namespace.ts', ['--bogus'], good);
  assert.deepEqual(await exitsWithin(b, 15_000), { code: 2, signal: null }, b.output());
  const c = runBin('init-namespace.ts', ['--deployment-file'], good);
  assert.deepEqual(await exitsWithin(c, 15_000), { code: 2, signal: null }, c.output());
});

test('init-namespace: an unreachable database is exit 1 (transient, not a refusal) and the message is ours, without the driver text that can carry the url', async () => {
  const c = runBin('init-namespace.ts', [], { ...good, LIQSENTRY_RPC_URL: 'http://127.0.0.1:9' });
  const { code } = await exitsWithin(c, 40_000);
  assert.equal(code, 1, c.output());
  const last = c.lines.at(-1) as Record<string, unknown>;
  assert.equal(last['done'], false);
  assert.equal(last['message'], 'database: cannot connect (Error)');
  noValues(c.output());
});
