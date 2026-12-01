/** P6 G6: Lab CLI failure modes that need no Anvil: bad arguments, no Anvil binary, evidence output inside the repo. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { exitCodeFor } from '../../lab/cli.ts';
import type { Evidence } from '../../lab/evidence.ts';

const CLI = resolve(import.meta.dirname, '../../lab/cli.ts');
const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, timeout: 60_000 });

test('exit code: all PASS -> 0, any FAIL -> 1', () => {
  assert.equal(exitCodeFor({ summary: { total: 11, pass: 11, fail: 0, verdict: 'PASS' } } as Evidence), 0);
  assert.equal(exitCodeFor({ summary: { total: 11, pass: 10, fail: 1, verdict: 'FAIL' } } as Evidence), 1);
});

test('an unknown scenario id or a bad argument is exit 2 and starts nothing', () => {
  for (const args of [['--only', 'L99'], ['--nope'], ['--from-port', 'abc']]) {
    const r = run(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /could not run/);
  }
});

test('evidence output inside the repo but not git-ignored is refused (exit 2), and nothing is written', () => {
  const dir = resolve(import.meta.dirname, '../../lab-evidence-not-ignored');
  const r = run(['--only', 'L02', '--out', dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not git-ignored/);
  assert.equal(existsSync(dir), false);
});

test('no Anvil in PATH: exit 2 with a clear message, no evidence file', () => {
  const out = mkdtempSync(join(tmpdir(), 'p6-lab-noanvil-'));
  const r = run(['--only', 'L02', '--out', out, '--from-port', '19990'], { PATH: '/nonexistent' });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /could not run/);
  assert.equal(existsSync(join(out, 'latest.json')), false);
});
