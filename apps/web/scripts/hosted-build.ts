/**
 * The hosted (Cloudflare Pages) build of the web app, P7-5. Build-time only, Node side; nothing here is bundled into the app.
 *
 * A hosted site cannot guess where its API or its chain RPC is, and a CSP that names a wrong origin silently blocks the page's own requests, so
 * with VITE_LIQSENTRY_NETWORK=sepolia the build REFUSES to run without three values, each checked strictly and never echoed in an error:
 *   VITE_LIQSENTRY_API_URL            the https origin of the API (the Render service; create it first, its URL is fixed by its name)
 *   LIQSENTRY_WEB_RPC_URL             a PUBLIC https RPC origin, no key: the page publishes it (connect-src, deployment.sepolia.json)
 *   LIQSENTRY_DEPLOYMENT_BLOCK_HASH   0x + 64 hex, the hash of the deployment start block (the same value the indexer is given)
 * and one optional value (P7-6c-1), checked the same way:
 *   LIQSENTRY_WEB_LOGS_RPC_URL        a PUBLIC https RPC origin, no key, used ONLY by the LP inventory scan (eth_getLogs from the deployment block):
 *                                     the main public RPC prunes old history (JSON-RPC 4444). Default: DEFAULT_SEPOLIA_LOGS_RPC_URL. Set it to the
 *                                     main RPC origin to go back to one RPC (connect-src then has no extra source).
 * The public addresses come from deployments/sepolia.json (no RPC, no hash); the build assembles dist/deployment.sepolia.json from the two parts.
 * After `_headers` is written, assertHostedHeaders re-reads it and fails the build unless connect-src is exactly 'self' <api> <rpc> [<logs rpc>].
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SEPOLIA_CHAIN_ID } from '../src/config/network.ts';
import { parseRuntimeConfig } from '../src/config/runtime.ts';
import { DEFAULT_PREFS, type Lang } from '../src/i18n/prefs.ts';
import { translate } from '../src/i18n/strings.ts';
import { extraLogsOrigin, headersFor, parseCsp, parseHeaders, type BuildOrigins } from './security-headers.ts';

export const SEPOLIA_PUBLIC_FILE = join(import.meta.dirname, '..', 'deployments', 'sepolia.json');
export type HostedEnv = {
  VITE_LIQSENTRY_API_URL?: string | undefined;
  LIQSENTRY_WEB_RPC_URL?: string | undefined;
  LIQSENTRY_DEPLOYMENT_BLOCK_HASH?: string | undefined;
  LIQSENTRY_WEB_LOGS_RPC_URL?: string | undefined;
};

/** Tenderly's public Sepolia gateway (no key): serves eth_getLogs from the deployment block with CORS; measured by the Owner in a real browser, 2026-12-09. */
export const DEFAULT_SEPOLIA_LOGS_RPC_URL = 'https://sepolia.gateway.tenderly.co';

const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** an https origin with a real host name and nothing else; the error names the variable and never repeats its value */
function hostedOrigin(raw: string | undefined, name: string): string {
  if (raw === undefined || raw === '') throw new Error(`${name} is required for a Sepolia build (there is no default)`);
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`${name} is not a URL`);
  }
  const bad = u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '' || u.pathname !== '/' || !HOST.test(u.hostname) || /^[0-9.]+$/.test(u.hostname);
  if (bad) throw new Error(`${name} must be an https origin with a host name and nothing else (no path, query, credentials, wildcard, IP or localhost)`);
  return u.origin;
}

export function hostedOrigins(env: HostedEnv): Required<BuildOrigins> {
  const api = hostedOrigin(env.VITE_LIQSENTRY_API_URL, 'VITE_LIQSENTRY_API_URL');
  const rpc = hostedOrigin(env.LIQSENTRY_WEB_RPC_URL, 'LIQSENTRY_WEB_RPC_URL');
  if (api === rpc) throw new Error('VITE_LIQSENTRY_API_URL and LIQSENTRY_WEB_RPC_URL must be different origins');
  const rawLogs = env.LIQSENTRY_WEB_LOGS_RPC_URL;
  const logs = hostedOrigin(rawLogs === undefined || rawLogs === '' ? DEFAULT_SEPOLIA_LOGS_RPC_URL : rawLogs, 'LIQSENTRY_WEB_LOGS_RPC_URL');
  if (logs === api) throw new Error('VITE_LIQSENTRY_API_URL and LIQSENTRY_WEB_LOGS_RPC_URL must be different origins');
  return { api, rpc, logs };
}

export function readSepoliaPublic(file: string = SEPOLIA_PUBLIC_FILE): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
}

/** dist/deployment.sepolia.json: the public file + the RPC origin + the block hash, validated by the app's own parser (same code the browser runs) */
export function hostedRuntime(pub: unknown, env: HostedEnv): Record<string, unknown> {
  if (typeof pub !== 'object' || pub === null || Array.isArray(pub)) throw new Error('deployments/sepolia.json: an object expected');
  const p = pub as Record<string, unknown>;
  for (const k of ['rpcUrl', 'logsRpcUrl', 'deploymentBlockHash']) if (k in p) throw new Error(`deployments/sepolia.json must not hold ${k} (it comes from the build environment)`);
  if (p['chainId'] !== SEPOLIA_CHAIN_ID) throw new Error(`deployments/sepolia.json: chainId must be ${SEPOLIA_CHAIN_ID}`);
  const hash = env.LIQSENTRY_DEPLOYMENT_BLOCK_HASH;
  if (hash === undefined || hash === '') throw new Error('LIQSENTRY_DEPLOYMENT_BLOCK_HASH is required for a Sepolia build');
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error('LIQSENTRY_DEPLOYMENT_BLOCK_HASH must be 0x followed by 64 hex characters');
  const o = hostedOrigins(env);
  const rt = { ...p, rpcUrl: o.rpc, logsRpcUrl: o.logs, deploymentBlockHash: hash };
  parseRuntimeConfig(rt, SEPOLIA_CHAIN_ID);
  return rt;
}

const EXPECTED: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['default-src', ["'self'"]], ['script-src', ["'self'"]], ['style-src', ["'self'"]], ['object-src', ["'none'"]], ['base-uri', ["'none'"]],
  ['form-action', ["'none'"]], ['frame-ancestors', ["'none'"]], ['img-src', ["'self'", 'data:']],
];

/** the written `_headers` of a hosted build: the CSP is exactly the strict one with connect-src 'self' <api> <rpc> [<logs rpc> when it differs from <rpc>], nothing wider */
export function assertHostedHeaders(headersText: string, o: BuildOrigins): void {
  const h = headersFor(parseHeaders(headersText), '/');
  const value = h['Content-Security-Policy'];
  if (value === undefined) throw new Error('_headers: no Content-Security-Policy for /');
  const csp = parseCsp(value);
  const same = (got: readonly string[] | undefined, want: readonly string[]): boolean => got !== undefined && got.length === want.length && got.every((s, i) => s === want[i]);
  for (const [directive, want] of EXPECTED) if (!same(csp.get(directive), want)) throw new Error(`_headers: ${directive} must be exactly ${want.join(' ')}`);
  const logs = extraLogsOrigin(o);
  if (!same(csp.get('connect-src'), ["'self'", o.api, o.rpc, ...(logs === undefined ? [] : [logs])])) throw new Error(`_headers: connect-src must be exactly 'self' <API origin> <RPC origin> [<logs RPC origin>]`);
  if (h['X-Content-Type-Options'] !== 'nosniff' || h['X-Frame-Options'] !== 'DENY' || h['Referrer-Policy'] !== 'no-referrer') throw new Error('_headers: the basic security headers are missing');
}

/** The static `<title>` of a hosted build: the Sepolia title in the app's default language. Link previews and crawlers do not run the page's JS, so they only ever see this one. */
export const hostedTitle = (): string => translate(DEFAULT_PREFS.lang, 'app.title.sepolia');

const TITLE_OPEN = /<title/gi;
const TITLE_EXACT = /<title>[^<\r\n]*<\/title>/g;

/**
 * Replaces the `<title>` of dist/index.html. Strict on purpose: the document must hold EXACTLY ONE `<title>`, written as `<title>text</title>` on one line with no attribute;
 * anything else (none, two, a multi-line or attributed one) throws, so a hosted build never ships the local title in silence. The new title is escaped and never reused as a replacement pattern.
 */
export function withHostedTitle(html: string, title: string): string {
  const opens = html.match(TITLE_OPEN)?.length ?? 0;
  const exact = html.match(TITLE_EXACT)?.length ?? 0;
  if (opens !== 1 || exact !== 1) throw new Error(`index.html: exactly one plain <title>…</title> is required to set the hosted title (found ${opens} <title tag(s), ${exact} plain one(s))`);
  if (/local/i.test(title)) throw new Error('the hosted title must not call itself local');
  const safe = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return html.replace(TITLE_EXACT, () => `<title>${safe}</title>`);
}


// ---- P7-6c-2: the link preview (Open Graph + Twitter card + description) --------------------------------------------------------------------

/** The public site. og:url and og:image must be absolute, and a preview card fetches them from here; LIQSENTRY_WEB_SITE_URL overrides it (a custom domain). */
export const DEFAULT_SITE_URL = 'https://liqsentry.pages.dev';

/** Claims a preview must never make (Master Spec §3.H): the build fails if one appears. */
export const FORBIDDEN_META = /audited|secure|mev[- ]?proof|đã (được )?kiểm toán|an toàn/i;

export function hostedSiteOrigin(env: { LIQSENTRY_WEB_SITE_URL?: string | undefined }): string {
  const raw = env.LIQSENTRY_WEB_SITE_URL;
  return hostedOrigin(raw === undefined || raw === '' ? DEFAULT_SITE_URL : raw, 'LIQSENTRY_WEB_SITE_URL');
}

/**
 * P7-6c-2c (Owner decision): two languages, by purpose. PAGE_LANG (the app's default, vi) for what describes the page as it shows: `<html lang>` (index.html) and
 * `<meta name="description">`. CARD_LANG (en) for the share card: og:title, og:description, og:image:alt, twitter:title, twitter:description, taken from the
 * existing `en` strings. P7-6c-2d (Owner decision): og:locale is the language of the og: tags
 * themselves, so en_US; og:locale:alternate vi_VN (the page). `<html lang>`, description and `<title>` stay vi.
 */
export const PAGE_LANG: Lang = DEFAULT_PREFS.lang;
export const CARD_LANG: Lang = 'en';

export type MetaTag = { readonly attr: 'name' | 'property'; readonly key: string; readonly content: string };

/** The preview tags of the hosted index.html: description in PAGE_LANG, the share card in CARD_LANG; the image is public/og.png (1200x630, scripts/og-image.ts). */
export function hostedMeta(site: string): MetaTag[] {
  let u: URL | undefined;
  try {
    u = new URL(site);
  } catch { /* refused below */ }
  if (u === undefined || u.protocol !== 'https:' || u.origin !== site) throw new Error('the site of the link preview must be an absolute https origin');
  const cardTitle = translate(CARD_LANG, 'app.title.sepolia');
  const cardDescription = translate(CARD_LANG, 'app.description.sepolia');
  const image = `${site}/og.png`;
  return [
    { attr: 'name', key: 'description', content: translate(PAGE_LANG, 'app.description.sepolia') },
    { attr: 'property', key: 'og:type', content: 'website' },
    { attr: 'property', key: 'og:site_name', content: 'LiqSentry' },
    { attr: 'property', key: 'og:locale', content: 'en_US' },
    { attr: 'property', key: 'og:locale:alternate', content: 'vi_VN' },
    { attr: 'property', key: 'og:title', content: cardTitle },
    { attr: 'property', key: 'og:description', content: cardDescription },
    { attr: 'property', key: 'og:url', content: `${site}/` },
    { attr: 'property', key: 'og:image', content: image },
    { attr: 'property', key: 'og:image:width', content: '1200' },
    { attr: 'property', key: 'og:image:height', content: '630' },
    { attr: 'property', key: 'og:image:alt', content: translate(CARD_LANG, 'app.ogImageAlt.sepolia') },
    { attr: 'name', key: 'twitter:card', content: 'summary_large_image' },
    { attr: 'name', key: 'twitter:title', content: cardTitle },
    { attr: 'name', key: 'twitter:description', content: cardDescription },
    { attr: 'name', key: 'twitter:image', content: image },
  ];
}

const HEAD_END = /<\/head>/gi;
const PREVIEW_TAG = /<meta\b[^>]*\b(?:name|property)\s*=\s*["']?(?:description|og:|twitter:)/i;
const attr = (v: string): string => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Adds the preview tags to dist/index.html, one per line just before `</head>` (crawlers do not run JS). Strict like withHostedTitle: the document must hold exactly one
 * `</head>` and no preview tag yet; a value with a forbidden claim throws. Values are escaped and never used as a replacement pattern.
 */
export function withHostedMeta(html: string, tags: readonly MetaTag[]): string {
  const ends = html.match(HEAD_END)?.length ?? 0;
  if (ends !== 1) throw new Error(`index.html: exactly one </head> is required to add the link-preview tags (found ${ends})`);
  if (PREVIEW_TAG.test(html)) throw new Error('index.html: a description / og: / twitter: tag is already there; the hosted build writes them itself');
  for (const t of tags) if (FORBIDDEN_META.test(t.content)) throw new Error(`link preview ${t.key}: a forbidden claim (audited / secure / MEV-proof / an toàn)`);
  const lines = tags.map((t) => `    <meta ${t.attr}="${attr(t.key)}" content="${attr(t.content)}" />\n`).join('');
  return html.replace(/([ \t]*)<\/head>/i, (_m, indent: string) => `${lines}${indent}</head>`);
}
