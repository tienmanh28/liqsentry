/**
 * FB-2 item 8: the Anvil harness must not write forge's broadcast output into the repo. Each node
 * gets its own temporary broadcast directory outside the repo, the harness reads run-latest.json
 * from there, and the directory is gone once the node's Anvil process has exited.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, relative, isAbsolute } from 'node:path';
import { ROOT, deployStack, startNode } from './anvil-harness.ts';

const REPO_RUN = join(ROOT, 'broadcast', 'P302LocalLp.s.sol', '31337', 'run-latest.json');
/** what the repo file looks like now (absent, or its mtime + content), to prove nobody rewrote it */
const snap = (): string => (existsSync(REPO_RUN) ? `${statSync(REPO_RUN).mtimeMs}:${readFileSync(REPO_RUN, 'utf8')}` : 'absent');

test('deployStack writes forge broadcast output to a temporary per-node directory, never to <repo>/broadcast/', { timeout: 300_000 }, async () => {
  const before = snap();
  const node = await startNode(8955);
  let dir: string | undefined;
  try {
    const d = deployStack(node).deployment;
    assert.equal(snap(), before, '<repo>/broadcast/P302LocalLp.s.sol/31337/run-latest.json was written by the harness');

    dir = (node as unknown as Record<string, unknown>)['broadcastDir'] as string | undefined;
    assert.equal(typeof dir, 'string', 'node.broadcastDir');
    const rel = relative(ROOT, dir as string);
    assert.ok(rel.startsWith('..') || isAbsolute(rel), `broadcast dir ${String(dir)} must be outside the repo`);
    const run = JSON.parse(readFileSync(join(dir as string, 'P302LocalLp.s.sol', '31337', 'run-latest.json'), 'utf8')) as {
      transactions: { contractAddress: string | null }[];
    };
    assert.equal(run.transactions[0]?.contractAddress?.toLowerCase(), d.poolManager.toLowerCase(), 'the harness read this node\'s own run');
  } finally {
    const exited = new Promise((r) => node.anvil.once('exit', r));
    node.anvil.kill();
    await exited;
  }
  assert.equal(existsSync(dir as string), false, 'temporary broadcast dir removed when Anvil exited');
});
