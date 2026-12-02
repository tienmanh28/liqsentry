/** Child process of test/unit/db-tls.test.ts: one pg connection attempt with the real src/db/tls.ts settings; prints one JSON line. */
import { Client } from 'pg';
import { resolveDbSsl } from '../../src/db/tls.ts';

const url = `postgres://u:pw@127.0.0.1:${process.env['TLS_TEST_PORT'] ?? '0'}/d`;
const c = new Client({ connectionString: url, ssl: resolveDbSsl(process.env, 'TEST_URL', url), connectionTimeoutMillis: 5_000 });
c.on('error', () => undefined);
try {
  await c.connect();
  console.log(JSON.stringify({ connected: true }));
} catch (e) {
  const err = e as { code?: string; message?: string };
  console.log(JSON.stringify({ connected: false, code: err.code ?? null, message: err.message ?? '' }));
} finally {
  c.end().catch(() => undefined);
  setTimeout(() => process.exit(0), 50).unref();
}
