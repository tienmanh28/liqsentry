/**
 * E2E-only static host for dist/ that adds the headers of a parsed `_headers` file to every response, like Cloudflare Pages:
 * a file that exists is served as is, any other path gets index.html (the app routes by path). Loopback only, GET/HEAD only,
 * no path outside dist/. A real HTTP server (not page.route) so Chrome sees a loopback document, as with `vite preview`.
 */
import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { headersFor, type HeaderRule } from '../scripts/security-headers.ts';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export class StaticHeadersServer {
  private server: Server | undefined;
  private readonly dir: string;
  private readonly port: number;
  rules: readonly HeaderRule[];
  constructor(dir: string, port: number, rules: readonly HeaderRule[]) {
    this.dir = dir;
    this.port = port;
    this.rules = rules;
  }

  get origin(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  private async file(path: string): Promise<string | undefined> {
    const p = normalize(join(this.dir, decodeURIComponent(path)));
    if (p !== this.dir && !p.startsWith(this.dir + sep)) return undefined;
    try {
      return (await stat(p)).isFile() ? p : undefined;
    } catch {
      return undefined;
    }
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      void (async () => {
        const path = new URL(req.url ?? '/', this.origin).pathname;
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405).end();
          return;
        }
        const f = (await this.file(path)) ?? join(this.dir, 'index.html');
        const body = await readFile(f);
        res.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', ...headersFor(this.rules, path) });
        res.end(req.method === 'HEAD' ? undefined : body);
      })().catch(() => res.writeHead(500).end());
    });
    await new Promise<void>((ok, bad) => {
      this.server?.once('error', bad);
      this.server?.listen(this.port, '127.0.0.1', ok);
    });
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise<void>((ok) => (this.server === undefined ? ok() : this.server.close(() => ok())));
  }
}
