/** P7-5 G1: the supervisor keeps API + worker together in one container: a death takes the rest down (non-zero), a stop signal reaches every child. Real child processes (node -e), no network. */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { runStage, supervise, type ChildSpec } from '../../src/hosted/supervisor.ts';

const node = (name: string, code: string, env: Record<string, string> = {}): ChildSpec => ({ name, command: process.execPath, args: ['-e', code], env: { PATH: process.env['PATH'] ?? '', ...env } });
/** stays alive; says it started; on SIGTERM prints and exits 0 */
const SERVICE = `process.on('SIGTERM', () => { console.log('got-sigterm'); process.exit(0); }); setInterval(() => {}, 1000); console.log('up');`;
/** ignores SIGTERM */
const STUBBORN = `process.on('SIGTERM', () => console.log('ignoring-sigterm')); setInterval(() => {}, 1000); console.log('up');`;
const harness = () => {
  const lines: string[] = [];
  const events: Record<string, unknown>[] = [];
  const signals = new EventEmitter() as unknown as NodeJS.Process;
  return { lines, events, signals, sink: (l: string) => void lines.push(l), log: (o: Record<string, unknown>) => void events.push(o) };
};
async function until(f: () => boolean, ms = 10_000): Promise<void> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 20))) if (f()) return;
  throw new Error('condition not reached');
}

test('no children: nothing to supervise, exit 0', async () => {
  const h = harness();
  assert.equal(await supervise({ children: [], log: h.log, sink: h.sink, signals: h.signals }), 0);
});

for (const [label, body] of [['exits with code 3', 'process.exit(3)'], ['exits with code 0 (none of ours is meant to finish)', 'process.exit(0)'], ['crashes', 'throw new Error("boom")']] as const) {
  test(`one child ${label}: the other one is stopped and the supervisor exits NON-ZERO`, async () => {
    const h = harness();
    const code = await supervise({ children: [node('worker', SERVICE), node('api', `console.log('about to go'); setTimeout(() => { ${body} }, 150)`)], log: h.log, sink: h.sink, signals: h.signals, graceMs: 5000 });
    assert.equal(code, 1);
    assert.ok(h.lines.includes('[worker] got-sigterm'), `the survivor was asked to stop: ${h.lines.join(' | ')}`);
    assert.ok(h.events.some((e) => e['event'] === 'child_exit' && e['child'] === 'api'));
    assert.ok(h.events.some((e) => e['event'] === 'child_exit' && e['child'] === 'worker' && e['code'] === 0));
  });
}

test('a stop signal is forwarded to EVERY child and, when they stop cleanly, the supervisor exits 0', async () => {
  const h = harness();
  const done = supervise({ children: [node('worker', SERVICE), node('api', SERVICE)], log: h.log, sink: h.sink, signals: h.signals, graceMs: 5000 });
  await until(() => h.lines.includes('[worker] up') && h.lines.includes('[api] up'));
  h.signals.emit('SIGTERM');
  assert.equal(await done, 0);
  assert.ok(h.lines.includes('[worker] got-sigterm') && h.lines.includes('[api] got-sigterm'));
  assert.ok(h.events.some((e) => e['event'] === 'signal' && e['signal'] === 'SIGTERM'));
});

test('SIGINT is forwarded too; a second signal while stopping is ignored (no double stop)', async () => {
  const h = harness();
  const done = supervise({ children: [node('worker', SERVICE)], log: h.log, sink: h.sink, signals: h.signals, graceMs: 5000 });
  await until(() => h.lines.includes('[worker] up'));
  h.signals.emit('SIGINT');
  h.signals.emit('SIGTERM');
  assert.equal(await done, 0);
  assert.equal(h.events.filter((e) => e['event'] === 'signal').length, 1);
});

test('a child that ignores SIGTERM is killed after graceMs and the supervisor exits non-zero', async () => {
  const h = harness();
  const done = supervise({ children: [node('worker', STUBBORN), node('api', SERVICE)], log: h.log, sink: h.sink, signals: h.signals, graceMs: 400 });
  await until(() => h.lines.includes('[worker] up') && h.lines.includes('[api] up'));
  const t0 = Date.now();
  h.signals.emit('SIGTERM');
  assert.equal(await done, 1);
  assert.ok(Date.now() - t0 >= 350, 'it waited for the grace period');
  assert.ok(h.events.some((e) => e['event'] === 'kill' && e['child'] === 'worker'));
  assert.ok(h.lines.includes('[worker] ignoring-sigterm'));
});

test('every child gets exactly the environment of its spec: another child\'s secret and the supervisor\'s own environment never reach it', async () => {
  const h = harness();
  process.env['P75_SUPERVISOR_ONLY'] = 'leak-me';
  const probe = (other: string) => `process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000); console.log(JSON.stringify(Object.keys(process.env).filter((k) => k.startsWith('P75_')).sort())); console.log(String(process.env.${other}))`;
  try {
    const done = supervise({ children: [node('worker', probe('P75_READER'), { P75_WRITER: 'writer-secret' }), node('api', probe('P75_WRITER'), { P75_READER: 'reader-secret' })], log: h.log, sink: h.sink, signals: h.signals, graceMs: 2000 });
    await until(() => h.lines.includes('[worker] undefined') && h.lines.includes('[api] undefined'));
    h.signals.emit('SIGTERM');
    assert.equal(await done, 0);
    assert.ok(h.lines.includes('[worker] ["P75_WRITER"]'), h.lines.join(' | '));
    assert.ok(h.lines.includes('[api] ["P75_READER"]'));
    assert.ok(h.lines.includes('[worker] undefined') && h.lines.includes('[api] undefined'), 'neither sees the other\'s variable');
    assert.ok(!h.lines.join('\n').includes('leak-me'));
  } finally {
    delete process.env['P75_SUPERVISOR_ONLY'];
  }
});

test('output is forwarded line by line with the child name, stdout and stderr, including a last line without newline; the log never holds the environment', async () => {
  const h = harness();
  await supervise({ children: [node('api', `console.log('one'); console.error('two'); process.stdout.write('three-no-newline')`, { P75_SECRET: 'must-not-be-logged' })], log: h.log, sink: h.sink, signals: h.signals });
  assert.deepEqual([...h.lines].sort(), ['[api] one', '[api] three-no-newline', '[api] two']);
  assert.ok(!JSON.stringify(h.events).includes('must-not-be-logged'));
  assert.ok(!JSON.stringify(h.events).includes('P75_SECRET'));
});

test('a command that cannot be started counts as a failure (exit non-zero) and the other child is stopped', async () => {
  const h = harness();
  const code = await supervise({ children: [node('worker', SERVICE), { name: 'api', command: '/nonexistent/binary', args: [], env: {} }], log: h.log, sink: h.sink, signals: h.signals, graceMs: 3000 });
  assert.equal(code, 1);
  assert.ok(h.events.some((e) => e['event'] === 'child_exit' && e['child'] === 'api'));
  assert.ok(h.events.some((e) => e['event'] === 'child_exit' && e['child'] === 'worker'), 'the worker did not outlive the failure');
});

test('runStage: the exit code is the child\'s; output is prefixed; not interrupted', async () => {
  const h = harness();
  assert.deepEqual(await runStage(node('init', `console.log('ready')`), { log: h.log, sink: h.sink, signals: h.signals }), { code: 0, interrupted: false });
  assert.deepEqual(await runStage(node('init', `process.exit(2)`), { log: h.log, sink: h.sink, signals: h.signals }), { code: 2, interrupted: false });
  assert.deepEqual(await runStage(node('init', `process.exit(3)`), { log: h.log, sink: h.sink, signals: h.signals }), { code: 3, interrupted: false });
  assert.ok(h.lines.includes('[init] ready'));
});

test('runStage: a stop signal reaches the stage, is reported as interrupted, and a stubborn stage is killed after graceMs', async () => {
  const h = harness();
  const polite = runStage(node('init', SERVICE), { log: h.log, sink: h.sink, signals: h.signals });
  await until(() => h.lines.includes('[init] up'));
  h.signals.emit('SIGTERM');
  assert.deepEqual(await polite, { code: 0, interrupted: true });
  const h2 = harness();
  const stubborn = runStage(node('init', STUBBORN), { log: h2.log, sink: h2.sink, signals: h2.signals, graceMs: 300 });
  await until(() => h2.lines.includes('[init] up'));
  h2.signals.emit('SIGINT');
  const r = await stubborn;
  assert.equal(r.interrupted, true);
  assert.notEqual(r.code, 0, 'killed, not a success');
});

test('the signal handlers are removed when the supervisor is done (no listener leak in a long-lived process)', async () => {
  const h = harness();
  await supervise({ children: [node('api', `process.exit(0)`)], log: h.log, sink: h.sink, signals: h.signals });
  assert.equal((h.signals as unknown as EventEmitter).listenerCount('SIGTERM'), 0);
  assert.equal((h.signals as unknown as EventEmitter).listenerCount('SIGINT'), 0);
  await runStage(node('init', `process.exit(0)`), { log: h.log, sink: h.sink, signals: h.signals });
  assert.equal((h.signals as unknown as EventEmitter).listenerCount('SIGTERM'), 0);
});
