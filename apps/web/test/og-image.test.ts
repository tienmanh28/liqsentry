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

/** P7-6c-2c (Owner decision): the card is in English, same layout; exactly these four visible strings */
const CARD_TEXT = {
  kicker: 'Uniswap v4 · TradeGuard hook',
  name: 'LiqSentry',
  // P7-6c-2d (Owner decision): one word shorter ("the price" -> "price") so the line fits in one row; the full sentence (1024 px in DejaVu Sans at 36px)
  // is wider than the card's text box (972 px), so no max-width could stop "oracle." from wrapping alone
  line: 'Blocks swaps that push price too far from the oracle.',
  note: 'Sepolia testnet · mock tokens · not audited',
} as const;

/** the visible text of the card page: the text nodes of <body>, in order */
const visibleText = (html: string): string[] =>
  (html.split('<body>')[1] ?? '').replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.trim()).filter((x) => x !== '');

test('og image page: exactly the four English strings (kicker, name, line, warning pill), in that order', () => {
  const html = ogHtml();
  assert.deepEqual(visibleText(html), [CARD_TEXT.kicker, CARD_TEXT.name, CARD_TEXT.line, CARD_TEXT.note]);
  assert.match(html, new RegExp(`<div class="note">${CARD_TEXT.note}</div>`), 'the warning stays in the amber pill');
  assert.match(html, new RegExp(`<h1>${CARD_TEXT.name}</h1>`));
});

test('og image page: no Vietnamese text left on the card, no forbidden claim, no real name, nothing fetched from the network', () => {
  const html = ogHtml();
  for (const t of visibleText(html)) assert.doesNotMatch(t, /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]|token giả|chưa audit/i, t);
  // the pill says "not audited" on purpose (a negation); the build-time FORBIDDEN_META check is for claims, so it runs on everything but that exact phrase
  assert.doesNotMatch(html.replace(CARD_TEXT.note, ''), FORBIDDEN_META);
  assert.doesNotMatch(html, /safety-first|secure|MEV-proof/i);
  assert.doesNotMatch(html, /Tien|Manh|Tiến|Mạnh/);
  assert.doesNotMatch(html, /https?:\/\/|<script|<img|<link|url\(/i, 'a self-contained page: no external font, image or script');
});

test('og image page: same layout as before (P7-6c-2): sizes, palette and fonts unchanged', () => {
  const html = ogHtml();
  for (const css of ['font-size: 28px', 'font-size: 112px', 'font-size: 36px', 'font-size: 26px', 'max-width: 960px', 'inset: 40px', 'padding: 64px 72px', '#0b0e14', '#121722', '#5eead4', '#fbbf24', "font-family: Inter, 'DejaVu Sans', 'Liberation Sans', sans-serif"]) {
    assert.ok(html.includes(css), css);
  }
});

/**
 * P7-6c-2d: the description line renders as ONE row (no "oracle." left alone on a second row). Rendered with Playwright's Chromium (devDependency, installed
 * by script/ci/bootstrap.sh before the unit tests), in the page's own font stack and with each fallback font forced: DejaVu Sans is the widest of the three
 * (the one this machine and Ubuntu runners use, since Inter is usually not installed); a missing font falls back to Chromium's default, which is narrower.
 */
test('og image page: the description line renders in one row, in the page font and in each fallback font', async () => {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: OG_WIDTH, height: OG_HEIGHT }, deviceScaleFactor: 1 });
    await page.route('**/*', (r) => r.abort());
    await page.setContent(ogHtml(), { waitUntil: 'load' });
    for (const family of ['', 'Inter', "'DejaVu Sans'", "'Liberation Sans'"]) {
      const rows = await page.evaluate((f) => {
        const el = document.querySelector('.line') as HTMLElement;
        el.style.fontFamily = f;
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      }, family);
      assert.equal(rows, 1, `the line wraps into ${rows} rows with font-family '${family || 'page stack'}'`);
    }
  } finally {
    await browser.close();
  }
});
