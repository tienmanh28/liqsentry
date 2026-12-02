/**
 * TLS for every database connection of the indexer processes (worker, retire-namespace, API, audit-check, neon-smoke).
 * One switch, from the environment only:
 *   LIQSENTRY_DB_TLS = off      (default: a local Postgres, no TLS)
 *                    | verify   (TLS 1.2+, the server certificate must chain to the system CA store AND match the host name)
 * Fail-closed, so that the switch and the connection can never disagree:
 *  - any other value is an error (no "true", "require", "no-verify": a typo must not weaken the connection);
 *  - the connection string must not carry ssl options (sslmode, ssl, sslrootcert, ...): node-postgres lets them override
 *    the ssl setting of the config, so a copied provider URL could silently turn TLS off or switch verification off;
 *  - the libpq variables PGSSLMODE, PGSSLCERT, PGSSLKEY, PGSSLROOTCERT, PGSSLNEGOTIATION are refused for the same reason.
 * `off` is passed explicitly as ssl: false, so nothing in the ambient environment can enable or weaken TLS either.
 * Errors name the variable, never its value: a connection string holds the password.
 */
import { UsageError } from '../bin/usage-error.ts';

type Env = Record<string, string | undefined>;
export type DbSsl = false | { rejectUnauthorized: true; minVersion: 'TLSv1.2' };
export const DB_TLS_MODES = ['off', 'verify'] as const;
const PG_SSL_ENV = ['PGSSLMODE', 'PGSSLCERT', 'PGSSLKEY', 'PGSSLROOTCERT', 'PGSSLNEGOTIATION'] as const;
/** a query parameter of the URL that node-postgres would read as a TLS option */
const URL_SSL_PARAM = /[?&](ssl[a-z]*|uselibpqcompat)=/i;

export function resolveDbTls(env: Env): (typeof DB_TLS_MODES)[number] {
  const v = env['LIQSENTRY_DB_TLS'];
  if (v === undefined || v === '') return 'off';
  if ((DB_TLS_MODES as readonly string[]).includes(v)) return v as (typeof DB_TLS_MODES)[number];
  throw new UsageError(`LIQSENTRY_DB_TLS: one of ${DB_TLS_MODES.join(', ')} expected`);
}

/** The `ssl` member for a pg Client/Pool config. `urlVar` is the NAME of the variable that holds `url` (used in messages only). */
export function resolveDbSsl(env: Env, urlVar: string, url: string): DbSsl {
  const mode = resolveDbTls(env);
  const ambient = PG_SSL_ENV.find((n) => env[n] !== undefined && env[n] !== '');
  if (ambient !== undefined) throw new UsageError(`${ambient} is set: not accepted, TLS is chosen by LIQSENTRY_DB_TLS only`);
  if (URL_SSL_PARAM.test(url)) throw new UsageError(`${urlVar}: ssl options in the connection string (sslmode, ssl, sslrootcert, ...) are not accepted; remove them and set LIQSENTRY_DB_TLS`);
  return mode === 'verify' ? { rejectUnauthorized: true, minVersion: 'TLSv1.2' } : false;
}
