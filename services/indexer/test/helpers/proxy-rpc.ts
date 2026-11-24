/**
 * Forwarding JSON-RPC proxy in front of a real node, for fault injection. Every request is forwarded unless the
 * current rule says otherwise: hang (never answers), truncate (answer cut mid-body), status500, a JSON-RPC error, a
 * side effect before forwarding, or rewrite the node's `result` before it is returned. Rules see the request and can match on method / params.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Req = { method: string; params: unknown[] };
export type Action =
  | { fault: 'hang' | 'truncate' | 'status500' }
  /** answer with this HTTP status (and headers) and no JSON-RPC body, e.g. 429 + Retry-After */
  | { http: { status: number; headers?: Record<string, string> } }
  | { result: (node: unknown) => unknown }
  | { params: (p: unknown[]) => unknown[] }
  /** answer with a JSON-RPC error object instead of asking the node */
  | { error: { code: number; message: string } }
  /** run a side effect (awaited), then forward the request unchanged */
  | { before: () => Promise<void> };
export type Rule = (r: Req) => Action | undefined;
export type Proxy = { url: string; setRule: (r: Rule | null) => void; calls: (method: string) => number; requests: (method: string) => unknown[][]; close: () => Promise<void> };

const readBody = (req: IncomingMessage) => new Promise<string>((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)); });

export async function startProxy(target: string): Promise<Proxy> {
  let rule: Rule | null = null;
  const counts = new Map<string, number>();
  const seen: Req[] = [];
  const sockets = new Set<import('node:net').Socket>();
  const server: Server = createServer(async (req, res) => {
    const body = JSON.parse(await readBody(req)) as { id: unknown; method: string; params: unknown[] };
    counts.set(body.method, (counts.get(body.method) ?? 0) + 1);
    seen.push({ method: body.method, params: body.params });
    const act = rule?.({ method: body.method, params: body.params });
    if (act !== undefined && 'fault' in act) {
      if (act.fault === 'hang') return;
      if (act.fault === 'status500') { res.statusCode = 500; res.end('boom'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.write('{"jsonrpc":"2.0","id":' + JSON.stringify(body.id) + ',"result":[{"blo');
      setTimeout(() => res.destroy(), 5);
      return;
    }
    if (act !== undefined && 'http' in act) {
      res.writeHead(act.http.status, act.http.headers ?? {});
      res.end('slow down');
      return;
    }
    if (act !== undefined && 'error' in act) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: act.error }));
      return;
    }
    if (act !== undefined && 'before' in act) await act.before();
    const params = act !== undefined && 'params' in act ? act.params(body.params) : body.params;
    const upstream = (await (await fetch(target, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, params }) })).json()) as { result?: unknown };
    if (act !== undefined && 'result' in act) upstream.result = act.result(upstream.result);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(upstream));
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    setRule: (r) => { rule = r; },
    calls: (m) => counts.get(m) ?? 0,
    requests: (m) => seen.filter((r) => r.method === m).map((r) => r.params),
    close: () => new Promise<void>((ok) => { for (const s of sockets) s.destroy(); server.close(() => ok()); }),
  };
}

/**
 * A node that is `lag()` blocks behind `real()`: eth_blockNumber says head - lag, every block above that is "not found"
 * (null). Every block it does return is the real one, so this is a slow node, not a different chain.
 * `chainId`: also lie about eth_chainId (to look like another network).
 */
export function laggingNode(real: () => bigint, lag: () => bigint, chainId?: bigint): Rule {
  return (r) => {
    const top = real() - lag();
    if (chainId !== undefined && r.method === 'eth_chainId') return { result: () => `0x${chainId.toString(16)}` };
    if (r.method === 'eth_blockNumber') return { result: () => `0x${top.toString(16)}` };
    if (r.method === 'eth_getBlockByNumber' && typeof r.params[0] === 'string' && r.params[0].startsWith('0x') && BigInt(r.params[0]) > top) return { result: () => null };
    return undefined;
  };
}
