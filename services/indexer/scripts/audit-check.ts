/**
 * Operator check of the append-only audit_log (P7-2): "did anything leave a trace since the last time I looked?"
 *   LIQSENTRY_OWNER_DATABASE_URL=postgres://<owner role>:...@host:port/db  node scripts/audit-check.ts <confirmed-id>
 * <confirmed-id> is the audit_log id you have already reviewed (0 = nothing reviewed yet). The script counts the rows
 * with a higher id and prints the newest 5 of them. Run it again with the printed maxId once you have looked at them.
 *
 * Why the OWNER role: audit_log is readable by no application role (0013) and that stays so: no API route, no grant to
 * api_reader. Whoever runs this holds the owner credentials, in the environment only. The session is READ ONLY.
 * The connection string and the password are NEVER printed: errors show only an error name and a SQLSTATE.
 * TLS: LIQSENTRY_DB_TLS=verify for a hosted database (src/db/tls.ts); the default is off (local Postgres).
 *
 * stdout: one JSON line. Exit codes: 0 no new rows | 1 new rows (review them) | 2 usage / configuration (a confirmed id
 * above the newest id counts: wrong database or wrong mark, never "clean") | 3 database error.
 * This is detection, not prevention: the migration 0014/0013 triggers write the rows, this script is what reads them.
 */
import { Client } from 'pg';
import { UsageError } from '../src/bin/usage-error.ts';
import { resolveDbSsl } from '../src/db/tls.ts';

const SHOWN = 5;
const out = (o: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(o)}\n`);

type Total = { max_id: string; new_rows: string };
type Row = { id: string; ns: string; kind: string; height: string | null; block_hash: string | null; old_value: string; new_value: string; db_user: string; logged_at: string };

function parseConfirmedId(argv: string[]): string {
  if (argv.length !== 1) throw new UsageError('usage: audit-check.ts <confirmed-id>   (the audit_log id you have already reviewed; 0 = none)');
  const raw = argv[0] as string;
  if (!/^[0-9]{1,18}$/.test(raw)) throw new UsageError('<confirmed-id>: a non-negative integer (at most 18 digits) expected');
  return BigInt(raw).toString();
}

function ownerUrl(env: Record<string, string | undefined>): string {
  const url = env['LIQSENTRY_OWNER_DATABASE_URL'];
  if (url === undefined || url === '') throw new UsageError('LIQSENTRY_OWNER_DATABASE_URL is required (the owner role; never an application role)');
  if (!/^postgres(ql)?:\/\//.test(url)) throw new UsageError('LIQSENTRY_OWNER_DATABASE_URL: a postgres:// URL expected');
  return url;
}

async function main(argv: string[]): Promise<number> {
  const confirmed = parseConfirmedId(argv);
  const url = ownerUrl(process.env);
  const ssl = resolveDbSsl(process.env, 'LIQSENTRY_OWNER_DATABASE_URL', url); // LIQSENTRY_DB_TLS: off (default) | verify
  const db = new Client({ connectionString: url, ssl, application_name: 'liqsentry-audit-check', connectionTimeoutMillis: 10_000, statement_timeout: 15_000 });
  db.on('error', () => undefined);
  await db.connect();
  try {
    await db.query('BEGIN READ ONLY');
    const total = (await db.query<Total>(
      'SELECT coalesce(max(id), 0)::text AS max_id, count(*) FILTER (WHERE id > $1::bigint)::text AS new_rows FROM indexer.audit_log', [confirmed])).rows[0] as Total;
    if (BigInt(confirmed) > BigInt(total.max_id)) {
      throw new UsageError(`<confirmed-id> ${confirmed} is above the newest audit_log id ${total.max_id}: wrong database or wrong mark`);
    }
    const latest = (await db.query<Row>(
      `SELECT id::text AS id, ns::text AS ns, kind, height::text AS height, block_hash, old_value, new_value, db_user, logged_at::text AS logged_at
         FROM indexer.audit_log WHERE id > $1::bigint ORDER BY id DESC LIMIT ${SHOWN}`, [confirmed])).rows;
    await db.query('ROLLBACK');
    const newRows = Number(total.new_rows);
    out({
      checked: 'audit_log', confirmedId: confirmed, maxId: total.max_id, newRows,
      latest: latest.map((r) => ({ id: r.id, ns: r.ns, kind: r.kind, height: r.height, blockHash: r.block_hash, oldValue: r.old_value, newValue: r.new_value, dbUser: r.db_user, loggedAt: r.logged_at })),
    });
    if (newRows > 0) process.stderr.write(`audit-check: ${newRows} new audit_log row(s) after id ${confirmed}; review them, then run again with ${total.max_id}\n`);
    return newRows > 0 ? 1 : 0;
  } finally {
    await db.end().catch(() => undefined);
  }
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e: unknown) => {
  if (e instanceof UsageError) {
    out({ ok: false, error: 'usage', message: e.message });
    process.exit(2);
  }
  // never e.message here: a driver message may quote the connection string. Name and SQLSTATE only.
  const err = e as { name?: string; code?: string };
  out({ ok: false, error: err.name ?? 'Error', ...(err.code === undefined ? {} : { code: err.code }) });
  process.exit(3);
});
