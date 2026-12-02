/** P7-3a (S2): the pure statistics behind scripts/measure-oracle.ts, on synthetic rounds (no network). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseArgs, scrub } from '../../scripts/measure-oracle.ts';
import {
  aggregatorRoundOf,
  buildReport,
  formatAnswer,
  gapsSeconds,
  jumpsBps,
  percentileSorted,
  phaseOf,
  planRoundIds,
  renderFeedMarkdown,
  summarizeGaps,
  summarizeJumps,
  summarizeMoves,
  windowMovesBps,
  timeShareAbove,
  type Round,
} from '../../scripts/oracle-stats.ts';

const PHASE1 = 1n << 64n;
const mk = (agg: bigint, answer: bigint, updatedAt: number, phase = PHASE1): Round => ({ roundId: phase | agg, answer, updatedAt });

test('percentile is nearest-rank: no interpolation, empty sample is undefined', () => {
  const s = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentileSorted(s, 50), 50);
  assert.equal(percentileSorted(s, 95), 95);
  assert.equal(percentileSorted(s, 99), 99);
  assert.equal(percentileSorted(s, 100), 100);
  assert.equal(percentileSorted(s, 0), 1);
  assert.equal(percentileSorted([7], 99), 7);
  assert.equal(percentileSorted([], 50), undefined);
  assert.throws(() => percentileSorted(s, 101), RangeError);
});

test('planRoundIds: newest first, n rounds, never leaves the phase', () => {
  const latest = PHASE1 | 5n;
  assert.deepEqual(planRoundIds(latest, 3), [PHASE1 | 5n, PHASE1 | 4n, PHASE1 | 3n]);
  // asks for more than the phase holds: stops at aggregator round 1 (0 is the boundary)
  assert.deepEqual(planRoundIds(latest, 10), [5n, 4n, 3n, 2n, 1n].map((a) => PHASE1 | a));
  assert.deepEqual(planRoundIds(PHASE1 | 1n, 5), [PHASE1 | 1n]);
  assert.throws(() => planRoundIds(latest, 0), RangeError);
  assert.equal(phaseOf(PHASE1 | 9n), 1n);
  assert.equal(aggregatorRoundOf((3n << 64n) | 77n), 77n);
});

test('gaps: median / p95 / max and the strict > 1x and > 2x shares (exactly 1x or 2x does not count)', () => {
  const H = 3600;
  const rounds = [mk(1n, 1n, 0), mk(2n, 1n, 3600), mk(3n, 1n, 7200), mk(4n, 1n, 14400), mk(5n, 1n, 25200)];
  const gaps = gapsSeconds(rounds);
  assert.deepEqual(gaps, [3600, 3600, 7200, 10800]);
  const g = summarizeGaps(gaps, H);
  assert.equal(g.count, 4);
  assert.equal(g.median, 3600);
  assert.equal(g.p95, 10800);
  assert.equal(g.max, 10800);
  assert.equal(g.shareAbove1x, 0.5); // 7200 and 10800 (3600 is not > 3600)
  assert.equal(g.shareAbove2x, 0.25); // only 10800 (7200 is not > 7200)
  assert.equal(g.timeAbove1x, (3600 + 7200) / 25200);
  assert.equal(g.timeAbove2x, 3600 / 25200);
  assert.equal(g.negativeGaps, 0);
});

test('gaps: a backwards updatedAt is counted, not hidden; empty input is safe', () => {
  const g = summarizeGaps(gapsSeconds([mk(1n, 1n, 100), mk(2n, 1n, 50)]), 3600);
  assert.equal(g.negativeGaps, 1);
  const e = summarizeGaps([], 3600);
  assert.equal(e.count, 0);
  assert.equal(e.median, undefined);
  assert.equal(e.shareAbove1x, 0);
  assert.equal(timeShareAbove([], 10), 0);
  assert.throws(() => summarizeGaps([1], 0), RangeError);
});

test('jumps in bps are exact for round numbers and use the PREVIOUS answer as the base', () => {
  const rounds = [mk(1n, 100_000_000_000n, 0), mk(2n, 100_500_000_000n, 1), mk(3n, 99_495_000_000n, 2)];
  const { jumps, invalid } = jumpsBps(rounds);
  assert.equal(invalid, 0);
  assert.equal(jumps[0], 50); // +0.5 %
  assert.equal(jumps[1], 100); // 1.005e9 below 100.5e9 is exactly -1.00 %
});

test('jumps: answers <= 0 are skipped and counted as invalid', () => {
  const { jumps, invalid } = jumpsBps([mk(1n, 10n, 0), mk(2n, 0n, 1), mk(3n, 10n, 2), mk(4n, -5n, 3)]);
  assert.deepEqual(jumps, []);
  assert.equal(invalid, 3);
});

test('jump summary: strict thresholds, the M grid and the 50 bps tier boundary', () => {
  const j = summarizeJumps([0, 10, 50, 50.000001, 100, 150, 199.99, 200, 200.5, 600], 0);
  assert.equal(j.count, 10);
  assert.equal(j.max, 600);
  assert.equal(j.p50, 100);
  const by = new Map(j.shareAboveM.map((e) => [e.m, e]));
  assert.equal(by.get(50)!.count, 7); // 50 itself is not > 50
  assert.equal(by.get(200)!.count, 2); // 200 itself is not > 200
  assert.equal(by.get(500)!.count, 1);
  assert.equal(j.shareAbove50, 0.7);
  assert.deepEqual(j.shareAboveM.map((e) => e.m), [50, 100, 150, 200, 300, 500]);
});

test('24 h window drift: compares with the latest round that is at least a window older, never a newer one', () => {
  const rounds = [
    mk(1n, 100_000_000_000n, 0),
    mk(2n, 101_000_000_000n, 43_200), // nothing is 24 h older yet: skipped
    mk(3n, 102_000_000_000n, 86_400), // base = round 1 (exactly 24 h older counts): +2.00 % = 200 bps
    mk(4n, 99_000_000_000n, 90_000), // cutoff 3600: round 2 (43200) is newer than the cutoff, base stays round 1: -1.00 % = 100 bps
    mk(5n, 111_100_000_000n, 140_000), // cutoff 53600: base = round 2 (101e9): +10.00 % = 1000 bps
  ];
  assert.deepEqual(windowMovesBps(rounds, 86_400), [200, 100, 1000]);
  const s = summarizeMoves([200, 100, 1000], 86_400);
  assert.equal(s.count, 3);
  assert.equal(s.max, 1000);
  assert.equal(s.p50, 200);
  assert.equal(s.shareAbove200, 1 / 3); // 200 itself is not > 200
  assert.deepEqual(windowMovesBps([], 86_400), []);
  assert.deepEqual(windowMovesBps([mk(1n, 0n, 0), mk(2n, 5n, 90_000)], 86_400), []); // base answer 0: skipped
  assert.throws(() => windowMovesBps(rounds, 0), RangeError);
});

test('formatAnswer prints 4 decimals of an 8-decimal answer', () => {
  assert.equal(formatAnswer(166585097818n, 8), '1665.8509');
  assert.equal(formatAnswer(5n, 8), '0.0000');
});

test('markdown: summary tables plus exactly 10 newest and 10 oldest rows, never the whole list', () => {
  const rounds: Round[] = [];
  for (let i = 1; i <= 500; i++) rounds.push(mk(BigInt(i), 100_000_000_000n + BigInt(i) * 1_000_000n, i * 3600));
  const r = buildReport({ label: 't', chainId: 11155111, decimals: 8, heartbeat: 3600, phaseId: 1n, requestedRounds: 500, rounds });
  const md = renderFeedMarkdown(r);
  const rows = md.split('\n').filter((l) => /^\| \d+ \| \d{4}-/.test(l));
  assert.equal(rows.length, 20);
  assert.ok(md.includes('10 round mới nhất'));
  assert.ok(md.includes('cửa sổ 24 giờ'));
  assert.ok(md.includes('| 500 |'), 'newest round listed');
  assert.ok(md.includes('| 491 |') && !md.includes('| 490 |'), 'newest block ends at the 10th newest');
  assert.ok(md.includes('| 1 |') && md.includes('| 10 |') && !md.includes('| 11 |'), 'oldest block is rounds 1..10');
  assert.ok(!/https?:/.test(md), 'no URL in the output');
  // a sample shorter than 10 does not duplicate or crash
  const small = buildReport({ label: 't', chainId: 1, decimals: 8, heartbeat: 3600, phaseId: 1n, requestedRounds: 3, rounds: rounds.slice(0, 3) });
  assert.equal(renderFeedMarkdown(small).split('\n').filter((l) => /^\| \d+ \| \d{4}-/.test(l)).length, 6);
});

test('report notes an early stop and carries the counts', () => {
  const rounds = [mk(1n, 1n, 0), mk(2n, 1n, 10)];
  const r = buildReport({ label: 't', chainId: 1, decimals: 8, heartbeat: 3600, phaseId: 1n, requestedRounds: 2000, rounds, stoppedBecause: 'reached the start of the phase' });
  assert.equal(r.fetchedRounds, 2);
  assert.ok(renderFeedMarkdown(r).includes('Dừng sớm: reached the start of the phase'));
});

test('scrub removes the RPC URL (with a key in the path) and every other URL from an error text', () => {
  const url = 'https://rpc.example.test/v2/SECRETKEY123';
  const msg = `HTTP request failed.\nURL: ${url}\nsee https://docs.example.test/x?y=1 for details`;
  const out = scrub(msg, url);
  assert.ok(!out.includes('SECRETKEY123'));
  assert.ok(!out.includes('rpc.example.test'));
  assert.ok(!out.includes('docs.example.test'));
  assert.equal(scrub('no url here', url), 'no url here');
});

test('CLI arguments: defaults, validation and no unknown options', () => {
  const feed = '0x' + 'ab'.repeat(20);
  const a = parseArgs(['--network', 'sepolia', '--feed', feed]);
  assert.equal(a.rounds, 2000);
  assert.equal(a.heartbeat, 3600);
  assert.equal(a.expectDecimals, 8);
  assert.throws(() => parseArgs(['--network', 'goerli', '--feed', feed]), /--network/);
  assert.throws(() => parseArgs(['--network', 'sepolia', '--feed', '0x1234']), /--feed/);
  assert.throws(() => parseArgs(['--network', 'sepolia', '--feed', feed, '--rounds', '1']), /--rounds/);
  assert.throws(() => parseArgs(['--network', 'sepolia', '--feed', feed, '--url', 'x']), /unknown option/);
  assert.throws(() => parseArgs(['--network', 'sepolia', '--feed']), /missing value/);
});
