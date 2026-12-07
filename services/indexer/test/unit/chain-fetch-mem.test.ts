/**
 * P7-6a A6 (F1): crossCheck must not keep the receipts of the blocks it has already checked. The hosted worker runs with a 96 MB
 * old space (src/hosted/specs.ts) and maxRange 500: one block's receipts are 100-400 KB of JSON, so keeping them all until the end of
 * the batch is an out-of-memory crash (exit 134), a crash loop with no checkpoint progress. Peak memory has to follow the number of
 * requests in flight (8), not the number of blocks of the batch. The limits are written out here, not read from the code.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const CHILD = join(import.meta.dirname, 'chain-fetch-mem.child.ts');
/** the worker's flags (src/hosted/specs.ts), written out */
const FLAGS = ['--max-old-space-size=96', '--max-semi-space-size=2'];
/** below the 96 MB limit and above what 8 answers in flight need (measured 32 and 49 MB); a retained 500-block batch is >> this */
const PEAK_MB_MAX = 70;

function run(blocks: number, kb: number) {
  const r = spawnSync(process.execPath, [...FLAGS, CHILD, String(blocks), String(kb)], { encoding: 'utf8', timeout: 60_000, env: { PATH: process.env['PATH'] ?? '' } });
  const last = r.stdout.trim().split('\n').pop() ?? '';
  return { status: r.status, signal: r.signal, stderr: r.stderr.slice(0, 300), out: r.status === 0 ? (JSON.parse(last) as { peakHeapMB: number; maxInFlight: number }) : undefined };
}

for (const [blocks, kb] of [[500, 100], [150, 400]] as const) {
  test(`${blocks} blocks x ${kb} KB of receipts under a 96 MB heap: exit 0, peak heap < ${PEAK_MB_MAX} MB, at most 8 requests in flight`, () => {
    const r = run(blocks, kb);
    assert.ok(r.out !== undefined, `child did not exit 0 (status ${String(r.status)}, signal ${String(r.signal)}): ${r.stderr}`);
    console.log(`# ${blocks} x ${kb} KB: peakHeapMB=${r.out.peakHeapMB} maxInFlight=${r.out.maxInFlight}`);
    assert.ok(r.out.peakHeapMB < PEAK_MB_MAX, `peak heap ${r.out.peakHeapMB} MB`);
    assert.ok(r.out.maxInFlight <= 8 && r.out.maxInFlight >= 2, `maxInFlight ${r.out.maxInFlight}`);
  });
}
