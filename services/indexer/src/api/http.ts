/**
 * The HTTP shell around handleApi: node:http only. GET only (anything else is 405 with Allow), URL and header size limits (414 / 431),
 * a header/request timeout, a per-client token bucket (429 + Retry-After; the client is the TCP peer, or with trustedProxyHops = N > 0
 * the N-th X-Forwarded-For entry from the right, see client-ip.ts; never the client-written left part),
 * CORS for ONE configured origin, fixed security headers and JSON bodies for every outcome, including the ones node answers itself.
 * Stateless: nothing is kept between requests except the rate-limit buckets.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { clientKey } from './client-ip.ts';
import { ApiError, errorBody, httpStatus } from './errors.ts';
import { bareMeta } from './meta.ts';
import type { TokenBuckets } from './ratelimit.ts';
import { MAX_QUERY_BYTES } from './validate.ts';

export type Handled = { status: number; body: unknown; headers?: Record<string, string> };
export type ServerOptions = {
  handle: (path: string, query: string, requestId: string) => Promise<Handled>;
  limiter: TokenBuckets;
  /** the one browser origin allowed to read the API (CORS) */
  allowOrigin: string;
  /** reverse proxies in front of the API that append to X-Forwarded-For (LIQSENTRY_TRUSTED_PROXY_HOPS); 0 / absent = the TCP peer */
  trustedProxyHops?: number;
  maxHeaderBytes?: number;
  headerTimeoutMs?: number;
  requestTimeoutMs?: number;
};

/** a path is at most ~100 characters; this leaves room for it on top of the longest query the validator accepts */
export const MAX_URL_CHARS = MAX_QUERY_BYTES + 256;

/**
 * The one source of the security headers (B2-03): every answer gets exactly these, the ones `send` writes and the raw ones the
 * clientError path writes on the socket (431 / malformed 400), so the two can no longer drift apart.
 */
const SECURITY: Readonly<Record<string, string>> = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
});
export const securityHeaders = (): Record<string, string> => ({ ...SECURITY });

function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string>): void {
  const text = JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
  res.writeHead(status, { ...extra, ...securityHeaders(), 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

const reject = (code: ConstructorParameters<typeof ApiError>[0], message: string, details?: { field?: string; reason?: string }, retryAfterSec?: number) =>
  new ApiError(code, message, details, retryAfterSec);

export function createApiServer(o: ServerOptions): Server {
  const server = createServer({ maxHeaderSize: o.maxHeaderBytes ?? 8192, requestTimeout: o.requestTimeoutMs ?? 5_000, headersTimeout: o.headerTimeoutMs ?? 5_000, keepAliveTimeout: 5_000, connectionsCheckingInterval: 250 }, (req, res) => {
    void serve(o, req, res);
  });
  server.on('clientError', (err: NodeJS.ErrnoException, socket) => {
    if (!socket.writable) return void socket.destroy();
    const big = err.code === 'HPE_HEADER_OVERFLOW';
    const e = big ? reject('HEADERS_TOO_LARGE', 'the request headers are too large') : reject('INVALID_INPUT', 'the request is not valid HTTP', { field: 'request', reason: 'malformed' });
    const body = JSON.stringify(errorBody(e, randomUUID(), bareMeta('NOT_CHECKED')));
    const head = Object.entries({ ...securityHeaders(), 'Content-Length': String(Buffer.byteLength(body)), Connection: 'close' }).map(([k, v]) => `${k}: ${v}\r\n`).join('');
    socket.end(`HTTP/1.1 ${httpStatus(e.code)} ${big ? 'Request Header Fields Too Large' : 'Bad Request'}\r\n${head}\r\n${body}`);
  });
  return server;
}

async function serve(o: ServerOptions, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const requestId = randomUUID();
  const cors: Record<string, string> = { Vary: 'Origin' };
  if (req.headers.origin === o.allowOrigin) Object.assign(cors, { 'Access-Control-Allow-Origin': o.allowOrigin, 'Access-Control-Allow-Methods': 'GET' });
  const answer = (e: ApiError, extra: Record<string, string> = {}): void =>
    send(res, httpStatus(e.code), errorBody(e, requestId, bareMeta('NOT_CHECKED')), { ...cors, ...extra, ...(e.retryAfterSec === undefined ? {} : { 'Retry-After': String(e.retryAfterSec) }) });
  try {
    req.resume(); // a GET has no body we want; drain it so the connection can be reused
    const url = req.url ?? '';
    if (req.method !== 'GET') return answer(reject('METHOD_NOT_ALLOWED', 'only GET is supported'), { Allow: 'GET' });
    if (url.length > MAX_URL_CHARS) return answer(reject('URI_TOO_LONG', 'the URL is too long'));
    const taken = o.limiter.take(clientKey(req.socket.remoteAddress, req.headers['x-forwarded-for'], o.trustedProxyHops ?? 0));
    if (!taken.ok) return answer(reject('RATE_LIMITED', 'too many requests, slow down', undefined, taken.retryAfterSec));
    const cut = url.indexOf('?');
    const r = await o.handle(cut < 0 ? url : url.slice(0, cut), cut < 0 ? '' : url.slice(cut + 1), requestId);
    send(res, r.status, r.body, { ...cors, ...r.headers });
  } catch {
    if (!res.headersSent) send(res, 500, { error: { code: 'INTERNAL', message: 'internal error', requestId, retryable: false }, meta: bareMeta('UNKNOWN') }, cors);
    else res.destroy();
  }
}

/** stop accepting, let requests in flight finish for `graceMs`, then cut what is left */
export function stopServer(server: Server, graceMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => server.closeAllConnections(), graceMs);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
    server.closeIdleConnections();
  });
}
