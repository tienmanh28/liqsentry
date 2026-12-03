/** P7-5 G1: the three commands of a hosted start and what each is allowed to see. */
import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { test } from 'node:test';
import { planHosted } from '../../src/hosted/plan.ts';
import { childSpecs, NODE_FLAGS } from '../../src/hosted/specs.ts';

const HASH = `0x${'cd'.repeat(32)}`;
const WRITER = 'postgres://indexer_writer:writer-pw@ep-w.neon.example/db';
const READER = 'postgres://api_reader:reader-pw@ep-r.neon.example/db';
const RPC = 'https://rpc.example/v2/rpc-key';
const plan = () => planHosted({ LIQSENTRY_DATABASE_URL: WRITER, LIQSENTRY_API_DATABASE_URL: READER, LIQSENTRY_RPC_URL: RPC, LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev', LIQSENTRY_DEPLOYMENT_BLOCK_HASH: HASH, PORT: '10000' });

test('init, worker and api are three separate node commands on the three bins', () => {
  const s = childSpecs(plan(), '/tmp/m/manifest.json');
  for (const c of [s.init, s.worker, s.api]) assert.equal(c.command, process.execPath);
  assert.deepEqual(['init', 'worker', 'api'], [s.init.name, s.worker.name, s.api.name]);
  assert.equal(basename(s.init.args.at(-1) as string), 'init-namespace.ts');
  assert.equal(basename(s.worker.args.at(-1) as string), 'worker.ts');
  assert.equal(basename(s.api.args.at(-1) as string), 'api.ts');
  assert.deepEqual(s.worker.args.slice(0, -1), [...NODE_FLAGS.worker]);
  assert.deepEqual(s.api.args.slice(0, -1), [...NODE_FLAGS.api]);
  for (const flags of [NODE_FLAGS.worker, NODE_FLAGS.api]) {
    assert.ok(flags.every((f) => /^--max-(old|semi)-space-size=\d+$/.test(f)), 'only memory caps, nothing that changes behaviour');
    assert.ok(flags.includes('--max-semi-space-size=2'), 'the young generation is capped: without it the worker doubles its RSS while catching up (measured)');
    assert.ok(flags.some((f) => f.startsWith('--max-old-space-size=')));
  }
});

test('least privilege: the API holds the reader url only; the worker and init hold the writer + RPC only', () => {
  const s = childSpecs(plan(), '/tmp/m/manifest.json');
  const text = (c: { env: Record<string, string> }) => JSON.stringify(c.env);
  assert.ok(text(s.api).includes('reader-pw') && !text(s.api).includes('writer-pw') && !text(s.api).includes('rpc-key') && !text(s.api).includes(HASH));
  for (const c of [s.worker, s.init]) {
    assert.ok(text(c).includes('writer-pw') && text(c).includes('rpc-key'));
    assert.ok(!text(c).includes('reader-pw') && !text(c).includes('liqsentry.pages.dev'));
  }
});

test('the worker reads the assembled manifest from the given path; init gets the hash and no manifest path; the api reads no manifest', () => {
  const s = childSpecs(plan(), '/tmp/m/manifest.json');
  assert.equal(s.worker.env['LIQSENTRY_MANIFEST'], '/tmp/m/manifest.json');
  assert.equal(s.init.env['LIQSENTRY_DEPLOYMENT_BLOCK_HASH'], HASH);
  assert.ok(!('LIQSENTRY_MANIFEST' in s.init.env) && !('LIQSENTRY_MANIFEST' in s.api.env));
  assert.ok(!('LIQSENTRY_DEPLOYMENT_BLOCK_HASH' in s.worker.env));
});

test('no child inherits PATH or anything else from the supervisor: the spec environment is the whole environment', () => {
  const s = childSpecs(plan(), '/m.json');
  for (const c of [s.init, s.worker, s.api]) {
    assert.ok(Object.keys(c.env).every((k) => k.startsWith('LIQSENTRY_')), `${c.name}: ${Object.keys(c.env).join(',')}`);
  }
});

test('--deployment-file is handed to init only (tests); the default run passes no file argument', () => {
  const plain = childSpecs(plan(), '/m.json');
  assert.ok(!plain.init.args.includes('--deployment-file'));
  const custom = childSpecs(plan(), '/m.json', '/some/other.json');
  assert.deepEqual(custom.init.args.slice(-2), ['--deployment-file', '/some/other.json']);
  assert.ok(!custom.worker.args.includes('--deployment-file') && !custom.api.args.includes('--deployment-file'));
});
