import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOSTED_INTERVAL_MS, planHosted, readPublicDeployment } from '../../src/hosted/plan.ts';

/**
 * P7-5, P7-6b: render.yaml (repository root) is the hand-applied Blueprint of the hosted service. No YAML dependency is added, so the file is read
 * with the small line rules its own layout follows (a service key, then `- key:` blocks). The checks tie it to the code: every variable the
 * hosted plan needs is there, secrets are `sync: false` and carry no value, and the fixed values are accepted by planHosted itself.
 */
const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const text = readFileSync(join(ROOT, 'render.yaml'), 'utf8');
const code = text.split('\n').map((l) => l.replace(/\s+#.*$/, '').replace(/^\s*#.*$/, '')).filter((l) => l.trim() !== '');
const unquote = (v: string): string => v.trim().replace(/^"(.*)"$/, '$1');

const serviceField = (name: string): string | undefined => {
  const l = code.find((x) => new RegExp(`^ {4}${name}:`).test(x));
  return l === undefined ? undefined : unquote(l.slice(l.indexOf(':') + 1));
};
type Var = { key: string; value?: string; sync?: string };
const vars: Var[] = [];
let inVars = false;
for (const l of code) {
  if (/^ {4}envVars:/.test(l)) { inVars = true; continue; }
  if (!inVars) continue;
  const k = /^ {6}- key: (\S+)/.exec(l);
  if (k !== null) { vars.push({ key: k[1] as string }); continue; }
  const f = /^ {8}(value|sync): (.*)$/.exec(l);
  if (f !== null && vars.length > 0) (vars[vars.length - 1] as Var)[f[1] as 'value' | 'sync'] = unquote(f[2] as string);
}
const byKey = (k: string): Var | undefined => vars.find((v) => v.key === k);
const SECRETS = ['LIQSENTRY_DATABASE_URL', 'LIQSENTRY_API_DATABASE_URL', 'LIQSENTRY_RPC_URL', 'LIQSENTRY_DEPLOYMENT_BLOCK_HASH', 'LIQSENTRY_API_ORIGIN'];

test('one free web service that starts the hosted command from the indexer directory, health-checked, with auto deploy and previews off', () => {
  assert.equal(code.filter((l) => /^ {2}- type:/.test(l)).length, 1);
  assert.equal(serviceField('type'), undefined); // the type sits on the list item line (`- type: web`)
  assert.ok(code.some((l) => /^ {2}- type: web$/.test(l)));
  assert.equal(serviceField('plan'), 'free');
  assert.equal(serviceField('runtime'), 'node');
  assert.equal(serviceField('healthCheckPath'), '/v1/health');
  assert.equal(serviceField('autoDeployTrigger'), 'off');
  assert.match(code.join("\n"), /^previews:\n {2}generation: "off"$/m);
  const rootDir = serviceField('rootDir') ?? '';
  assert.equal(rootDir, 'services/indexer');
  const start = serviceField('startCommand') ?? '';
  assert.match(start, /^node src\/bin\/hosted\.ts$/);
  assert.ok(existsSync(join(ROOT, rootDir, 'src', 'bin', 'hosted.ts')), 'the start command points at a real file');
  assert.ok(existsSync(join(ROOT, rootDir, 'package-lock.json')), 'npm ci needs the lockfile');
  assert.equal(serviceField('buildCommand'), 'npm ci --omit=dev');
});

test('no `maxShutdownDelaySeconds`: the Render free plan refuses a Blueprint that sets it (observed on the real host, P7-6b)', () => {
  assert.equal(serviceField('maxShutdownDelaySeconds'), undefined);
  assert.doesNotMatch(code.join('\n'), /maxShutdownDelaySeconds/);
});

test('the header says plainly that the Blueprint was not run and that the hand-made service is the verified path', () => {
  const head = text.split('\n').filter((l) => l.startsWith('#')).join('\n');
  assert.match(head, /has NOT been run on Render/);
  assert.match(head, /BY HAND/);
  assert.match(head, /RUNBOOK-P7-5-HOSTING\.md, section 5/);
});

test('every secret or account-specific variable is `sync: false` with no value; nothing else is', () => {
  for (const k of SECRETS) {
    const v = byKey(k);
    assert.ok(v !== undefined, `${k} is declared`);
    assert.equal(v.sync, 'false', k);
    assert.equal(v.value, undefined, `${k} must carry no value`);
  }
  for (const v of vars) if (!SECRETS.includes(v.key)) assert.notEqual(v.sync, 'false', `${v.key} is a fixed value, not a prompt`);
  assert.equal(new Set(vars.map((v) => v.key)).size, vars.length, 'no variable twice');
});

test('the fixed values are the ones the code expects, and planHosted accepts the environment this Blueprint describes', () => {
  const pub = readPublicDeployment();
  assert.equal(byKey('LIQSENTRY_CHAIN_ID')?.value, String(pub.chainId));
  assert.equal(byKey('LIQSENTRY_DB_TLS')?.value, 'verify');
  assert.equal(byKey('LIQSENTRY_INTERVAL_MS')?.value, HOSTED_INTERVAL_MS);
  assert.equal(byKey('LIQSENTRY_TRUSTED_PROXY_HOPS')?.value, '0');
  assert.match(byKey('NODE_VERSION')?.value ?? '', /^(2[2-9]|[3-9][0-9])\.\d+\.\d+$/); // the package needs node >= 22.18
  const env: Record<string, string> = Object.fromEntries(vars.flatMap((v) => (v.value === undefined ? [] : [[v.key, v.value]])));
  // fake stand-ins for the prompted values (shape only; they are not credentials of anything)
  Object.assign(env, {
    LIQSENTRY_DATABASE_URL: 'postgres://indexer_writer:fake-pass@db.example:5432/liqsentry',
    LIQSENTRY_API_DATABASE_URL: 'postgres://api_reader:fake-pass@db.example:5432/liqsentry',
    LIQSENTRY_RPC_URL: 'https://rpc.sepolia.example/',
    LIQSENTRY_DEPLOYMENT_BLOCK_HASH: `0x${'ab'.repeat(32)}`,
    LIQSENTRY_API_ORIGIN: 'https://liqsentry.pages.dev',
  });
  const plan = planHosted(env, pub);
  assert.equal(plan.chainId, 11155111);
  assert.equal(plan.tls, 'verify');
  assert.equal(plan.apiEnv['LIQSENTRY_TRUSTED_PROXY_HOPS'], '0');
});

test('the file holds no credential, connection string, key or 64-hex string', () => {
  assert.doesNotMatch(text, /postgres(ql)?:\/\//i);
  assert.doesNotMatch(text, /[a-z]+:\/\/[^\s/@]+:[^\s/@]+@/i);
  assert.doesNotMatch(text, /0x[0-9a-fA-F]{64}/);
  assert.doesNotMatch(text, /\b[0-9a-fA-F]{64}\b/);
  assert.doesNotMatch(text, /(private[_-]?key|seed|mnemonic|password)\s*[:=]/i);
});
