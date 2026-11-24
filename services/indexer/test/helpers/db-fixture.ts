/**
 * Per-test PostgreSQL database inside the throwaway container: created, migrated with the real
 * runner, dropped at the end (WITH FORCE). The two application roles get a runtime-random password
 * (ALTER ROLE ... LOGIN) so tests connect as them for real. LIQSENTRY_MIGRATIONS_DIR lets the
 * mutation runs point at an altered copy of db/migrations without touching the repository.
 */
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Client, escapeIdentifier, escapeLiteral, type ClientConfig } from 'pg';
import { applyMigrations } from '../../src/db/migrate.ts';
import { connect, type PgServer } from './pg-harness.ts';

export const SERVICE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const MIGRATIONS_DIR = process.env['LIQSENTRY_MIGRATIONS_DIR'] ?? join(SERVICE_ROOT, 'db/migrations');
export type AppRole = 'indexer_writer' | 'api_reader';

export type TestDb = {
  name: string;
  config: ClientConfig;
  owner: Client;
  asRole: (role: AppRole) => Promise<Client>;
  /** connection URL for a child process (holds the throwaway password: never print it) */
  urlFor: (role: AppRole) => string;
  drop: () => Promise<void>;
};

export async function createDb(pg: PgServer, admin: Client, opts: { migrate?: boolean } = {}): Promise<TestDb> {
  const name = `lsq_${randomBytes(5).toString('hex')}`;
  await admin.query(`CREATE DATABASE ${escapeIdentifier(name)}`);
  const config = { ...pg.config, database: name };
  const owner = await connect(config, 'p6-owner');
  const open: Client[] = [owner];
  if (opts.migrate !== false) await applyMigrations(owner, MIGRATIONS_DIR);
  const password = randomBytes(18).toString('base64url');
  for (const role of ['indexer_writer', 'api_reader'] as const) {
    const exists = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    if (exists.rowCount) await admin.query(`ALTER ROLE ${role} LOGIN PASSWORD ${escapeLiteral(password)}`);
  }
  return {
    name,
    config,
    owner,
    asRole: async (role) => {
      const c = await connect({ ...config, user: role, password }, `p6-${role}`);
      open.push(c);
      return c;
    },
    urlFor: (role) => `postgres://${role}:${encodeURIComponent(password)}@${String(config.host)}:${String(config.port)}/${name}`,
    drop: async () => {
      await Promise.all(open.map((c) => c.end().catch(() => undefined)));
      await admin.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(name)} WITH (FORCE)`);
    },
  };
}

/** SQLSTATE of the error a statement raises, or null when it succeeds. */
export async function sqlState(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? 'NO_CODE';
  }
}
