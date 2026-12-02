/**
 * Smoke test of a freshly provisioned PostgreSQL for the indexer (P7-2): apply the migrations, then check the CATALOG.
 *   LIQSENTRY_OWNER_DATABASE_URL=postgres://<owner role>:...@host:port/db  [LIQSENTRY_DB_TLS=verify]  node scripts/neon-smoke.ts [--check-only]
 * It is written for a hosted Neon database, but it is only ever run by the Owner: nothing in this repository connects to
 * a hosted database, and the tests run it against the throwaway local Postgres. Use the DIRECT (non-pooled) endpoint: the
 * migration runner holds a session advisory lock, which a transaction pooler does not keep.
 *
 * What it does, in this order:
 *   1. prints `select version()` (the server version, never the host);
 *   2. unless --check-only: applies db/migrations/0001..NNNN with the repository runner (src/db/migrate.ts);
 *   3. runs the checks below in ONE READ ONLY transaction and prints PASS/FAIL per check.
 * Checks: server >= 17 | migrations recorded 0001..NNNN | the three roles exist and are plain | SECURITY DEFINER functions are
 * the expected set, owned by a NOLOGIN non-superuser role, with search_path pinned everywhere | EXECUTE is not open to PUBLIC
 * and the grantees are the intended ones | every guard trigger exists, is enabled and has the right timing (LQ001/LQ002 guards,
 * TRUNCATE guards, 0013 audit triggers, 0014 reorg_log audit, 0015 head_regressed chain guard) | api_reader reads only the
 * designated views | indexer_writer has no DELETE/TRUNCATE and no access to audit_log | audit_log ACL and kind CHECK.
 *
 * Exit codes: 0 every check passed | 1 at least one check failed | 2 usage / configuration | 3 database or migration error.
 * stdout: the lines above, then ONE JSON line (last). The connection string, host and password are never printed:
 * unexpected errors show an error name and a SQLSTATE only.
 *
 * Limit (not a check): the owner role, and any superuser, can switch every trigger off. These checks read what is in the
 * catalog NOW; they do not prove it stays so (audit-check.ts and the owner's discipline do that part).
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { UsageError } from '../src/bin/usage-error.ts';
import { applyMigrations, MigrationError } from '../src/db/migrate.ts';
import { resolveDbSsl } from '../src/db/tls.ts';

const MIGRATIONS_DIR = fileURLToPath(new URL('../db/migrations', import.meta.url));
const PINNED_PATH = 'search_path=pg_catalog, indexer, pg_temp';

// ---- what the migrations are supposed to have built -------------------------------------------------------------------------------
const ROLES = ['indexer_writer', 'api_reader', 'indexer_definer'] as const;
const DEFINER = 'indexer_definer';
/** SECURITY DEFINER functions and who may EXECUTE them (db owner not listed: it holds EXECUTE through ownership only) */
const DEFINER_FUNCTIONS: Record<string, string[]> = {
  cas_checkpoint: ['indexer_definer', 'indexer_writer'],
  retire_namespace: ['indexer_definer', 'indexer_writer'],
  audit_canonical_flip: ['indexer_definer'],
  audit_resync_cleared: ['indexer_definer'],
  audit_reorg_log: ['indexer_definer'],
};
/** other functions that must not be open to PUBLIC although they are not SECURITY DEFINER */
const CLOSED_FUNCTIONS = ['reorg_backed', 'guard_reorg_reason_chain', 'salt_to_token_id'];
const VIEWS = [
  'v_blocks', 'v_logs', 'v_tx_meta', 'v_namespaces', 'v_sync_state', 'v_pool_inits', 'v_swaps', 'v_liquidity_changes', 'v_donations',
  'v_position_mirrors', 'v_nft_transfers', 'v_oracle_rounds', 'v_pools', 'v_indexed_contracts', 'v_reorg_log', 'v_positions', 'v_volume', 'v_activity',
];

// pg_trigger.tgtype bits
const ROW = 1, BEFORE = 2, INSERT = 4, DELETE = 8, UPDATE = 16, TRUNCATE = 32;
type Trig = { name: string; table: string; fn: string; type: number; deferred: boolean };
const LOG_TABLES = ['raw_logs', 'pool_inits', 'swaps', 'liquidity_changes', 'donations', 'position_mirrors', 'nft_transfers', 'oracle_rounds'];
const APPEND_ONLY = [...LOG_TABLES, 'tx_meta', 'pools', 'indexed_contracts', 'reorg_log', 'audit_log'];
const TRUNCATE_GUARDED = [...APPEND_ONLY, 'blocks', 'namespaces'];
const t = (name: string, table: string, fn: string, type: number, deferred = false): Trig => ({ name, table, fn, type, deferred });
const TRIGGERS: Trig[] = [
  // LQ001: same key, different content
  ...LOG_TABLES.map((x) => t(`${x}_dup`, x, 'guard_log_key_duplicate', BEFORE | ROW | INSERT)),
  t('blocks_dup', 'blocks', 'guard_block_duplicate', BEFORE | ROW | INSERT),
  t('tx_meta_dup', 'tx_meta', 'guard_tx_meta_duplicate', BEFORE | ROW | INSERT),
  t('pools_dup', 'pools', 'guard_pool_duplicate', BEFORE | ROW | INSERT),
  t('indexed_contracts_dup', 'indexed_contracts', 'guard_indexed_contract_duplicate', BEFORE | ROW | INSERT),
  // LQ002: append-only, block flag only, namespace identity
  ...APPEND_ONLY.map((x) => t(`${x}_append_only`, x, 'forbid_mutation', BEFORE | ROW | UPDATE | DELETE)),
  t('blocks_update', 'blocks', 'guard_block_update', BEFORE | ROW | UPDATE),
  t('blocks_no_delete', 'blocks', 'forbid_mutation', BEFORE | ROW | DELETE),
  t('namespaces_update', 'namespaces', 'guard_namespace_update', BEFORE | ROW | UPDATE),
  t('namespaces_no_delete', 'namespaces', 'forbid_mutation', BEFORE | ROW | DELETE),
  // 0013 B1-05: TRUNCATE is refused as well
  ...TRUNCATE_GUARDED.map((x) => t(`${x}_no_truncate`, x, 'forbid_mutation', BEFORE | TRUNCATE)),
  // 0013 audit triggers (LQ003..LQ006 are raised inside cas_checkpoint / retire_namespace, which the definer check covers)
  t('blocks_canonical_audit', 'blocks', 'audit_canonical_flip', ROW | UPDATE, true),
  t('sync_state_resync_cleared', 'sync_state', 'audit_resync_cleared', ROW | UPDATE),
  // 0014 and 0015
  t('reorg_log_backed_audit', 'reorg_log', 'audit_reorg_log', ROW | INSERT, true),
  t('reorg_log_reason_chain', 'reorg_log', 'guard_reorg_reason_chain', BEFORE | ROW | INSERT),
];

// ---- plumbing ---------------------------------------------------------------------------------------------------------------------
type Check = { id: string; title: string; run: (db: Client) => Promise<string[]> };
const out = (o: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(o)}\n`);
const line = (s: string) => process.stdout.write(`${s}\n`);
const rows = async <T extends Record<string, unknown>>(db: Client, sql: string, params: unknown[] = []): Promise<T[]> => (await db.query<T>(sql, params)).rows;
const diff = (what: string, want: Iterable<string>, have: Iterable<string>): string[] => {
  const w = new Set(want), h = new Set(have);
  return [...[...w].filter((x) => !h.has(x)).map((x) => `${what} missing: ${x}`), ...[...h].filter((x) => !w.has(x)).map((x) => `${what} unexpected: ${x}`)];
};

function expectedVersions(): string[] {
  return readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => f.replace(/\.sql$/, ''));
}

const CHECKS: Check[] = [
  {
    id: 'C01', title: 'server is PostgreSQL 17 or newer',
    run: async (db) => (await rows<{ n: number }>(db, "SELECT current_setting('server_version_num')::int AS n")).flatMap((r) => (r.n >= 170000 ? [] : [`server_version_num ${r.n}`])),
  },
  {
    id: 'C02', title: 'schema_migrations holds exactly the migration files (0001..0015 or later, no gap)',
    run: async (db) => {
      const want = expectedVersions();
      const problems: string[] = [];
      want.forEach((v, i) => { if (!v.startsWith(String(i + 1).padStart(4, '0'))) problems.push(`migration files have a gap or a repeat at position ${i + 1}: ${v}`); });
      if (want.length < 15) problems.push(`only ${want.length} migration files, 15 expected at least`);
      const have = await rows<{ version: string }>(db, 'SELECT version FROM indexer.schema_migrations');
      return [...problems, ...diff('migration', want, have.map((r) => r.version))];
    },
  },
  {
    id: 'C03', title: 'roles indexer_writer, api_reader, indexer_definer exist and are plain (no superuser, createrole, createdb, bypassrls, replication)',
    run: async (db) => {
      const have = await rows<{ n: string; bad: boolean }>(db, 'SELECT rolname AS n, (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication) AS bad FROM pg_roles WHERE rolname = ANY($1::text[])', [ROLES]);
      return [...diff('role', ROLES, have.map((r) => r.n)), ...have.filter((r) => r.bad).map((r) => `role ${r.n} has a privileged attribute`)];
    },
  },
  {
    id: 'C04', title: 'indexer_definer cannot log in and is a member of no other role',
    run: async (db) => [
      ...(await rows(db, "SELECT 1 FROM pg_roles WHERE rolname = 'indexer_definer' AND rolcanlogin")).map(() => 'indexer_definer can log in'),
      ...(await rows<{ g: string }>(db, "SELECT pg_get_userbyid(m.roleid) AS g FROM pg_auth_members m WHERE m.member = 'indexer_definer'::regrole")).map((r) => `indexer_definer is a member of ${r.g}`),
    ],
  },
  {
    id: 'C05', title: 'the SECURITY DEFINER functions of schema indexer are exactly the expected five',
    run: async (db) => diff('SECURITY DEFINER function', Object.keys(DEFINER_FUNCTIONS),
      (await rows<{ n: string }>(db, "SELECT proname AS n FROM pg_proc WHERE pronamespace = 'indexer'::regnamespace AND prosecdef")).map((r) => r.n)),
  },
  {
    id: 'C06', title: 'every SECURITY DEFINER function is owned by indexer_definer, which is not a superuser',
    run: async (db) => (await rows<{ n: string; owner: string; su: boolean }>(db,
      "SELECT p.proname AS n, r.rolname AS owner, r.rolsuper AS su FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner WHERE p.pronamespace = 'indexer'::regnamespace AND p.prosecdef"))
      .filter((r) => r.owner !== DEFINER || r.su).map((r) => `${r.n} is owned by ${r.owner}${r.su ? ' (a superuser)' : ''}`),
  },
  {
    id: 'C07', title: 'every function of schema indexer pins search_path = pg_catalog, indexer, pg_temp',
    run: async (db) => (await rows<{ n: string }>(db,
      "SELECT proname AS n FROM pg_proc WHERE pronamespace = 'indexer'::regnamespace AND NOT ($1 = ANY (coalesce(proconfig, '{}'::text[]))) ORDER BY 1", [PINNED_PATH]))
      .map((r) => `${r.n}: search_path is not pinned`),
  },
  {
    id: 'C08', title: 'EXECUTE is revoked from PUBLIC on the SECURITY DEFINER functions and on reorg_backed, guard_reorg_reason_chain, salt_to_token_id',
    run: async (db) => (await rows<{ n: string }>(db,
      `SELECT DISTINCT p.proname AS n FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        WHERE p.pronamespace = 'indexer'::regnamespace AND (p.prosecdef OR p.proname = ANY($1::text[])) AND a.grantee = 0 AND a.privilege_type = 'EXECUTE' ORDER BY 1`, [CLOSED_FUNCTIONS]))
      .map((r) => `${r.n}: PUBLIC can execute`),
  },
  {
    id: 'C09', title: 'EXECUTE on the SECURITY DEFINER functions is held only by the intended roles (the owner role through ownership)',
    run: async (db) => {
      const have = await rows<{ n: string; grantee: string }>(db,
        `SELECT p.proname AS n, pg_get_userbyid(a.grantee) AS grantee FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
          WHERE p.pronamespace = 'indexer'::regnamespace AND p.prosecdef AND a.privilege_type = 'EXECUTE' AND a.grantee <> 0`);
      return Object.entries(DEFINER_FUNCTIONS).flatMap(([fn, want]) => diff(`EXECUTE grantee of ${fn}`, want, have.filter((r) => r.n === fn).map((r) => r.grantee)));
    },
  },
  {
    id: 'C10', title: 'every LQ001/LQ002 guard, TRUNCATE guard, 0013 audit trigger, 0014 reorg_log audit and 0015 chain guard exists, is enabled and has the right timing',
    run: async (db) => {
      const have = await rows<{ name: string; tbl: string; fn: string; enabled: string; type: number; deferred: boolean }>(db,
        `SELECT g.tgname AS name, c.relname AS tbl, p.proname AS fn, g.tgenabled AS enabled, g.tgtype::int AS type, (g.tgdeferrable AND g.tginitdeferred) AS deferred
           FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid JOIN pg_proc p ON p.oid = g.tgfoid
          WHERE c.relnamespace = 'indexer'::regnamespace AND NOT g.tgisinternal`);
      const problems: string[] = [];
      for (const e of TRIGGERS) {
        const g = have.find((x) => x.name === e.name && x.tbl === e.table);
        if (g === undefined) { problems.push(`trigger missing: ${e.name} on ${e.table}`); continue; }
        if (g.enabled !== 'O') problems.push(`trigger ${e.name} on ${e.table} is not enabled (tgenabled=${g.enabled})`);
        if (g.fn !== e.fn) problems.push(`trigger ${e.name} calls ${g.fn}, expected ${e.fn}`);
        if (g.type !== e.type) problems.push(`trigger ${e.name} has timing/event bits ${g.type}, expected ${e.type}`);
        if (g.deferred !== e.deferred) problems.push(`trigger ${e.name} deferred=${g.deferred}, expected ${e.deferred}`);
      }
      return problems;
    },
  },
  {
    id: 'C11', title: 'api_reader: SELECT on exactly the 18 designated views, nothing else (no table, no write, no sequence, no CREATE, no membership)',
    run: async (db) => {
      const rel = await rows<{ n: string; kind: string; sel: boolean; wr: boolean }>(db,
        `SELECT c.relname AS n, c.relkind AS kind, has_any_column_privilege('api_reader', c.oid, 'SELECT') AS sel,
                (has_any_column_privilege('api_reader', c.oid, 'INSERT') OR has_any_column_privilege('api_reader', c.oid, 'UPDATE')
                 OR has_any_column_privilege('api_reader', c.oid, 'REFERENCES') OR has_table_privilege('api_reader', c.oid, 'DELETE')
                 OR has_table_privilege('api_reader', c.oid, 'TRUNCATE') OR has_table_privilege('api_reader', c.oid, 'TRIGGER')) AS wr
           FROM pg_class c WHERE c.relnamespace = 'indexer'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')`);
      const seq = await rows<{ n: string }>(db,
        "SELECT c.relname AS n FROM pg_class c WHERE c.relnamespace = 'indexer'::regnamespace AND c.relkind = 'S' AND (has_sequence_privilege('api_reader', c.oid, 'USAGE') OR has_sequence_privilege('api_reader', c.oid, 'SELECT') OR has_sequence_privilege('api_reader', c.oid, 'UPDATE'))");
      return [
        ...diff('view readable by api_reader', VIEWS, rel.filter((r) => r.sel).map((r) => r.n)),
        ...rel.filter((r) => r.wr).map((r) => `api_reader has a write-type privilege on ${r.n}`),
        ...seq.map((r) => `api_reader has a privilege on sequence ${r.n}`),
        ...(await rows(db, "SELECT 1 WHERE has_schema_privilege('api_reader', 'indexer', 'CREATE')")).map(() => 'api_reader may CREATE in schema indexer'),
        ...(await rows<{ g: string }>(db, "SELECT pg_get_userbyid(m.roleid) AS g FROM pg_auth_members m WHERE m.member = 'api_reader'::regrole")).map((r) => `api_reader is a member of ${r.g}`),
      ];
    },
  },
  {
    id: 'C12', title: 'indexer_writer: no DELETE/TRUNCATE/TRIGGER/REFERENCES anywhere, nothing on audit_log, no CREATE, no membership',
    run: async (db) => [
      ...(await rows<{ n: string }>(db,
        `SELECT c.relname AS n FROM pg_class c WHERE c.relnamespace = 'indexer'::regnamespace AND c.relkind IN ('r', 'p')
            AND (has_table_privilege('indexer_writer', c.oid, 'DELETE') OR has_table_privilege('indexer_writer', c.oid, 'TRUNCATE')
              OR has_table_privilege('indexer_writer', c.oid, 'TRIGGER') OR has_any_column_privilege('indexer_writer', c.oid, 'REFERENCES')) ORDER BY 1`))
        .map((r) => `indexer_writer has DELETE/TRUNCATE/TRIGGER/REFERENCES on ${r.n}`),
      ...(await rows(db,
        `SELECT 1 WHERE has_any_column_privilege('indexer_writer', 'indexer.audit_log', 'SELECT') OR has_any_column_privilege('indexer_writer', 'indexer.audit_log', 'INSERT')
                     OR has_any_column_privilege('indexer_writer', 'indexer.audit_log', 'UPDATE')`)).map(() => 'indexer_writer has a privilege on audit_log'),
      ...(await rows(db, "SELECT 1 WHERE has_schema_privilege('indexer_writer', 'indexer', 'CREATE')")).map(() => 'indexer_writer may CREATE in schema indexer'),
      ...(await rows<{ g: string }>(db, "SELECT pg_get_userbyid(m.roleid) AS g FROM pg_auth_members m WHERE m.member = 'indexer_writer'::regrole")).map((r) => `indexer_writer is a member of ${r.g}`),
    ],
  },
  {
    id: 'C13', title: 'audit_log: only indexer_definer holds a privilege (table-level INSERT), no column-level grant to anyone, kind accepts reorg_unexplained',
    run: async (db) => {
      const acl = await rows<{ grantee: string; priv: string }>(db,
        `SELECT CASE a.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee, a.privilege_type AS priv
           FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
          WHERE c.oid = 'indexer.audit_log'::regclass AND a.grantee <> c.relowner`);
      const problems = acl.filter((a) => !(a.grantee === DEFINER && a.priv === 'INSERT')).map((a) => `audit_log: ${a.grantee} holds ${a.priv}`);
      // column-level grants live in pg_attribute.attacl, not in the table ACL: nobody may hold one
      const cols = await rows<{ col: string; grantee: string; priv: string }>(db,
        `SELECT at.attname AS col, CASE a.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee, a.privilege_type AS priv
           FROM pg_attribute at JOIN pg_class c ON c.oid = at.attrelid CROSS JOIN LATERAL aclexplode(at.attacl) a
          WHERE at.attrelid = 'indexer.audit_log'::regclass AND at.attacl IS NOT NULL AND NOT at.attisdropped AND a.grantee <> c.relowner`);
      problems.push(...cols.map((a) => `audit_log.${a.col}: ${a.grantee} holds a column-level ${a.priv}`));
      if (!acl.some((a) => a.grantee === DEFINER && a.priv === 'INSERT')) problems.push('audit_log: indexer_definer cannot INSERT');
      const kind = await rows<{ d: string }>(db, "SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'indexer.audit_log'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%kind%'");
      if (!kind.some((k) => k.d.includes('reorg_unexplained'))) problems.push("audit_log: the kind CHECK does not accept 'reorg_unexplained' (0014)");
      return problems;
    },
  },
  {
    id: 'C14', title: 'the designated views are security_barrier views',
    run: async (db) => (await rows<{ n: string }>(db,
      "SELECT c.relname AS n FROM pg_class c WHERE c.relnamespace = 'indexer'::regnamespace AND c.relname = ANY($1::text[]) AND NOT ('security_barrier=true' = ANY (coalesce(c.reloptions, '{}'::text[]))) ORDER BY 1", [VIEWS]))
      .map((r) => `${r.n} is not a security_barrier view`),
  },
];

// ---- main -------------------------------------------------------------------------------------------------------------------------
function parseArgs(argv: string[]): { checkOnly: boolean } {
  if (argv.length === 0) return { checkOnly: false };
  if (argv.length === 1 && argv[0] === '--check-only') return { checkOnly: true };
  throw new UsageError('usage: neon-smoke.ts [--check-only]   (--check-only: do not apply migrations, only check the catalog)');
}

function ownerUrl(env: Record<string, string | undefined>): string {
  const url = env['LIQSENTRY_OWNER_DATABASE_URL'];
  if (url === undefined || url === '') throw new UsageError('LIQSENTRY_OWNER_DATABASE_URL is required (the owner role, DIRECT endpoint; never an application role)');
  if (!/^postgres(ql)?:\/\//.test(url)) throw new UsageError('LIQSENTRY_OWNER_DATABASE_URL: a postgres:// URL expected');
  return url;
}

async function main(argv: string[]): Promise<number> {
  const { checkOnly } = parseArgs(argv);
  const url = ownerUrl(process.env);
  const ssl = resolveDbSsl(process.env, 'LIQSENTRY_OWNER_DATABASE_URL', url); // LIQSENTRY_DB_TLS: off (default) | verify
  const db = new Client({ connectionString: url, ssl, application_name: 'liqsentry-neon-smoke', connectionTimeoutMillis: 15_000, statement_timeout: 120_000 });
  db.on('error', () => undefined);
  await db.connect();
  try {
    const version = (await db.query<{ v: string }>('select version() AS v')).rows[0]?.v ?? '';
    line(`version: ${version}`);
    const su = (await db.query<{ su: boolean }>('SELECT rolsuper AS su FROM pg_roles WHERE rolname = current_user')).rows[0]?.su === true;
    line(`session role is a superuser: ${su ? 'yes' : 'no'} (a superuser or the owner role can switch any trigger off; these checks read the catalog as it is now)`);
    let applied: string[] = [];
    if (checkOnly) line('migrations: not applied (--check-only)');
    else {
      applied = await applyMigrations(db, MIGRATIONS_DIR);
      line(`migrations applied by this run: ${applied.length === 0 ? 'none (already up to date)' : applied.join(', ')}`);
    }
    await db.query('BEGIN READ ONLY');
    const failures: { id: string; problems: string[] }[] = [];
    for (const c of CHECKS) {
      const problems = await c.run(db);
      line(`${problems.length === 0 ? 'PASS' : 'FAIL'} ${c.id} ${c.title}`);
      for (const p of problems) line(`     - ${p}`);
      if (problems.length > 0) failures.push({ id: c.id, problems });
    }
    await db.query('ROLLBACK');
    out({ checked: 'neon-smoke', version, sessionIsSuperuser: su, checkOnly, applied, checks: CHECKS.length, failed: failures.length, failures });
    return failures.length === 0 ? 0 : 1;
  } finally {
    await db.end().catch(() => undefined);
  }
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e: unknown) => {
  if (e instanceof UsageError) {
    out({ ok: false, error: 'usage', message: e.message });
    process.exit(2);
  }
  // a MigrationError names a version or a checksum rule, never the connection; anything else: name and SQLSTATE only
  if (e instanceof MigrationError) {
    out({ ok: false, error: 'MigrationError', message: e.message });
    process.exit(3);
  }
  const err = e as { name?: string; code?: string };
  out({ ok: false, error: err.name ?? 'Error', ...(err.code === undefined ? {} : { code: err.code }) });
  process.exit(3);
});
