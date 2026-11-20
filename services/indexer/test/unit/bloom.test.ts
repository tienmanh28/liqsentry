/** P6 G3-C: logsBloom membership (used to decide which blocks need a receipts cross-check against omitted logs). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keccak256, type Hex } from 'viem';
import { bloomMayContain } from '../../src/ingest/bloom.ts';

/** Independent formulation: one 2048-bit integer, bit i set with a shift, serialised big-endian. */
function bloomOf(items: Hex[]): Hex {
  let n = 0n;
  for (const it of items) {
    const h = keccak256(it).slice(2);
    for (const k of [0, 4, 8]) n |= 1n << BigInt(Number.parseInt(h.slice(k, k + 4), 16) % 2048);
  }
  return `0x${n.toString(16).padStart(512, '0')}`;
}
const ADDR = '0x00000000000000000000000000000000000000aa';
const OTHER = '0x00000000000000000000000000000000000000bb';
const TOPIC = `0x${'11'.repeat(32)}` as Hex;

test('an item that was added is reported as possibly present (no false negatives)', () => {
  const b = bloomOf([ADDR, TOPIC]);
  assert.equal(bloomMayContain(b, ADDR), true);
  assert.equal(bloomMayContain(b, TOPIC), true);
  for (let i = 0; i < 40; i++) {
    const x = `0x${i.toString(16).padStart(40, '0')}` as Hex;
    assert.equal(bloomMayContain(bloomOf([x]), x), true, x);
  }
});

test('an empty bloom contains nothing; a bloom without the item says no', () => {
  assert.equal(bloomMayContain(`0x${'0'.repeat(512)}`, ADDR), false);
  assert.equal(bloomMayContain(bloomOf([ADDR]), OTHER), false);
});

test('case-insensitive hex, and a malformed bloom is an error (never "no logs")', () => {
  const b = bloomOf([ADDR]);
  assert.equal(bloomMayContain(b.toUpperCase().replace('0X', '0x') as Hex, ADDR.toUpperCase().replace('0X', '0x') as Hex), true);
  assert.throws(() => bloomMayContain('0x00', ADDR), /logsBloom/);
  assert.throws(() => bloomMayContain(`0x${'0'.repeat(510)}`, ADDR), /logsBloom/);
});

test('all three probes must be set: a bloom holding only one or two of them says no', () => {
  const h = keccak256(ADDR).slice(2);
  const bit = (k: number) => Number.parseInt(h.slice(k, k + 4), 16) % 2048;
  const hex = (bits: number[]) => `0x${bits.reduce((n, b) => n | (1n << BigInt(b)), 0n).toString(16).padStart(512, '0')}`;
  assert.equal(bloomMayContain(hex([bit(0), bit(4), bit(8)]), ADDR), true);
  for (const missing of [0, 4, 8]) {
    assert.equal(bloomMayContain(hex([0, 4, 8].filter((k) => k !== missing).map(bit)), ADDR), false, `probe at ${missing} missing`);
  }
});
