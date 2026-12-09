/**
 * Security headers of the static web build (P7-1 gate 1, FB4-N2). `public/_headers` (Cloudflare Pages format) is the one source:
 * the build fills its origin tokens (vite.config.ts), the unit test checks its directives and the CSP browser test serves the app
 * with exactly these headers. Node-side only; nothing here is bundled into the app.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveBaseUrl } from '../src/lib/indexer/client.ts';

export const HEADERS_TEMPLATE = join(import.meta.dirname, '..', 'public', '_headers');
export const API_TOKEN = '__LIQSENTRY_API_ORIGIN__';
export const RPC_TOKEN = '__LIQSENTRY_RPC_ORIGIN__';
/** P7-6c-1: the RPC of the LP inventory scan (eth_getLogs over history), hosted build only; dropped when absent or equal to the RPC origin */
export const LOGS_RPC_TOKEN = '__LIQSENTRY_LOGS_RPC_ORIGIN__';
/** the RPC of a local devstack (scripts/devstack.ts starts at this port); a deployed build sets LIQSENTRY_WEB_RPC_URL */
export const DEFAULT_RPC_URL = 'http://127.0.0.1:8545';

export type BuildOrigins = { readonly api: string; readonly rpc: string; readonly logs?: string | undefined };
export type HeaderRule = { readonly pattern: string; readonly headers: ReadonlyArray<readonly [string, string]> };

/** the origin of an http(s) URL, or an error naming the setting: never a path, query, credentials or anything a CSP could misread */
export function originOf(raw: string, what: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`${what} is not a URL`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`${what} must be http or https`);
  if (u.username !== '' || u.password !== '') throw new Error(`${what} must not carry credentials`);
  if (!/^https?:\/\/[A-Za-z0-9.\-[\]:]+$/.test(u.origin)) throw new Error(`${what} has an unexpected origin`);
  return u.origin;
}

/** origins from the build environment; the API one goes through the app's own resolveBaseUrl, so the CSP and the client never differ */
export function buildOrigins(env: { VITE_LIQSENTRY_API_URL?: string | undefined; LIQSENTRY_WEB_RPC_URL?: string | undefined }): BuildOrigins {
  const api = originOf(resolveBaseUrl({ VITE_LIQSENTRY_API_URL: env.VITE_LIQSENTRY_API_URL }), 'VITE_LIQSENTRY_API_URL');
  const rawRpc = env.LIQSENTRY_WEB_RPC_URL;
  const rpc = originOf(rawRpc === undefined || rawRpc === '' ? DEFAULT_RPC_URL : rawRpc, 'LIQSENTRY_WEB_RPC_URL');
  return { api, rpc };
}

/** the logs RPC origin that goes into connect-src: none when it is absent or the RPC origin itself (one source, never twice) */
export function extraLogsOrigin(o: BuildOrigins): string | undefined {
  if (o.logs === undefined) return undefined;
  const logs = originOf(o.logs, 'logs RPC origin');
  return logs === originOf(o.rpc, 'RPC origin') ? undefined : logs;
}

/** fills the three tokens (the logs one may be dropped, see extraLogsOrigin); refuses a template without them and any token left over */
export function renderHeaders(template: string, o: BuildOrigins): string {
  for (const tok of [API_TOKEN, RPC_TOKEN, LOGS_RPC_TOKEN]) if (!template.includes(tok)) throw new Error(`_headers: ${tok} missing`);
  const logs = extraLogsOrigin(o);
  const out = template
    .split(` ${LOGS_RPC_TOKEN}`).join(logs === undefined ? '' : ` ${logs}`)
    .split(API_TOKEN).join(originOf(o.api, 'API origin'))
    .split(RPC_TOKEN).join(originOf(o.rpc, 'RPC origin'));
  if (/__LIQSENTRY_[A-Z_]*__/.test(out)) throw new Error('_headers: unfilled token');
  return out;
}

export const readTemplate = (): string => readFileSync(HEADERS_TEMPLATE, 'utf8');

/** Cloudflare Pages `_headers`: an unindented URL pattern, then indented `Name: value` lines; `#` lines are comments */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: { pattern: string; headers: [string, string][] }[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), headers: [] });
      continue;
    }
    const rule = rules.at(-1);
    const i = line.indexOf(':');
    if (rule === undefined || i < 0) throw new Error(`_headers: bad line ${JSON.stringify(line)}`);
    rule.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return rules;
}

/** headers for one path: rules whose pattern is the path or a `prefix*` of it, in file order */
export function headersFor(rules: readonly HeaderRule[], path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rules) {
    const match = r.pattern.endsWith('*') ? path.startsWith(r.pattern.slice(0, -1)) : path === r.pattern;
    if (match) for (const [k, v] of r.headers) out[k] = v;
  }
  return out;
}

/** directive -> sources (directive names lower-cased; a repeated directive is an error, CSP would ignore the second) */
export function parseCsp(value: string): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const part of value.split(';')) {
    const [name, ...src] = part.trim().split(/\s+/);
    if (name === undefined || name === '') continue;
    const k = name.toLowerCase();
    if (m.has(k)) throw new Error(`CSP: duplicate ${k}`);
    m.set(k, src);
  }
  return m;
}

/** a CSP value with one source removed from one directive (used by the browser test's red canary) */
export function withoutSource(csp: string, directive: string, source: string): string {
  return csp
    .split(';')
    .map((p) => {
      const [name, ...src] = p.trim().split(/\s+/);
      return name === directive ? [name, ...src.filter((s) => s !== source)].join(' ') : p.trim();
    })
    .join('; ');
}
