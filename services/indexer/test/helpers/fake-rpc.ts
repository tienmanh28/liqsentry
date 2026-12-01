/** Scriptable loopback HTTP server for RPC-client tests: each request is answered by the next handler. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export type Handler = (req: { method: string; params: unknown[]; id: unknown }, res: ServerResponse, raw: IncomingMessage) => void;
export type FakeRpc = { url: string; hits: () => number; bodies: () => { method: string; params: unknown[] }[]; close: () => Promise<void> };

export const ok = (result: unknown): Handler => (r, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, result }));
};
export const httpStatus = (code: number): Handler => (_r, res) => { res.statusCode = code; res.end('nope'); };
export const rpcError = (code: number, message: string): Handler => (r, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, error: { code, message } }));
};
/** Sends the start of a JSON body, then kills the socket (a mid-stream failure). */
export const truncated: Handler = (_r, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"jsonrpc":"2.0","id":1,"res'); setTimeout(() => res.destroy(), 5); };
/** Never answers (until the server is closed). */
export const hang: Handler = () => undefined;

export async function startFakeRpc(handlers: Handler[], opts: { repeatLast?: boolean } = {}): Promise<FakeRpc> {
  let n = 0;
  const bodies: { method: string; params: unknown[] }[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { method: string; params: unknown[]; id: unknown };
      bodies.push({ method: body.method, params: body.params });
      const i = Math.min(n++, handlers.length - 1);
      const h = opts.repeatLast === false && n > handlers.length ? httpStatus(500) : (handlers[i] as Handler);
      h(body, res, req);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const addr = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${addr.port}`,
    hits: () => n,
    bodies: () => bodies,
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}

/** Answers by method name from a table; a value that is a function gets the params. Unknown method -> JSON-RPC error. */
export const byMethod = (table: Record<string, unknown | ((params: unknown[]) => unknown)>): Handler => (r, res) => {
  res.setHeader('content-type', 'application/json');
  if (!(r.method in table)) return void res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, error: { code: -32601, message: `no ${r.method}` } }));
  const v = table[r.method];
  res.end(JSON.stringify({ jsonrpc: '2.0', id: r.id, result: typeof v === 'function' ? (v as (p: unknown[]) => unknown)(r.params) : v }));
};
