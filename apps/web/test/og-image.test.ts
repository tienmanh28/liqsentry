import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { OG_HEIGHT, OG_WIDTH, ogHtml } from '../scripts/og-image.ts';
import { FORBIDDEN_META } from '../scripts/hosted-build.ts';

/** P7-6c-2 G3: public/og.png, the link-preview image (made by scripts/og-image.ts, committed). Vite copies public/ into dist/ as is. */
const OG = join(import.meta.dirname, '..', 'public', 'og.png');

/** width and height from the IHDR chunk of a PNG (bytes 16..24), after checking the signature */
function pngSize(buf: Buffer): { width: number; height: number } {
  assert.ok(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'a PNG signature');
  assert.equal(buf.subarray(12, 16).toString('latin1'), 'IHDR');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('og.png: committed in public/, a real PNG of exactly 1200x630, under 300 kB', () => {
  assert.ok(existsSync(OG), 'apps/web/public/og.png exists (run: cd apps/web && node scripts/og-image.ts)');
  assert.deepEqual(pngSize(readFileSync(OG)), { width: 1200, height: 630 });
  assert.equal(OG_WIDTH, 1200);
  assert.equal(OG_HEIGHT, 630);
  assert.ok(statSync(OG).size < 300 * 1024, `og.png is ${statSync(OG).size} bytes`);
});

test('og image page: the name, one short line, the small honest line; no forbidden claim, no real name, nothing fetched from the network', () => {
  const html = ogHtml();
  assert.match(html, />LiqSentry</);
  assert.match(html, /Sepolia testnet · token giả · chưa audit/);
  assert.match(html, /TradeGuard/);
  assert.doesNotMatch(html, FORBIDDEN_META);
  assert.doesNotMatch(html, /Tien|Manh|Tiến|Mạnh/);
  assert.doesNotMatch(html, /https?:\/\/|<script|<img|<link|url\(/i, 'a self-contained page: no external font, image or script');
});
