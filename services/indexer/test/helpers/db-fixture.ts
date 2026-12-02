/**
 * Per-test PostgreSQL database inside the throwaway container: created, migrated with the real
 * runner, dropped at the end (WITH FORCE). The two application roles get a runtime-random password
 * (ALTER ROLE ... LOGIN) so tests connect as them for real. The roles are CLUSTER-wide: one password per PostgreSQL
 * server (set again with the same value for every new database), so any
 * number of databases created at the same time can all log in (before, the last ALTER ROLE won and the other
 * fixture got "password authentication failed"; see test/db/fixture-roles.pg.ts). LIQSENTRY_MIGRATIONS_DIR lets the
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

const rolePassword = new WeakMap<PgServer, string>();
/** Test-only advisory lock key ("LSQ" + 0x01): distinct from the runner's own LQMG key; the same value in every process that shares a cluster. */
const MIGRATE_GATE_KEY = 0x4c53_5101;

export async function createDb(pg: PgServer, admin: Client, opts: { migrate?: boolean } = {}): Promise<TestDb> {
  // Assigned before the first await: databases created at the same time agree on the one password of the cluster.
  const password = rolePassword.get(pg) ?? randomBytes(18).toString('base64url');
  rolePassword.set(pg, password);
  const name = `lsq_${randomBytes(5).toString('hex')}`;
  await admin.query(`CREATE DATABASE ${escapeIdentifier(name)}`);
  const config = { ...pg.config, database: name };
  const owner = await connect(config, 'p6-owner');
  const open: Client[] = [owner];
  // Migrations 0007/0008 create the CLUSTER-wide roles with check-then-create (IF NOT EXISTS ... CREATE ROLE), and the
  // runner's advisory lock only covers one database, so two fixtures migrating at once on a cluster without the roles
  // can fail with 23505 (pg_authid_rolname_index). Serialise "migrate + set role passwords" with a session advisory lock on
  // a DEDICATED connection to the maintenance database (the key space of advisory locks is per database, and the shared
  // `admin` session would not exclude itself: advisory locks are re-entrant inside one session).
  const gate = await connect(pg.config, 'p7-migrate-gate');
  try {
    await gate.query('SELECT pg_advisory_lock($1)', [MIGRATE_GATE_KEY]);
    if (opts.migrate !== false) await applyMigrations(owner, MIGRATIONS_DIR);
    for (const role of ['indexer_writer', 'api_reader'] as const) {
      const exists = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
      if (exists.rowCount) await admin.query(`ALTER ROLE ${role} LOGIN PASSWORD ${escapeLiteral(password)}`);
    }
  } finally {
    await gate.end().catch(() => undefined); // ending the session releases the lock, also after an error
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
