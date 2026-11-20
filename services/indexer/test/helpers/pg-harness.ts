/**
 * Throwaway PostgreSQL 17 for DB tests, started through infra/docker/compose.indexer.yml under a
 * unique compose project (liqsentry-p6-<rand>), bound to 127.0.0.1 only. The password is generated
 * at runtime and passed through the process environment (no .env file is read or written).
 * stop() runs `docker compose down -v` for that project only (container + volume removed).
 * No Docker => throws "BLOCKED: ..." (the test FAILS, it is never skipped).
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, type ClientConfig } from 'pg';
import { REPO_ROOT } from '../../src/chain/event-sources.ts';
import { freePort } from './anvil.ts';

const COMPOSE_FILE = join(REPO_ROOT, 'infra/docker/compose.indexer.yml');

export type PgServer = { config: ClientConfig; image: string; stop: () => void };

export function pinnedImage(): string {
  const yml = readFileSync(join(REPO_ROOT, 'infra/docker/compose.indexer.yml'), 'utf8');
  const m = /^\s*image:\s*(postgres:\S+@sha256:[0-9a-f]{64})\s*$/m.exec(yml);
  if (!m) throw new Error('compose.indexer.yml: postgres image must be pinned as tag@sha256:<digest>');
  return m[1] as string;
}

function docker(args: string[], env: Record<string, string> = {}): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).trim();
}

export async function startPg(fromPort = 55500): Promise<PgServer> {
  try {
    docker(['compose', 'version', '--short']);
    docker(['version', '--format', '{{.Server.Version}}']);
  } catch {
    throw new Error('BLOCKED: docker compose not available (start Docker and enable WSL integration)');
  }
  const image = pinnedImage();
  const port = await freePort(fromPort);
  const project = `liqsentry-p6-${randomBytes(4).toString('hex')}`;
  const password = randomBytes(18).toString('base64url');
  const env = { LIQSENTRY_PG_PASSWORD: password, LIQSENTRY_PG_PORT: String(port) };
  const base = ['compose', '-p', project, '-f', COMPOSE_FILE];
  const stop = () => {
    try { docker([...base, 'down', '-v', '--timeout', '5'], env); } catch { /* already gone */ }
  };
  try {
    docker([...base, 'up', '-d'], env);
  } catch (e) {
    stop();
    throw e;
  }
  const config: ClientConfig = { host: '127.0.0.1', port, user: 'liqsentry', password, database: 'liqsentry', connectionTimeoutMillis: 2000 };
  for (let i = 0; i < 120; i++) {
    const c = new Client(config);
    c.on('error', () => undefined);
    try {
      await c.connect();
      await c.query('SELECT 1');
      await c.end();
      return { config, image, stop };
    } catch {
      await c.end().catch(() => undefined);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  stop();
  throw new Error('postgres did not become ready in 60 s');
}

export async function connect(config: ClientConfig, appName: string): Promise<Client> {
  const c = new Client({ ...config, application_name: appName });
  c.on('error', () => undefined);
  await c.connect();
  return c;
}
