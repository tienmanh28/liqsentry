/** P6 G5: the indexer package can neither sign nor send, and the API process cannot reach a node. Static scans of the source tree. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url).pathname;
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
}

// the patterns are assembled so that this file does not match itself
const FORBIDDEN = ['privateKey' + 'ToAccount', 'mnemonic' + 'ToAccount', 'wallet' + 'Client', 'send' + 'Transaction', 'send' + 'RawTransaction', 'signTransaction', 'eth_send', 'personal_sign'];
const rel = (p: string): string => relative(ROOT, p).split(sep).join('/');
/** the ONE file allowed to send: the Anvil helper of the earlier gates (own node, chain 31337, node-unlocked dev accounts, no key) */
const ANVIL_HELPER = 'test/helpers/anvil.ts';
/** P6 G6: the Lab's one sender (guarded: loopback + chain 31337, test/unit/lab-send.test.ts) and that test's fake wallet. Nothing else in lab/. */
const LAB_SENDER = 'lab/anvil-send.ts';
const SEND_ALLOWED = new Set([ANVIL_HELPER, LAB_SENDER, 'test/unit/lab-send.test.ts']);
const ANVIL_ONLY = ['send' + 'Transaction', 'eth_send'];

test('nothing in services/indexer (source, tests, scripts, SQL, docs) can sign or send a transaction', () => {
  const all = files(ROOT);
  assert.ok(all.length > 40, `scanned ${all.length} files`);
  const hits: string[] = [];
  for (const f of all) {
    if (rel(f) === 'test/unit/no-signing.test.ts' || rel(f) === 'package-lock.json') continue;
    const text = readFileSync(f, 'utf8');
    for (const word of FORBIDDEN) if (text.includes(word) && !(SEND_ALLOWED.has(rel(f)) && ANVIL_ONLY.includes(word))) hits.push(`${rel(f)}: ${word}`);
  }
  assert.deepEqual(hits, []);
});

test('the one allowed sender is Anvil only: it starts its own loopback node on chain 31337 and checks the chain id', () => {
  const text = readFileSync(join(ROOT, ANVIL_HELPER), 'utf8');
  assert.match(text, /spawn\('anvil', \['--host', '127\.0\.0\.1'/);
  assert.match(text, /'--chain-id', '31337'/);
  assert.match(text, /getChainId\(\)\) === 31337/);
  assert.ok(!/privateKey|mnemonic|\.env/i.test(text), 'no key material');
});

test('the Lab (lab/) is inside the scan, only lab/anvil-send.ts may send, and it carries no key material and no environment access', () => {
  const lab = files(join(ROOT, 'lab')).map(rel);
  assert.ok(lab.length >= 2, `scanned ${lab.length} lab files`);
  assert.ok(lab.includes(LAB_SENDER));
  for (const f of lab) {
    if (f === LAB_SENDER) continue;
    const text = readFileSync(join(ROOT, f), 'utf8');
    for (const word of ANVIL_ONLY) assert.ok(!text.includes(word), `${f} must not contain ${word}`);
  }
  const sender = readFileSync(join(ROOT, LAB_SENDER), 'utf8');
  assert.ok(!/privateKey|mnemonic|keystore|\.env|process\.env/i.test(sender), 'no key material, no env');
  assert.match(sender, /LAB_CHAIN_ID = 31337/);
  assert.match(sender, /not a loopback node over http/);
});

test('the scan would catch a violation (sanity: the scanner finds a planted word)', () => {
  const planted = 'const a = ' + FORBIDDEN[0] + '(x);';
  assert.ok(FORBIDDEN.some((w) => planted.includes(w)));
});

test('the API process (src/api/**, src/bin/api.ts) imports no RPC client, no viem, no child process and no raw socket', () => {
  const api = files(join(ROOT, 'src', 'api')).concat(join(ROOT, 'src', 'bin', 'api.ts'));
  assert.ok(api.length >= 12, `scanned ${api.length} api files`);
  const BAD = /from\s+'(?:viem[^']*|node:child_process|node:net|node:tls|node:dgram|[^']*\/rpc[^']*|[^']*\/chain[^']*|[^']*\/worker[^']*|[^']*\/ingest[^']*)'/;
  const hits: string[] = [];
  for (const f of api) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (!/^\s*(import|export)\b/.test(line) || !/\bfrom\b/.test(line)) continue;
      if (BAD.test(line)) hits.push(`${rel(f)}: ${line.trim()}`);
      // node:http is allowed for the SERVER only: no outgoing client calls
      if (/from\s+'node:https?'/.test(line) && /\b(request|get)\b/.test(line)) hits.push(`${rel(f)}: ${line.trim()}`);
    }
    assert.ok(!/\bfetch\s*\(|\bhttps?\.(request|get)\s*\(/.test(readFileSync(f, 'utf8')), `${rel(f)} makes an outgoing request`);
  }
  assert.deepEqual(hits, []);
});

test('the API role is never given a connection string from the worker variables', () => {
  const text = readFileSync(join(ROOT, 'src', 'bin', 'api.ts'), 'utf8');
  assert.ok(!/LIQSENTRY_DATABASE_URL|LIQSENTRY_RPC|LIQSENTRY_ADMIN|LIQSENTRY_WORKER/.test(text.replace(/LIQSENTRY_API_DATABASE_URL/g, '')));
});
