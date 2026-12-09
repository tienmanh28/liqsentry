import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARD_LANG, DEFAULT_SITE_URL, FORBIDDEN_META, PAGE_LANG, hostedMeta, hostedSiteOrigin, hostedTitle, withHostedMeta, type MetaTag } from '../scripts/hosted-build.ts';
import { translate } from '../src/i18n/strings.ts';

/** P7-6c-2 G2: the link preview (Open Graph + Twitter card + description) of the hosted build. Crawlers do not run JS: only the static index.html counts. */
const SITE = 'https://liqsentry.pages.dev';
const SOURCE_HTML = '<!doctype html>\n<html lang="vi">\n  <head>\n    <meta charset="UTF-8" />\n    <title>LiqSentry — local lab</title>\n  </head>\n  <body></body>\n</html>\n';
const DESC = 'DEX Uniswap v4 với hook TradeGuard chặn swap đẩy giá lệch khỏi oracle quá ngưỡng. Demo trên Sepolia testnet, token giả, không có giá trị thật, chưa được audit.';

/** every <meta name|property="…" content="…" /> of a document, attribute values unescaped */
function metaOf(html: string): Map<string, string[]> {
  const m = new Map<string, string[]>();
  const unescape = (v: string): string => v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  for (const x of html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)" \/>/g)) m.set(x[1]!, [...(m.get(x[1]!) ?? []), unescape(x[2]!)]);
  return m;
}
const one = (m: Map<string, string[]>, k: string): string | undefined => (m.get(k)?.length === 1 ? m.get(k)![0] : undefined);

test('hostedSiteOrigin: the default is https://liqsentry.pages.dev; LIQSENTRY_WEB_SITE_URL overrides it and must be a bare https origin', () => {
  assert.equal(DEFAULT_SITE_URL, SITE);
  assert.equal(hostedSiteOrigin({}), SITE);
  assert.equal(hostedSiteOrigin({ LIQSENTRY_WEB_SITE_URL: '' }), SITE);
  assert.equal(hostedSiteOrigin({ LIQSENTRY_WEB_SITE_URL: 'https://demo.example.org/' }), 'https://demo.example.org');
  for (const bad of ['http://liqsentry.pages.dev', 'https://liqsentry.pages.dev/app', 'https://liqsentry.pages.dev/?x=1', 'https://127.0.0.1', 'https://localhost', 'not a url']) {
    assert.throws(() => hostedSiteOrigin({ LIQSENTRY_WEB_SITE_URL: bad }), /LIQSENTRY_WEB_SITE_URL/, bad);
  }
});

/** P7-6c-2c, Owner decision: the page itself stays Vietnamese (<html lang>, description); the share card (og:/twitter:) is English, from the existing `en` strings */
const DESC_EN = translate('en', 'app.description.sepolia');
const TITLE_EN = translate('en', 'app.title.sepolia');

test('hostedMeta: the full set of tags; description in Vietnamese, og:/twitter: text in English, og:locale en_US (the language of the og: text) + alternate vi_VN (P7-6c-2d)', () => {
  const tags = hostedMeta(SITE);
  const got = new Map(tags.map((t) => [`${t.attr}:${t.key}`, t.content]));
  const want: [string, string][] = [
    ['name:description', DESC],
    ['property:og:type', 'website'],
    ['property:og:site_name', 'LiqSentry'],
    ['property:og:locale', 'en_US'],
    ['property:og:locale:alternate', 'vi_VN'],
    ['property:og:title', TITLE_EN],
    ['property:og:description', DESC_EN],
    ['property:og:url', `${SITE}/`],
    ['property:og:image', `${SITE}/og.png`],
    ['property:og:image:width', '1200'],
    ['property:og:image:height', '630'],
    ['property:og:image:alt', translate('en', 'app.ogImageAlt.sepolia')],
    ['name:twitter:card', 'summary_large_image'],
    ['name:twitter:title', TITLE_EN],
    ['name:twitter:description', DESC_EN],
    ['name:twitter:image', `${SITE}/og.png`],
  ];
  for (const [k, v] of want) assert.equal(got.get(k), v, k);
  assert.equal(tags.length, want.length, 'no other tag');
  assert.equal(PAGE_LANG, 'vi');
  assert.equal(CARD_LANG, 'en');
  assert.equal(translate('vi', 'app.description.sepolia'), DESC);
  assert.equal(TITLE_EN, 'LiqSentry — Sepolia testnet demo (mock tokens)');
  assert.equal(hostedTitle(), 'LiqSentry — bản demo Sepolia (token giả)', 'the static <title> stays in the page language');
});

test('hostedMeta: each tag is in the expected language (Vietnamese marks only in description; none in og:/twitter: text)', () => {
  const VI = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
  for (const t of hostedMeta(SITE)) {
    if (t.key === 'description') assert.match(t.content, VI, 'description is Vietnamese');
    else assert.doesNotMatch(t.content, VI, `${t.key} has no Vietnamese text`);
  }
  for (const k of ['og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description']) {
    const c = hostedMeta(SITE).find((t) => t.key === k)?.content ?? '';
    assert.match(c, /\b(the|with|on|mock|demo|a)\b/i, `${k} is English`);
  }
});

test('the static index.html keeps <html lang="vi"> (the page language, matching description)', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<html lang="vi">/);
});

test('hostedMeta: og:url, og:image and twitter:image are absolute https URLs on the site origin', () => {
  for (const site of [SITE, 'https://demo.example.org']) {
    for (const t of hostedMeta(site).filter((x) => ['og:url', 'og:image', 'twitter:image'].includes(x.key))) {
      const u = new URL(t.content);
      assert.equal(u.protocol, 'https:', t.key);
      assert.equal(u.origin, site, t.key);
    }
  }
  assert.throws(() => hostedMeta('/'), /absolute https/);
  assert.throws(() => hostedMeta('http://liqsentry.pages.dev'), /absolute https/);
});

test('hostedMeta: honest wording in both languages (testnet + mock tokens + not audited), no forbidden claim, no real name', () => {
  for (const lang of ['vi', 'en'] as const) {
    const d = translate(lang, 'app.description.sepolia');
    assert.match(d, /Sepolia/, lang);
    assert.match(d, /testnet/, lang);
    assert.match(d, lang === 'vi' ? /token giả/ : /mock tokens/, lang);
    assert.match(d, lang === 'vi' ? /chưa được audit/ : /no audit/, lang);
  }
  for (const t of hostedMeta(SITE)) {
    assert.doesNotMatch(t.content, FORBIDDEN_META, t.key);
    assert.doesNotMatch(t.content, /audited|secure|MEV-proof|đã kiểm toán/i, t.key);
    assert.doesNotMatch(t.content, /Tien|Manh|Tiến|Mạnh/, `${t.key}: no real name`);
  }
});

test('withHostedMeta: inserts every tag once, before </head>, escaped, and touches nothing else', () => {
  const out = withHostedMeta(SOURCE_HTML, hostedMeta(SITE));
  const m = metaOf(out);
  for (const t of hostedMeta(SITE)) assert.equal(one(m, t.key), t.content, t.key);
  assert.equal(out.replace(/ {4}<meta (?:name|property)="[^"]+" content="[^"]*" \/>\n/g, ''), SOURCE_HTML, 'only the meta lines were added');
  assert.ok(out.indexOf('og:title') < out.indexOf('</head>'));
  const tricky: MetaTag[] = [{ attr: 'name', key: 'description', content: 'a "b" <c> & d $& $1' }];
  assert.match(withHostedMeta(SOURCE_HTML, tricky), /content="a &quot;b&quot; &lt;c&gt; &amp; d \$&amp; \$1"/);
});

test('withHostedMeta: strict — no </head>, two of them, or a preview tag already present stops the build; a forbidden claim is refused', () => {
  const tags = hostedMeta(SITE);
  for (const [what, html] of [
    ['no head end', '<html><head><title>x</title><body></body></html>'],
    ['two head ends', `${SOURCE_HTML}</head>`],
    ['description already there', SOURCE_HTML.replace('</head>', '<meta name="description" content="x" /></head>')],
    ['og tag already there', SOURCE_HTML.replace('</head>', '<meta property="og:title" content="x" /></head>')],
    ['twitter tag already there', SOURCE_HTML.replace('</head>', "<meta name='twitter:card' content='x' /></head>")],
  ] as const) assert.throws(() => withHostedMeta(html, tags), /index\.html/, what);
  for (const bad of ['fully audited', 'a secure DEX', 'MEV-proof swaps', 'đã kiểm toán']) {
    assert.throws(() => withHostedMeta(SOURCE_HTML, [{ attr: 'name', key: 'description', content: bad }]), /forbidden/, bad);
  }
});
