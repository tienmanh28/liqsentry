import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { amountText } from '../src/features/activity/model.ts';
import { fmt } from '../src/lib/format.ts';

/**
 * P7-6c-4 G3: a tiny non-zero amount reads the SAME way on every page: "< 0.000001" (with a space; "> -0.000001" if negative), as fmt writes it.
 * /activity used its own "<0.000001 SYM" (no space) until P7-6c-4; this test stops the two forms from living side by side again.
 */
const WETH = { symbol: 'WETH', decimals: 18 };
const USDC = { symbol: 'mUSDC', decimals: 6 };
const SRC = join(import.meta.dirname, '..', 'src');

test('/activity tiny amounts are exactly fmt\'s text plus the symbol (positive and negative)', () => {
  for (const raw of [1n, 999_999_999_999n, 95_954_606_205n]) {
    assert.equal(amountText(raw.toString(), WETH).text, `${fmt(raw, 18)} WETH`);
    assert.equal(amountText((-raw).toString(), WETH).text, `${fmt(-raw, 18)} WETH`);
  }
  assert.equal(amountText('1', WETH).text, '< 0.000001 WETH');
  assert.equal(amountText('-1', WETH).text, '> -0.000001 WETH');
  // not tiny: unchanged
  assert.equal(amountText('1', USDC).text, '0.000001 mUSDC');
  assert.equal(amountText('0', WETH).text, '0 WETH');
});

test('the no-space form ("<0.000001", ">-0.000001") is produced nowhere: not by fmt, not by /activity', () => {
  const noSpace = /(^|[^\s])[<>]-?0\.|[<>]-0\./; // "<0." or ">-0." (the old /activity form)
  for (const d of [18, 8, 6]) for (const max of [2, 6, 8]) for (const v of [1n, -1n]) {
    const s = fmt(v, d, max);
    if (s.startsWith('<') || s.startsWith('>')) assert.doesNotMatch(s, noSpace, `fmt(${v}, ${d}, ${max}) = ${s}`);
  }
  for (const v of ['1', '-1', '123', '-123']) assert.doesNotMatch(amountText(v, WETH).text, noSpace);
});

test('no source file under src/ spells a tiny amount without the space (string or template literal "<0.", ">-0.", or a `>-` / `<` prefix glued to 0.)', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(n)) files.push(p);
    }
  };
  walk(SRC);
  assert.ok(files.length > 50, `scanned ${files.length} files`);
  const bad: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    text.split('\n').forEach((line, i) => {
      // literal "<0.000…" / ">-0.000…", or the old template `${neg ? '>-' : '<'}0.`
      if (/['"`][<>]-?0\.0/.test(line) || /'>-'\s*:\s*'<'\s*\}0\./.test(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, []);
});
