/**
 * The link-preview image of the hosted site (P7-6c-2): apps/web/public/og.png, 1200x630, named by og:image / twitter:image (scripts/hosted-build.ts).
 * A static card, NOT a screenshot of the app (the SHOWCASE stage replaces it with a real one): the name, one short line, and the small honest line
 * "Sepolia testnet · mock tokens · not audited" (in English since P7-6c-2c, like the og:/twitter: text), in the web app's colours (src/styles.css :root) and font stack.
 *
 *   cd apps/web && node scripts/og-image.ts            # writes public/og.png (overwrites it; run again any time)
 *
 * It uses the Chromium that Playwright already installs for the e2e tests (devDependency, no new package). The page is built here as one self-contained
 * string: no network, no external font or image. Text is drawn with the fonts of the machine that runs it (Inter if installed, else DejaVu Sans, which
 * covers Vietnamese), so two machines may give slightly different bytes; test/og-image.test.ts checks the size and the dimensions, not the pixels.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_FILE = join(import.meta.dirname, '..', 'public', 'og.png');

/** the web app's palette (src/styles.css :root) */
const C = { bg: '#0b0e14', panel: '#121722', line: '#242c3d', text: '#e6e9ef', muted: '#8c95a8', accent: '#5eead4', warn: '#fbbf24' } as const;

/** the card, as one self-contained HTML page */
export function ogHtml(): string {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; overflow: hidden; }
  body { background: ${C.bg}; color: ${C.text}; font-family: Inter, 'DejaVu Sans', 'Liberation Sans', sans-serif; }
  .card { position: absolute; inset: 40px; border: 2px solid ${C.line}; border-radius: 24px; background: ${C.panel}; padding: 64px 72px; display: flex; flex-direction: column; }
  .bar { position: absolute; left: 0; top: 64px; width: 8px; height: 150px; border-radius: 0 6px 6px 0; background: ${C.accent}; }
  .kicker { color: ${C.accent}; font-size: 28px; font-weight: 600; letter-spacing: 0.04em; }
  h1 { margin-top: 16px; font-size: 112px; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
  .line { margin-top: 36px; color: ${C.text}; font-size: 36px; line-height: 1.35; max-width: 960px; }
  .note { margin-top: auto; align-self: flex-start; color: ${C.warn}; border: 2px solid ${C.warn}; border-radius: 999px; padding: 10px 26px; font-size: 26px; font-weight: 600; }
</style>
</head>
<body>
<div class="card">
  <div class="bar"></div>
  <div class="kicker">Uniswap v4 · TradeGuard hook</div>
  <h1>LiqSentry</h1>
  <p class="line">Blocks swaps that push the price too far from the oracle.</p>
  <div class="note">Sepolia testnet · mock tokens · not audited</div>
</div>
</body>
</html>
`;
}

/** renders the card with Playwright's Chromium and writes it to `out` (overwrites) */
export async function renderOgImage(out: string = OG_FILE): Promise<void> {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: OG_WIDTH, height: OG_HEIGHT }, deviceScaleFactor: 1 });
    await page.route('**/*', (r) => r.abort()); // self-contained: nothing may be fetched
    await page.setContent(ogHtml(), { waitUntil: 'load' });
    writeFileSync(out, await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT } }));
  } finally {
    await browser.close();
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await renderOgImage();
  process.stdout.write(`og-image: wrote ${OG_FILE}\n`);
}
