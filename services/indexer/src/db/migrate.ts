/**
 * Minimal forward-only migration runner (no framework).
 *  - files: db/migrations/NNNN_name.sql, applied in file-name order, each inside ONE transaction;
 *  - schema_migrations records version + SHA-256 of the file bytes;
 *  - a migration that was applied and whose file changed (or vanished) is refused;
 *  - a new file that sorts before an applied one is refused (no out-of-order history);
 *  - a session advisory lock serialises concurrent runners.
 * Migration files must not contain BEGIN/COMMIT. They run with search_path = indexer, pg_catalog,
 * so object names in them are unqualified; function bodies set their own search_path.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Client } from 'pg';

const FILE_RE = /^(\d{4}_[a-z0-9_]+)\.sql$/;
const LOCK_KEY = 0x4c51_4d47; // "LQMG": migration lock, distinct from the writer lock

export class MigrationError extends Error {
  override name = 'MigrationError';
}

type Migration = { version: string; sql: string; checksum: string };

async function loadMigrations(dir: string): Promise<Migration[]> {
  const sqlFiles = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const out: Migration[] = [];
  for (const f of sqlFiles) {
    const m = FILE_RE.exec(f);
    if (!m) throw new MigrationError(`bad migration file name "${f}" (want NNNN_name.sql, lowercase)`);
    const bytes = await readFile(join(dir, f));
    out.push({ version: m[1] as string, sql: bytes.toString('utf8'), checksum: createHash('sha256').update(bytes).digest('hex') });
  }
  return out;
}

/** Applies pending migrations and returns the versions applied by THIS call (empty = no-op). */
export async function applyMigrations(client: Client, dir: string): Promise<string[]> {
  const files = await loadMigrations(dir);
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    await client.query('CREATE SCHEMA IF NOT EXISTS indexer');
    await client.query(`CREATE TABLE IF NOT EXISTS indexer.schema_migrations (
      version    TEXT PRIMARY KEY CHECK (version ~ '^[0-9]{4}_[a-z0-9_]+$'),
      checksum   TEXT NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const rows = await client.query<{ version: string; checksum: string }>('SELECT version, checksum FROM indexer.schema_migrations ORDER BY version');
    const done = new Map(rows.rows.map((r) => [r.version, r.checksum]));
    const known = new Set(files.map((f) => f.version));
    for (const v of done.keys()) if (!known.has(v)) throw new MigrationError(`applied migration ${v} is missing from ${dir}`);
    const lastApplied = [...done.keys()].sort().at(-1) ?? '';
    const applied: string[] = [];
    for (const f of files) {
      const have = done.get(f.version);
      if (have !== undefined) {
        if (have !== f.checksum) throw new MigrationError(`checksum mismatch for applied migration ${f.version}: file changed after it was applied`);
        continue;
      }
      if (f.version < lastApplied) throw new MigrationError(`migration ${f.version} is older than the last applied ${lastApplied} (out of order)`);
      await client.query('BEGIN');
      try {
        await client.query('SET LOCAL search_path = indexer, pg_catalog');
        await client.query(f.sql);
        await client.query('INSERT INTO indexer.schema_migrations (version, checksum) VALUES ($1, $2)', [f.version, f.checksum]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      }
      applied.push(f.version);
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
  }
}
