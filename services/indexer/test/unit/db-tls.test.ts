/**
 * P7-2 S8: LIQSENTRY_DB_TLS (src/db/tls.ts). The resolver is checked directly; the behaviour is checked on the wire against a fake
 * PostgreSQL that only speaks the SSLRequest part of the protocol (no database, no Docker): what the client sends first, and
 * whether anything that could hold the password is ever sent after a refused or unverifiable TLS negotiation.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { TLSSocket } from 'node:tls';
import { UsageError } from '../../src/bin/usage-error.ts';
import { resolveDbSsl, resolveDbTls } from '../../src/db/tls.ts';

const URL_OK = 'postgres://app:pw-marker-zzz@db.example.invalid:5432/liq';

test('default is off: unset or empty means no TLS, passed explicitly as ssl: false', () => {
  for (const env of [{}, { LIQSENTRY_DB_TLS: '' }, { LIQSENTRY_DB_TLS: 'off' }]) {
    assert.equal(resolveDbTls(env), 'off');
    assert.equal(resolveDbSsl(env, 'V', URL_OK), false);
  }
});

test('verify: certificate checked (rejectUnauthorized true), TLS 1.2 or newer', () => {
  assert.deepEqual(resolveDbSsl({ LIQSENTRY_DB_TLS: 'verify' }, 'V', URL_OK), { rejectUnauthorized: true, minVersion: 'TLSv1.2' });
});

test('anything else is a clear error, never a weaker mode: typos, "require", "no-verify", booleans, case, spaces', () => {
  for (const v of ['VERIFY', 'Off', 'on', 'true', '1', 'require', 'no-verify', 'verify-full', 'disable', ' verify', 'verify ', 'tls']) {
    assert.throws(() => resolveDbSsl({ LIQSENTRY_DB_TLS: v }, 'V', URL_OK), (e: Error) => e instanceof UsageError && /LIQSENTRY_DB_TLS: one of off, verify expected/.test(e.message), v);
  }
});

test('ssl options in the connection string are refused in both modes (pg would let them override the switch); the message names the variable, not the URL', () => {
  const bad = ['?sslmode=disable', '?sslmode=require', '?sslmode=verify-full', '?ssl=true', '?ssl=0', '?x=1&sslrootcert=/some/file', '?sslcert=a', '?sslkey=b', '?sslnegotiation=direct', '?uselibpqcompat=true', '?SSLMODE=require'];
  for (const mode of ['off', 'verify']) {
    for (const q of bad) {
      assert.throws(() => resolveDbSsl({ LIQSENTRY_DB_TLS: mode }, 'LIQSENTRY_DATABASE_URL', URL_OK + q), (e: Error) =>
        e instanceof UsageError && e.message.startsWith('LIQSENTRY_DATABASE_URL: ssl options') && !/pw-marker-zzz|example\.invalid|postgres:\/\//.test(e.message), `${mode} ${q}`);
    }
  }
  assert.equal(resolveDbSsl({}, 'V', `${URL_OK}?application_name=x&connect_timeout=5`), false, 'other parameters are fine');
});

test('libpq ssl variables in the ambient environment are refused (they would be ignored once ssl is set, so TLS could look on and be off)', () => {
  for (const n of ['PGSSLMODE', 'PGSSLCERT', 'PGSSLKEY', 'PGSSLROOTCERT', 'PGSSLNEGOTIATION']) {
    for (const mode of ['off', 'verify']) {
      assert.throws(() => resolveDbSsl({ LIQSENTRY_DB_TLS: mode, [n]: 'x' }, 'V', URL_OK), (e: Error) => e instanceof UsageError && e.message.startsWith(`${n} is set`), `${n} ${mode}`);
    }
  }
  assert.equal(resolveDbSsl({ PGSSLMODE: '' }, 'V', URL_OK), false, 'an empty variable is not set');
});

// ---- on the wire -----------------------------------------------------------------------------------------------------------------
const SSL_REQUEST = 80877103;
const PROTOCOL_3 = 196608;
type Wire = { events: string[]; afterTls: number };
let dir: string;
let keyPem: string;
let certPem: string;
let server: Server;
let port = 0;
let answer: 'N' | 'S' = 'N';
let wire: Wire = { events: [], afterTls: 0 };

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'p7-tls-'));
  // a throwaway self-signed certificate for 127.0.0.1; it is trusted only where the test says so (NODE_EXTRA_CA_CERTS of one child)
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  keyPem = readFileSync(join(dir, 'k.pem'), 'utf8');
  certPem = readFileSync(join(dir, 'c.pem'), 'utf8');
  server = createServer((sock: Socket) => {
    sock.on('error', () => undefined);
    sock.once('data', (first: Buffer) => {
      const code = first.length >= 8 ? first.readInt32BE(4) : -1;
      if (code === PROTOCOL_3) {
        wire.events.push('startup-plain');
        sock.destroy();
      } else if (code === SSL_REQUEST && answer === 'N') {
        wire.events.push('ssl-request', 'answered-N');
        sock.write('N');
        sock.on('data', () => { wire.events.push('data-after-N'); });
      } else if (code === SSL_REQUEST) {
        wire.events.push('ssl-request', 'answered-S');
        sock.write('S');
        const t = new TLSSocket(sock, { isServer: true, key: keyPem, cert: certPem });
        t.on('error', () => wire.events.push('tls-failed'));
        t.on('secure', () => wire.events.push('tls-established'));
        t.on('data', (d: Buffer) => {
          wire.afterTls += d.length;
          if (d.length >= 8 && d.readInt32BE(4) === PROTOCOL_3) wire.events.push('startup-over-tls');
          t.destroy();
        });
      }
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  port = (server.address() as { port: number }).port;
});
after(() => {
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

type Attempt = { connected: boolean; code: string | null; message: string };
async function attempt(env: Record<string, string>, a: 'N' | 'S'): Promise<{ result: Attempt; wire: Wire }> {
  wire = { events: [], afterTls: 0 };
  answer = a;
  const proc = spawn(process.execPath, [join(import.meta.dirname, '../helpers/tls-client.ts')], { env: { PATH: process.env['PATH'] ?? '', TLS_TEST_PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (c: Buffer) => { out += c.toString(); });
  await new Promise<void>((ok) => proc.on('exit', () => ok()));
  await new Promise((r) => setTimeout(r, 150)); // let the fake server see the end of the conversation
  return { result: JSON.parse(out.trim().split('\n').pop() ?? '{}') as Attempt, wire };
}

test('wire, off: the client does not ask for TLS at all, its first packet is the startup message', async () => {
  const r = await attempt({}, 'N');
  assert.deepEqual(r.wire.events, ['startup-plain']);
});

test('wire, verify against a server without TLS: the client asks, is refused, FAILS and sends nothing more (no plaintext fallback)', async () => {
  const r = await attempt({ LIQSENTRY_DB_TLS: 'verify' }, 'N');
  assert.equal(r.result.connected, false);
  assert.match(r.result.message, /does not support SSL/);
  assert.deepEqual(r.wire.events, ['ssl-request', 'answered-N']);
});

test('wire, verify against a certificate nobody trusts (self-signed): the handshake is rejected and no startup message (password) is sent', async () => {
  const r = await attempt({ LIQSENTRY_DB_TLS: 'verify' }, 'S');
  assert.equal(r.result.connected, false);
  assert.match(String(r.result.code), /SELF.SIGNED|UNABLE_TO_VERIFY|CERT/i);
  assert.ok(!r.wire.events.includes('startup-over-tls'), JSON.stringify(r.wire.events));
  assert.equal(r.wire.afterTls, 0, 'no application byte arrived over TLS');
});

test('wire, verify against a certificate the process trusts and that matches the host: the handshake completes and the startup message follows (so verify is not just "always fail")', async () => {
  const r = await attempt({ LIQSENTRY_DB_TLS: 'verify', NODE_EXTRA_CA_CERTS: join(dir, 'c.pem') }, 'S');
  assert.deepEqual(r.wire.events, ['ssl-request', 'answered-S', 'tls-established', 'startup-over-tls']);
});
