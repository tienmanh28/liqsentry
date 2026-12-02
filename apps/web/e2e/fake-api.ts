/**
 * A light fake of the indexer read API for the browser e2e: node:http only, no Docker, no PostgreSQL. It serves the web fixtures
 * (test/fixtures/api.ts: the real response shapes, checked against the real API by the indexer contract test) and lets a test switch
 * the situation: sync state, a failing route, a dataset revision change, hostile text, a wrong-schema answer, a dead connection.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { CHAIN_ID, DEPLOYMENT_ID, OWNER, POOL_ID, envelope, errorBodyFixture, liquidityItem, metaFixture, poolItem, positionItem, single, swapItem, syncFixture } from '../test/fixtures/api.ts';

type Json = Record<string, unknown>;
export const FAKE_PORT = 8787;
export const WEB_ORIGIN = 'http://127.0.0.1:5318';
export const HOSTILE = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';

export type Fail = { status: number; body: unknown; headers?: Record<string, string> };
type Overrides = { syncStatus?: string; worker?: Json; [k: string]: unknown };

export class FakeApi {
  private server: Server | undefined;
  /** the web origin allowed by CORS (the CSP spec serves the app from its own static host) */
  private readonly webOrigin: string;
  constructor(webOrigin: string = WEB_ORIGIN) {
    this.webOrigin = webOrigin;
  }
  revision = 7;
  total = 45;
  meta: Overrides = {};
  syncFail: Fail | null = null;
  dataFail: Fail | null = null;
  down = false;
  wrongSchema = false;
  hostile = false;
  hits: string[] = [];

  reset(): void {
    this.revision = 7;
    this.total = 45;
    this.meta = {};
    this.syncFail = null;
    this.dataFail = null;
    this.down = false;
    this.wrongSchema = false;
    this.hostile = false;
    this.hits = [];
  }

  /** a new dataset revision: cursors issued before it are answered 409 STALE_CURSOR */
  bump(): void {
    this.revision += 1;
  }

  private fullMeta(): Json {
    const { worker, ...rest } = this.meta;
    return metaFixture({ ...rest, datasetRevision: String(this.revision), ...(worker === undefined ? {} : { worker }) } as Overrides);
  }

  private fail(res: ServerResponse, f: Fail): void {
    send(res, f.status, f.body, f.headers);
  }

  private page<T>(url: URL, make: (i: number) => T): { data: T[]; next: string | null } | 'stale' {
    const cur = url.searchParams.get('cursor');
    let from = 0;
    if (cur !== null) {
      const m = /^r(\d+)\.(\d+)$/.exec(cur);
      if (m === null || Number(m[1]) !== this.revision) return 'stale';
      from = Number(m[2]);
    }
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const to = Math.min(this.total, from + limit);
    return { data: Array.from({ length: to - from }, (_, k) => make(from + k)), next: to < this.total ? `r${this.revision}.${to}` : null };
  }

  private route(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${FAKE_PORT}`);
    this.hits.push(`${url.pathname}${url.search}`);
    if (this.down) return void req.socket.destroy();
    const path = url.pathname;
    if (path === '/v1/sync') {
      if (this.syncFail !== null) return this.fail(res, this.syncFail);
      const w = this.fullMeta()['worker'] as Json;
      const s = syncFixture({ status: this.meta.syncStatus ?? 'READY', workerStatus: w['status'], datasetRevision: String(this.revision) });
      return send(res, 200, single(s, this.hostileMeta()));
    }
    if (this.dataFail !== null) return this.fail(res, this.dataFail);
    const meta = this.hostileMeta();
    const limitOf = (url: URL) => Number(url.searchParams.get('limit') ?? 20);
    const reply = <T>(make: (i: number) => T) => {
      const p = this.page(url, make);
      if (p === 'stale') return send(res, 409, errorBodyFixture('STALE_CURSOR', 'the data changed since the cursor was issued', { meta }));
      send(res, 200, envelope(p.data, { next: p.next, limit: limitOf(url), meta }));
    };
    if (path === '/v1/pools') return send(res, 200, envelope(this.total === 0 ? [] : [poolItem()], { meta }));
    if (path === `/v1/pools/${POOL_ID}/swaps`) {
      return reply((i) => (this.wrongSchema && i === 1 ? swapItem(i, { eventSender: HOSTILE }) : swapItem(i)));
    }
    if (path === `/v1/pools/${POOL_ID}/liquidity`) return reply((i) => liquidityItem(i));
    if (path === '/v1/positions') {
      const owner = url.searchParams.get('owner');
      return reply((i) => positionItem(i + 1, { owner: owner ?? OWNER }));
    }
    send(res, 404, errorBodyFixture('NOT_FOUND', 'no such route', { meta }));
  }

  private hostileMeta(): Json {
    const m = this.fullMeta();
    if (!this.hostile) return m;
    return {
      ...m,
      worker: { ...(m['worker'] as Json), errorClass: HOSTILE },
      methodology: { volume: HOSTILE, [HOSTILE]: 'key text' },
    };
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', this.webOrigin);
      res.setHeader('Vary', 'Origin');
      this.route(req, res);
    });
    await new Promise<void>((ok, bad) => {
      this.server?.once('error', bad);
      this.server?.listen(FAKE_PORT, '127.0.0.1', ok);
    });
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise<void>((ok) => (this.server === undefined ? ok() : this.server.close(() => ok())));
  }
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), ...headers });
  res.end(text);
}

export const IDS = { chainId: CHAIN_ID, deploymentId: DEPLOYMENT_ID, poolId: POOL_ID };
