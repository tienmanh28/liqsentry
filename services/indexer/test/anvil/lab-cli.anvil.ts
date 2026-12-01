/** P6 G6: the Lab CLI as a real process: foreign port busy is left alone, evidence is written, exit code follows the verdict. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer, connect, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { main } from '../../lab/cli.ts';
import { validateEvidence, type Evidence } from '../../lab/evidence.ts';
import type { Scenario } from '../../lab/kit.ts';

const CLI = resolve(import.meta.dirname, '../../lab/cli.ts');
const listen = (port: number): Promise<Server> => new Promise((ok, bad) => { const s = createServer((c) => c.end()); s.once('error', bad); s.listen(port, '127.0.0.1', () => ok(s)); });
const reach = (port: number): Promise<boolean> => new Promise((ok) => { const c = connect(port, '127.0.0.1', () => (c.destroy(), ok(true))); c.once('error', () => ok(false)); });
const exec = (args: string[]): Promise<{ code: number | null; out: string }> => new Promise((ok) => {
  const p = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d: Buffer) => (out += d.toString()));
  p.stderr.on('data', (d: Buffer) => (out += d.toString()));
  p.on('close', (code) => ok({ code, out }));
});

test('a foreign process on the first port is left untouched; the Lab takes the next free port; PASS -> exit 0; evidence valid and without 64-hex', async () => {
  const port = 19900;
  const foreign = await listen(port);
  try {
    const out = mkdtempSync(join(tmpdir(), 'p6-lab-cli-'));
    const r = await exec(['--only', 'L02,L05', '--out', out, '--from-port', String(port)]);
    assert.equal(r.code, 0, r.out);
    assert.equal(await reach(port), true, 'foreign listener must still be there');
    const ev = JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8')) as Evidence;
    assert.deepEqual(validateEvidence(ev), []);
    assert.deepEqual(ev.scenarios.map((s) => s.id), ['L02', 'L05']);
    assert.notEqual(new URL(ev.meta.rpc).port, String(port));
    assert.ok(!/[0-9a-fA-F]{64}/.test(readFileSync(join(out, 'latest.json'), 'utf8')));
    assert.ok(existsSync(join(out, 'latest.json')));
  } finally {
    foreign.close();
  }
});

test('a scenario that FAILS makes the CLI exit 1, prints expected and actual, writes the FAIL to the evidence, and stops its Anvil', async () => {
  const out = mkdtempSync(join(tmpdir(), 'p6-lab-fail-'));
  const bad: Scenario = {
    id: 'L98', title: 'planted failure', refs: [], description: 'expects the impossible', limits: [],
    async run(w, r) {
      r.check('a swap that must revert', 'reverted', (await w.swap('trader', 'WETH', 10n ** 15n)).status);
    },
  };
  const lines: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void lines.push(a.join(' '));
  let code: number;
  try {
    code = await main(['--out', out, '--from-port', '19910'], [bad]);
  } finally {
    console.log = log;
  }
  assert.equal(code, 1);
  const text = lines.join('\n');
  assert.match(text, /0\/1 scenarios PASS/);
  assert.match(text, /FAIL {2}L98/);
  assert.match(text, /expected "reverted", actual "success"/);
  const ev = JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8')) as Evidence;
  assert.equal(ev.summary.verdict, 'FAIL');
  assert.equal(ev.scenarios[0]?.verdict, 'FAIL');
  assert.deepEqual(validateEvidence(ev), []);
  // stop() sends SIGTERM and returns: allow the node up to 5 s to exit; a node that never exits still fails the test
  let up = true;
  for (let i = 0; i < 50 && up; i++) {
    up = await reach(19910);
    if (up) await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.equal(up, false, 'the Lab must stop the Anvil it started');
});
