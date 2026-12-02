/**
 * How scripts/neon-smoke.ts reports a fatal error (P7-2b). Pure: no I/O, so it is unit-tested without a database.
 * The output never carries the connection string, host, password or the server's message: a UsageError / MigrationError message
 * (written by this repository), otherwise an error name and a SQLSTATE only. The one addition is a STATIC hint for SQLSTATE 42501.
 */
import { UsageError } from '../bin/usage-error.ts';
import { MigrationError } from './migrate.ts';

/** printed for SQLSTATE 42501 (insufficient privilege); fixed text, built from nothing that came from the server */
export const HINT_42501 =
  'hint: SQLSTATE 42501 (insufficient privilege) while migrating a hosted Postgres: see services/indexer/README.md, section "Hosted Postgres bootstrap (verified on Neon, 02/12/2026)".';

export type Fatal = { exit: 2 | 3; json: Record<string, unknown>; hint?: string };

export function describeFatal(e: unknown): Fatal {
  if (e instanceof UsageError) return { exit: 2, json: { ok: false, error: 'usage', message: e.message } };
  if (e instanceof MigrationError) return { exit: 3, json: { ok: false, error: 'MigrationError', message: e.message } };
  const err = (typeof e === 'object' && e !== null ? e : {}) as { name?: string; code?: string };
  return {
    exit: 3,
    json: { ok: false, error: err.name ?? 'Error', ...(err.code === undefined ? {} : { code: err.code }) }, // exactly what the script printed before the hint existed
    ...(err.code === '42501' ? { hint: HINT_42501 } : {}),
  };
}
