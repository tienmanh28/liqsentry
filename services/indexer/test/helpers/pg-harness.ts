/**
 * Throwaway PostgreSQL 17 for DB tests: starts its OWN container (name liqsentry-p6-pg-<rand>),
 * bound to 127.0.0.1 only, with a password generated at runtime and never written anywhere.
 * The image (tag + digest) is read from infra/docker/compose.indexer.yml (single pin).
 * Only the container started here is removed. No Docker => throws "BLOCKED: ..." (the test FAILS,
 * it is never skipped, so a missing database cannot look like a pass).
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, type ClientConfig } from 'pg';
import { REPO_ROOT } from '../../src/chain/event-sources.ts';
import { freePort } from './anvil.ts';

export type PgServer = { config: ClientConfig; image: string; stop: () => void };

export function pinnedImage(): string {
  const yml = readFileSync(join(REPO_ROOT, 'infra/docker/compose.indexer.yml'), 'utf8');
  const m = /^\s*image:\s*(postgres:\S+@sha256:[0-9a-f]{64})\s*$/m.exec(yml);
  if (!m) throw new Error('compose.indexer.yml: postgres image must be pinned as tag@sha256:<digest>');
  return m[1] as string;
}

function docker(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export async function startPg(fromPort = 55500): Promise<PgServer> {
  try {
    docker(['version', '--format', '{{.Server.Version}}']);
  } catch {
    throw new Error('BLOCKED: docker not available (start Docker Desktop and enable WSL integration)');
  }
  const image = pinnedImage();
  const port = await freePort(fromPort);
  const name = `liqsentry-p6-pg-${randomBytes(4).toString('hex')}`;
  const password = randomBytes(18).toString('base64url');
  docker(['run', '-d', '--rm', '--name', name, '-p', `127.0.0.1:${port}:5432`, '--memory', '512m',
    '-e', `POSTGRES_PASSWORD=${password}`, '-e', 'POSTGRES_USER=liqsentry', '-e', 'POSTGRES_DB=liqsentry', image]);
  const stop = () => {
    try { docker(['rm', '-f', name]); } catch { /* already gone */ }
  };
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
  throw new Error('postgres container did not become ready in 60 s');
}

export async function connect(config: ClientConfig, appName: string): Promise<Client> {
  const c = new Client({ ...config, application_name: appName });
  c.on('error', () => undefined);
  await c.connect();
  return c;
}
