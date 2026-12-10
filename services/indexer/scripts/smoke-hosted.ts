/**
 * Read-only smoke test of the HOSTED deployment (P7-5): the API (Render) and the web app (Cloudflare Pages), from the outside.
 *   node scripts/smoke-hosted.ts --api https://<service>.onrender.com --web https://<project>.pages.dev
 *        [--chain-id 11155111] [--require-synced] [--skip-web] [--wake-timeout-s 120] [--pace-ms 1200]
 * It sends GET requests only (nothing is written, nothing is signed, no credential is read or sent), uses node:http(s) only, and prints
 * public facts only: the two origins you gave it, status codes, header values, block numbers and times. It prints no response body, no
 * database or RPC address and no secret (it has none). Origins with a path, query, credentials, or plain http outside loopback are refused.
 *
 * What it checks (each line is PASS / FAIL / WARN / INFO):
 *   API  /v1/health, /v1/sync (schema, chain, deployment id, dataset revision), the data routes' envelope (pools, swaps, liquidity, guard,
 *        positions, activity, tx), the error envelope (404, wrong chain scope), the fixed security headers, and CORS: the web origin is
 *        allowed, and a foreign origin, a look-alike origin, `null` and no origin are NOT; `*` never appears.
 *   WEB  `/` and a deep link: 200 HTML, the CSP (connect-src is exactly 'self' <this API> <the RPC origin of deployment.sepolia.json>
 *        <SEPOLIA_LOGS_RPC_ORIGIN>, the four in that order),
 *        the other security headers, deployment.sepolia.json (chain, https keyless RPC origin), the local deployment file is NOT served,
 *        and the built script holds this API origin (the page was built for THIS API);
 *        the link preview (P7-6c-2): og:title, og:description, an absolute https og:image and twitter:card summary_large_image in the static <head>;
 *        og:image served (P7-6c-2b): a GET of the og:image URL itself answers 200, Content-Type image/png, 0 < Content-Length < 300 kB.
 *   LATENCY  the time the first request took (a sleeping free server wakes up in about a minute) and how far behind the chain the indexer is.
 * --skip-web: API and CORS checks only (the web origin is still the one CORS must allow); for the step between "the API runs" and "the Pages site is built".
 * Exit codes: 0 no FAIL (WARN allowed unless --require-synced), 1 at least one FAIL, 2 usage.
 * Not provable from here: anything about the real hosts' internals (memory, the proxy-hop count, the worker's own logs): see the runbook.
 */
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { setTimeout as sleep } from 'node:timers/promises';

export class SmokeUsageError extends Error {}

export type Status = 'PASS' | 'FAIL' | 'WARN' | 'INFO';
export type Check = { status: Status; name: string; detail: string };
export type SmokeOptions = {
  apiUrl: string; webUrl: string; chainId: string;
  /** the first request may hit a sleeping server */
  wakeTimeoutMs: number; timeoutMs: number;
  /** pause between API requests: the API's token bucket is 10 requests, then 1 per second */
  paceMs: number;
  requireSynced: boolean;
  /** API + CORS checks only: the web site does not exist yet */
  skipWeb: boolean;
};
export const DEFAULTS = { chainId: '11155111', wakeTimeoutMs: 120_000, timeoutMs: 20_000, paceMs: 1_200 } as const;
/**
 * The logs RPC origin a hosted build puts last in connect-src (P7-6c-1): the default of LIQSENTRY_WEB_LOGS_RPC_URL, DEFAULT_SEPOLIA_LOGS_RPC_URL
 * in apps/web/scripts/hosted-build.ts. Written out, not imported: that file pulls the web app's sources in. A unit test reads it to keep the two equal.
 */
export const SEPOLIA_LOGS_RPC_ORIGIN = 'https://sepolia.gateway.tenderly.co';

const SYNC_STATUSES = ['READY', 'CATCHING_UP', 'WAITING_FOR_NODE', 'NODE_UNSTABLE', 'DEGRADED', 'STALE', 'BLOCKED_CONFIG', 'RESYNC_REQUIRED', 'NOT_STARTED'];
const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;
const ZERO_HASH = `0x${'0'.repeat(64)}`;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 6 * 1024 * 1024;
/** P7-6c-2b: og:image must be smaller than this; the same limit as apps/web/test/og-image.test.ts */
export const OG_IMAGE_MAX_BYTES = 300 * 1024;

/**
 * og:image as a URL a crawler can fetch: absolute, https, no credentials. Plain http only on a loopback host and only when the web origin
 * is itself loopback http (a local server or the unit-test fakes): a hosted https page pointing at http or at loopback is refused.
 */
export function previewImageUrl(image: string | undefined, webUrl: string): URL | undefined {
  if (image === undefined || !/^https?:\/\//i.test(image)) return undefined;
  let u: URL;
  let web: URL;
  try {
    u = new URL(image);
    web = new URL(webUrl);
  } catch {
    return undefined;
  }
  if (u.username !== '' || u.password !== '') return undefined;
  if (u.protocol === 'https:') return u;
  return u.protocol === 'http:' && LOOPBACK.has(u.hostname) && web.protocol === 'http:' && LOOPBACK.has(web.hostname) ? u : undefined;
}

// ---- inputs ------------------------------------------------------------------------------------------------------------------------------

/** an origin and nothing else; the message names the option, never the value */
export function parseOrigin(raw: string | undefined, option: string): string {
  if (raw === undefined || raw === '') throw new SmokeUsageError(`${option} is required`);
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new SmokeUsageError(`${option}: not a URL`);
  }
  const loopback = LOOPBACK.has(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) throw new SmokeUsageError(`${option}: https expected (http only for loopback)`);
  if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '' || u.pathname !== '/') throw new SmokeUsageError(`${option}: an origin only (no path, query, fragment or credentials)`);
  return u.origin;
}

export function parseArgs(argv: string[]): SmokeOptions {
  const known = new Set(['--api', '--web', '--chain-id', '--wake-timeout-s', '--pace-ms', '--require-synced', '--skip-web']);
  const val = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (!known.has(a)) throw new SmokeUsageError('usage: smoke-hosted --api <origin> --web <origin> [--chain-id N] [--require-synced] [--skip-web] [--wake-timeout-s N] [--pace-ms N]');
    if (a === '--require-synced' || a === '--skip-web') val.set(a, 'true');
    else {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new SmokeUsageError(`${a}: a value is required`);
      val.set(a, v);
      i++;
    }
  }
  const int = (name: string, fallback: number, min: number, max: number): number => {
    const v = val.get(name);
    if (v === undefined) return fallback;
    if (!/^[0-9]{1,7}$/.test(v) || Number(v) < min || Number(v) > max) throw new SmokeUsageError(`${name}: integer in [${min}, ${max}] expected`);
    return Number(v);
  };
  const chainId = val.get('--chain-id') ?? DEFAULTS.chainId;
  if (!/^[1-9][0-9]{0,17}$/.test(chainId)) throw new SmokeUsageError('--chain-id: a positive integer expected');
  return {
    apiUrl: parseOrigin(val.get('--api'), '--api'), webUrl: parseOrigin(val.get('--web'), '--web'), chainId,
    wakeTimeoutMs: int('--wake-timeout-s', DEFAULTS.wakeTimeoutMs / 1000, 5, 600) * 1000, timeoutMs: DEFAULTS.timeoutMs, paceMs: int('--pace-ms', DEFAULTS.paceMs, 0, 60_000),
    requireSynced: val.has('--require-synced'), skipWeb: val.has('--skip-web'),
  };
}

// ---- GET ---------------------------------------------------------------------------------------------------------------------------------

export type Res = { status: number; headers: IncomingHttpHeaders; body: string; ms: number; /** bytes received */ bytes: number };
/** One GET. Resolves with the answer, or rejects with a short, value-free reason (timeout / network). */
export function get(origin: string, path: string, headers: Record<string, string>, timeoutMs: number): Promise<Res> {
  const started = Date.now();
  const req = origin.startsWith('https:') ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const r = req(new URL(path, origin), { method: 'GET', headers: { accept: '*/*', 'user-agent': 'liqsentry-smoke-hosted', ...headers }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) return void r.destroy(new Error('response too large'));
        chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'), ms: Date.now() - started, bytes: size }));
      res.on('error', () => reject(new Error('connection lost')));
    });
    r.on('timeout', () => r.destroy(new Error(`no answer within ${Math.round(timeoutMs / 1000)} s`)));
    r.on('error', (e: NodeJS.ErrnoException) => reject(new Error(e.code === undefined ? e.message : e.code)));
    r.end();
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const json = (r: Res): unknown => {
  try {
    return JSON.parse(r.body);
  } catch {
    return undefined;
  }
};
const header = (r: Res, name: string): string | undefined => {
  const v = r.headers[name];
  return Array.isArray(v) ? v.join(', ') : v;
};
const cspOf = (value: string | undefined): Map<string, string[]> => {
  const m = new Map<string, string[]>();
  for (const part of (value ?? '').split(';')) {
    const [name, ...src] = part.trim().split(/\s+/);
    if (name !== undefined && name !== '') m.set(name.toLowerCase(), src);
  }
  return m;
};
/** name|property -> content of the <meta> tags inside the first <head>…</head> (attributes in any order, any quotes); the first one of a name wins */
export function previewMeta(html: string): Map<string, string> {
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '';
  const m = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = new Map<string, string>();
    for (const a of tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) attrs.set(a[1]!.toLowerCase(), a[2] ?? a[3] ?? '');
    const key = attrs.get('property') ?? attrs.get('name');
    const content = attrs.get('content');
    if (key !== undefined && content !== undefined && !m.has(key)) m.set(key, content.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  }
  return m;
}
const sameList = (a: readonly string[] | undefined, b: readonly string[]): boolean => a !== undefined && a.length === b.length && a.every((x, i) => x === b[i]);

// ---- the run -----------------------------------------------------------------------------------------------------------------------------

export async function runSmoke(o: SmokeOptions, emit: (c: Check) => void = () => undefined): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (status: Status, name: string, detail: string): void => {
    const c = { status, name, detail };
    checks.push(c);
    emit(c);
  };
  const ok = (cond: boolean, name: string, detail: string): boolean => {
    add(cond ? 'PASS' : 'FAIL', name, detail);
    return cond;
  };
  let first = true;
  let lastApi = 0;
  /** an API request: paced, the first one given time to wake a sleeping server, a 429 waited out once */
  const api = async (path: string, headers: Record<string, string> = {}): Promise<Res | undefined> => {
    const wait = o.paceMs - (Date.now() - lastApi);
    if (!first && wait > 0) await sleep(wait);
    const timeout = first ? o.wakeTimeoutMs : o.timeoutMs;
    try {
      let r = await get(o.apiUrl, path, headers, timeout);
      if (r.status === 429) {
        const retry = Math.min(Number(header(r, 'retry-after') ?? '2') || 2, 30);
        add('WARN', 'rate limit', `${path.split('?')[0]}: 429, waiting ${retry} s once (the API limits each client: 10 requests, then 1 per second)`);
        await sleep(retry * 1000);
        r = await get(o.apiUrl, path, headers, o.timeoutMs);
      }
      if (first) add('INFO', 'wake-up', `first answer from the API after ${(r.ms / 1000).toFixed(1)} s (a free server that was asleep needs about a minute)`);
      first = false;
      lastApi = Date.now();
      return r;
    } catch (e) {
      add('FAIL', `GET ${path.split('?')[0]}`, `no answer: ${(e as Error).message}`);
      first = false;
      lastApi = Date.now();
      return undefined;
    }
  };

  // ---------------- API: health -----------------------------------------------------------------------------------------------------------
  const health = await api('/v1/health');
  if (health === undefined) {
    add('FAIL', 'API', 'unreachable: the rest of the API and CORS checks are skipped');
  } else {
    const b = json(health);
    const data = isObj(b) && isObj(b['data']) ? b['data'] : undefined;
    ok(health.status === 200 && data?.['status'] === 'ok' && data['database'] === 'up', '/v1/health', `status ${health.status}; database ${String(data?.['database'])}; worker ${String(data?.['worker'])}`);
    await apiSecurity(health);
    await apiSync();
    await apiCors();
  }

  function apiSecurity(h: Res): void {
    const want: ReadonlyArray<readonly [string, (v: string | undefined) => boolean]> = [
      ['x-content-type-options', (v) => v === 'nosniff'], ['cache-control', (v) => v === 'no-store'], ['x-frame-options', (v) => v === 'DENY'],
      ['referrer-policy', (v) => v === 'no-referrer'], ['content-security-policy', (v) => v === "default-src 'none'; frame-ancestors 'none'"],
      ['content-type', (v) => (v ?? '').startsWith('application/json')],
    ];
    const bad = want.filter(([n, f]) => !f(header(h, n))).map(([n]) => n);
    ok(bad.length === 0, 'API security headers', bad.length === 0 ? 'nosniff, no-store, DENY, no-referrer, CSP default-src none, JSON' : `wrong or missing: ${bad.join(', ')}`);
  }

  // ---------------- API: sync + data routes -----------------------------------------------------------------------------------------------
  async function apiSync(): Promise<void> {
    const r = await api('/v1/sync');
    if (r === undefined) return;
    const b = json(r);
    const data = isObj(b) && isObj(b['data']) ? b['data'] : undefined;
    const meta = isObj(b) && isObj(b['meta']) ? b['meta'] : undefined;
    const rev = data?.['datasetRevision'];
    const deployment = meta?.['deploymentId'];
    const shape =
      r.status === 200 && data !== undefined && meta !== undefined && SYNC_STATUSES.includes(String(data['status'])) && typeof data['workerStatus'] === 'string' &&
      typeof rev === 'string' && /^[0-9]+$/.test(rev) && meta['datasetRevision'] === rev && typeof deployment === 'string' && /^d-[0-9a-f]{8}$/.test(deployment) && meta['apiVersion'] === '1';
    if (!ok(shape, '/v1/sync schema', `status ${r.status}; sync ${String(data?.['status'])}; datasetRevision ${String(rev)}; deployment ${String(deployment)}`)) return;
    ok(meta?.['chainId'] === o.chainId, 'chain', `the API serves chain ${String(meta?.['chainId'])}; expected ${o.chainId}`);
    latency(data as Record<string, unknown>, meta as Record<string, unknown>);
    const q = `chainId=${o.chainId}&deploymentId=${String(deployment)}`;
    await dataRoutes(q, String(rev));
  }

  function latency(data: Record<string, unknown>, meta: Record<string, unknown>): void {
    const status = String(data['status']);
    const num = (v: unknown): string => (isObj(v) && (typeof v['number'] === 'string' || typeof v['number'] === 'number') ? String(v['number']) : 'unknown');
    const lag = typeof data['lagBlocks'] === 'string' || typeof data['lagBlocks'] === 'number' ? Number(data['lagBlocks']) : undefined;
    const worker = isObj(meta['worker']) ? meta['worker'] : {};
    // LIM-16: lag null means UNKNOWN (the API says why in lagUnknownReason), never "0 blocks"
    const why = typeof data['lagUnknownReason'] === 'string' ? ` (${data['lagUnknownReason']})` : '';
    const lagText = lag === undefined || !Number.isFinite(lag) ? `unknown${why}` : `${lag} blocks (about ${lag * 12} s of Sepolia blocks)`;
    add('INFO', 'sync latency', `indexed through block ${num(data['indexedThrough'])}, observed head ${num(data['observedHead'])}, lag ${lagText}, worker heartbeat ${String(worker['ageSeconds'])} s ago, worker ${String(data['workerStatus'])}`);
    if (status === 'READY') add('PASS', 'indexer sync', 'READY (lag 0)');
    else if (status === 'BLOCKED_CONFIG' || status === 'RESYNC_REQUIRED') add('FAIL', 'indexer sync', `${status}: the indexer refuses to serve; see the runbook (it needs the operator)`);
    else add(o.requireSynced ? 'FAIL' : 'WARN', 'indexer sync', `${status}: not READY yet. Right after a wake-up this is normal: the worker reads the blocks it missed; run again in a few minutes`);
  }

  async function dataRoutes(q: string, rev: string): Promise<void> {
    const envelope = (r: Res | undefined, name: string, expect: 'array' | 'object'): { data: unknown; meta: Record<string, unknown> } | undefined => {
      if (r === undefined) return undefined;
      const b = json(r);
      const meta = isObj(b) && isObj(b['meta']) ? b['meta'] : undefined;
      const data = isObj(b) ? b['data'] : undefined;
      const shaped = r.status === 200 && meta !== undefined && meta['apiVersion'] === '1' && (expect === 'array' ? Array.isArray(data) : isObj(data));
      ok(shaped, name, `status ${r.status}; ${expect === 'array' ? `${Array.isArray(data) ? data.length : 'no'} item(s)` : 'object'}; datasetRevision ${String(meta?.['datasetRevision'])}`);
      if (!shaped || meta === undefined) return undefined;
      if (meta['datasetRevision'] !== rev) add('WARN', name, `datasetRevision ${String(meta['datasetRevision'])} differs from ${rev} (the dataset changed between two requests: run again)`);
      return { data, meta };
    };
    const pools = envelope(await api(`/v1/pools?${q}&limit=5`), '/v1/pools', 'array');
    const first = Array.isArray(pools?.data) && isObj(pools.data[0]) ? pools.data[0]['poolId'] : undefined;
    if (typeof first === 'string' && /^0x[0-9a-fA-F]{64}$/.test(first)) {
      for (const [route, kind] of [['swaps?limit=1', 'array'], ['liquidity?limit=1', 'array'], ['guard', 'object']] as const) {
        envelope(await api(`/v1/pools/${first}/${route.split('?')[0]}?${q}${route.includes('?') ? `&${route.split('?')[1]}` : ''}`), `/v1/pools/<poolId>/${route.split('?')[0]}`, kind);
      }
    } else {
      add('WARN', '/v1/pools/<poolId>/*', 'no pool listed yet (the indexer has not read the pool creation): swaps, liquidity and guard were not checked');
    }
    envelope(await api(`/v1/positions?${q}&owner=${ZERO_ADDRESS}&limit=1`), '/v1/positions', 'array');
    envelope(await api(`/v1/activity?${q}&limit=1`), '/v1/activity', 'array');
    await errorEnvelope(`/v1/tx/${ZERO_HASH}?${q}`, 404, 'NOT_FOUND', 'unknown transaction -> 404 NOT_FOUND');
    await errorEnvelope('/v1/no-such-route', 404, 'NOT_FOUND', 'unknown route -> 404 NOT_FOUND');
    await errorEnvelope(`/v1/pools?${q.replace(`chainId=${o.chainId}`, 'chainId=1')}`, 400, 'SCOPE_MISMATCH', 'a request for another chain is refused -> 400 SCOPE_MISMATCH');
  }

  async function errorEnvelope(path: string, status: number, code: string, what: string): Promise<void> {
    const r = await api(path);
    if (r === undefined) return;
    const b = json(r);
    const e = isObj(b) && isObj(b['error']) ? b['error'] : undefined;
    ok(r.status === status && e?.['code'] === code && typeof e['requestId'] === 'string' && typeof e['retryable'] === 'boolean' && isObj((b as Record<string, unknown>)['meta']), what, `status ${r.status}; code ${String(e?.['code'])}`);
  }

  // ---------------- API: CORS -------------------------------------------------------------------------------------------------------------
  async function apiCors(): Promise<void> {
    const web = o.webUrl;
    const acao = (r: Res): string | undefined => header(r, 'access-control-allow-origin');
    const allowed = await api('/v1/health', { origin: web });
    if (allowed !== undefined) {
      ok(acao(allowed) === web && /\borigin\b/i.test(header(allowed, 'vary') ?? ''), 'CORS: the web origin is allowed', `Access-Control-Allow-Origin ${String(acao(allowed))}; Vary ${String(header(allowed, 'vary'))}`);
    }
    const foreign: ReadonlyArray<readonly [string, string | undefined]> = [
      ['a foreign origin', 'https://evil.example'], ['a look-alike (suffix) origin', `${web}.evil.example`], ['the origin "null"', 'null'], ['the same host over another scheme or port', web.startsWith('https:') ? web.replace('https:', 'http:') : web.replace('http:', 'https:')], ['no Origin header', undefined],
    ];
    for (const [label, origin] of foreign) {
      const r = await api('/v1/health', origin === undefined ? {} : { origin });
      if (r === undefined) continue;
      const got = acao(r);
      ok(got === undefined, `CORS: ${label} is NOT allowed`, got === undefined ? 'no Access-Control-Allow-Origin' : `Access-Control-Allow-Origin ${got}`);
    }
  }

  // ---------------- WEB -------------------------------------------------------------------------------------------------------------------
  if (o.skipWeb) add('INFO', 'WEB', 'skipped (--skip-web): run again without it once the site is built');
  else await web();
  async function web(): Promise<void> {
    const grab = async (path: string): Promise<Res | undefined> => {
      try {
        return await get(o.webUrl, path, {}, o.timeoutMs);
      } catch (e) {
        add('FAIL', `WEB GET ${path}`, `no answer: ${(e as Error).message}`);
        return undefined;
      }
    };
    const home = await grab('/');
    if (home === undefined) return;
    const isHtml = (r: Res): boolean => (header(r, 'content-type') ?? '').includes('text/html');
    ok(home.status === 200 && isHtml(home), 'WEB /', `status ${home.status}; ${header(home, 'content-type') ?? 'no content-type'}`);
    await ogImage(linkPreview(home));
    const rpcOrigin = await runtimeFile(grab);
    webHeaders(home, rpcOrigin);
    const deep = await grab('/activity');
    if (deep !== undefined) {
      ok(deep.status === 200 && isHtml(deep) && header(deep, 'content-security-policy') === header(home, 'content-security-policy'), 'WEB deep link /activity (SPA fallback)', `status ${deep.status}; same CSP as /: ${String(header(deep, 'content-security-policy') === header(home, 'content-security-policy'))}`);
    }
    await bundle(home, grab);
  }

  /** P7-6c-2: the tags a link preview (Zalo, Facebook, LinkedIn, X) reads from the static <head>; crawlers do not run JS */
  function linkPreview(home: Res): URL | undefined {
    const m = previewMeta(home.body);
    const imageUrl = previewImageUrl(m.get('og:image'), o.webUrl);
    const imageOk = imageUrl !== undefined;
    const missing = [
      ...(['og:title', 'og:description'] as const).filter((k) => (m.get(k) ?? '').trim() === ''),
      ...(imageOk ? [] : ['og:image (an absolute https URL)']),
      ...(m.get('twitter:card') === 'summary_large_image' ? [] : ['twitter:card summary_large_image']),
    ];
    ok(missing.length === 0, 'WEB link preview', missing.length === 0 ? `og:title, og:description, og:image ${imageUrl?.origin ?? ''}/…, twitter:card in <head>` : `missing or wrong in <head>: ${missing.join(', ')}`);
    return imageUrl;
  }

  /** P7-6c-2b: GET the very URL of og:image (not a fixed path): 200, image/png, 0 < size < 300 kB. Pages answers a missing file with 200 HTML. */
  async function ogImage(url: URL | undefined): Promise<void> {
    const name = 'WEB og:image served';
    if (url === undefined) return add('FAIL', name, 'og:image is missing in <head> or not an absolute https URL: not fetched');
    let r: Res;
    try {
      r = await get(url.origin, url.pathname + url.search, {}, o.timeoutMs);
    } catch (e) {
      return add('FAIL', name, `${url.pathname}: no answer: ${(e as Error).message}`);
    }
    const type = header(r, 'content-type') ?? '';
    const declared = header(r, 'content-length');
    const size = declared !== undefined && /^[0-9]{1,12}$/.test(declared) ? Number(declared) : r.bytes;
    ok(r.status === 200 && type.toLowerCase().startsWith('image/png') && size > 0 && size < OG_IMAGE_MAX_BYTES, name,
      `${url.pathname}: status ${r.status}; ${type === '' ? 'no content-type' : type}; ${size} bytes${declared === undefined ? ' received (no Content-Length)' : ''} (limit: under ${OG_IMAGE_MAX_BYTES})`);
  }

  /** deployment.sepolia.json: the chain, and an https keyless bare-origin RPC; returns that RPC origin (for the CSP check) */
  async function runtimeFile(grab: (p: string) => Promise<Res | undefined>): Promise<string | undefined> {
    const r = await grab('/deployment.sepolia.json');
    let rpc: string | undefined;
    if (r !== undefined) {
      const b = json(r);
      const rpcUrl = isObj(b) ? b['rpcUrl'] : undefined;
      let u: URL | undefined;
      try {
        u = typeof rpcUrl === 'string' ? new URL(rpcUrl) : undefined;
      } catch { /* refused below */ }
      const bareUrl = u !== undefined && u.protocol === 'https:' && u.pathname === '/' && u.search === '' && u.username === '' && u.password === '' ? u : undefined;
      const bare = bareUrl !== undefined;
      rpc = bareUrl?.origin;
      ok(r.status === 200 && isObj(b) && String(b['chainId']) === o.chainId && bare, 'WEB /deployment.sepolia.json', `status ${r.status}; chain ${isObj(b) ? String(b['chainId']) : 'not JSON'}; RPC ${bare ? `a bare https origin (${bareUrl.hostname})` : 'missing, not https, or not a bare origin (it must carry no key)'}`);
    }
    const local = await grab('/deployment.local.json');
    if (local !== undefined) {
      const b = json(local);
      ok(!(local.status === 200 && isObj(b) && b['chainId'] !== undefined), 'WEB the local deployment file is not served', `status ${local.status}; ${isObj(b) ? 'it is JSON with a chain: the local build leaked into the hosted site' : 'not a deployment file'}`);
    }
    return rpc;
  }

  function webHeaders(home: Res, rpcOrigin: string | undefined): void {
    const csp = cspOf(header(home, 'content-security-policy'));
    const connect = csp.get('connect-src');
    const want = rpcOrigin === undefined ? undefined : ["'self'", o.apiUrl, rpcOrigin, SEPOLIA_LOGS_RPC_ORIGIN];
    ok(want !== undefined && sameList(connect, want), 'WEB CSP connect-src', want === undefined ? `cannot compare (no RPC origin); got ${(connect ?? ['missing']).join(' ')}` : `exactly 'self' <this API> <the RPC origin> ${SEPOLIA_LOGS_RPC_ORIGIN}; got ${(connect ?? ['missing']).join(' ')}`);
    const strict: ReadonlyArray<readonly [string, string[]]> = [['default-src', ["'self'"]], ['script-src', ["'self'"]], ['style-src', ["'self'"]], ['object-src', ["'none'"]], ['base-uri', ["'none'"]], ['form-action', ["'none'"]], ['frame-ancestors', ["'none'"]]];
    const bad = strict.filter(([d, s]) => !sameList(csp.get(d), s)).map(([d]) => d);
    ok(bad.length === 0, 'WEB CSP other directives', bad.length === 0 ? "script/style/default 'self', object/base/form/frame none" : `not the strict value: ${bad.join(', ')}`);
    const loose = [...csp.values()].flat().filter((s) => s === '*' || /unsafe-|^https?:$|^data:$/.test(s) && !csp.get('img-src')?.includes(s));
    ok(loose.length === 0, 'WEB CSP has no wildcard or unsafe source', loose.length === 0 ? 'none' : `found: ${loose.join(' ')}`);
    const others: ReadonlyArray<readonly [string, (v: string | undefined) => boolean]> = [
      ['x-content-type-options', (v) => v === 'nosniff'], ['x-frame-options', (v) => v === 'DENY'], ['referrer-policy', (v) => v === 'no-referrer'], ['permissions-policy', (v) => v !== undefined && v.includes('camera=()') && v.includes('geolocation=()')],
    ];
    const missing = others.filter(([n, f]) => !f(header(home, n))).map(([n]) => n);
    ok(missing.length === 0, 'WEB security headers', missing.length === 0 ? 'nosniff, DENY, no-referrer, Permissions-Policy' : `wrong or missing: ${missing.join(', ')}`);
  }

  /** the built script names this API: the page was built for it (a wrong build variable would otherwise only show in a browser) */
  async function bundle(home: Res, grab: (p: string) => Promise<Res | undefined>): Promise<void> {
    const src = /<script[^>]+src="(\/[^"]+\.js)"/.exec(home.body)?.[1];
    if (src === undefined) return void add('FAIL', 'WEB built script', 'index.html names no same-origin script');
    const js = await grab(src);
    if (js === undefined) return;
    const holds = js.body.includes(o.apiUrl);
    ok(js.status === 200 && holds, 'WEB the built script holds this API origin', holds ? 'yes' : `no (status ${js.status}): the web app was built for another API: rebuild with VITE_LIQSENTRY_API_URL set to this origin`);
  }

  return checks;
}

export const exitCode = (checks: readonly Check[]): number => (checks.some((c) => c.status === 'FAIL') ? 1 : 0);

async function main(argv: string[]): Promise<number> {
  const o = parseArgs(argv);
  process.stdout.write(`smoke-hosted: API ${o.apiUrl}  WEB ${o.webUrl}  chain ${o.chainId}  (GET only)\n`);
  const checks = await runSmoke(o, (c) => process.stdout.write(`${c.status.padEnd(4)} ${c.name}: ${c.detail}\n`));
  const n = (s: Status): number => checks.filter((c) => c.status === s).length;
  process.stdout.write(`summary: ${n('PASS')} PASS, ${n('FAIL')} FAIL, ${n('WARN')} WARN, ${n('INFO')} INFO\n`);
  process.stdout.write(`${JSON.stringify({ done: true, pass: n('PASS'), fail: n('FAIL'), warn: n('WARN') })}\n`);
  return exitCode(checks);
}

if (import.meta.main) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e: unknown) => {
    if (e instanceof SmokeUsageError) {
      process.stdout.write(`${JSON.stringify({ done: false, error: 'usage', message: e.message })}\n`);
      process.exit(2);
    }
    process.stdout.write(`${JSON.stringify({ done: false, error: 'failed' })}\n`);
    process.exit(1);
  });
}
