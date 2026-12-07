/**
 * P7-6a A6 (F5): sanitizeDetail is a WIDE deny list. The review found that only http(s)/ws(s):// urls were blanked: 9 of 21 hostile
 * provider messages still put the key into the log line. This test holds those 21 messages (made-up key, made-up hosts) and more of
 * our own: after the filter none of them may keep a sensitive piece; the result is one line of at most DETAIL_MAX characters.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DETAIL_MAX, failureDetail, passEvent, sanitizeDetail } from '../../src/ingest/error-detail.ts';
import { RpcError } from '../../src/ingest/rpc.ts';
import type { RunResult } from '../../src/ingest/worker.ts';

const SECRET = 'KEY_abc123SECRET';
const HEX64 = `0x${'9f3c'.repeat(16)}`;
const B64 = 'dGhpcyBpcyBhIGZha2Uga2V5IGZvciB0ZXN0cw==';
const JWT = 'eyJhbGciOiJGQUtFIn0.eyJzdWIiOiJmYWtlIn0.ZmFrZXNpZw';

/** [name, message, pieces that must NOT survive] */
const CORPUS: [string, string, string[]][] = [
  // ---- the reviewer's 21 hostile messages (poc-r3.ts) ----
  ['plain https url with key in path', `eth_getLogs: see https://sepolia.provider.invalid/v3/${SECRET} for details`, [SECRET, 'provider']],
  ['url with userinfo', `error at https://user:${SECRET}@host.example:8545/x?apikey=${SECRET}`, [SECRET, 'host.example', 'user:']],
  ['no scheme host/key', `connect failed to sepolia.provider.invalid/v3/${SECRET}`, [SECRET, 'provider']],
  ['host:port no scheme', `ECONNREFUSED 10.0.0.5:8545/${SECRET}`, [SECRET, '10.0.0.5', '8545']],
  ['IPv6 url', `fetch failed http://[2001:db8::1]:8545/${SECRET}`, [SECRET, '2001:db8']],
  ['ws scheme', `closed wss://node.example/ws/${SECRET}`, [SECRET, 'node.example']],
  ['uppercase scheme', `HTTPS://NODE.EXAMPLE/${SECRET}`, [SECRET, 'NODE.EXAMPLE']],
  ['scheme with space break', `https:// node.example/${SECRET}`, [SECRET, 'node.example']],
  ['scheme-relative //host', `redirect to //node.example/${SECRET}`, [SECRET, 'node.example']],
  ['url-encoded scheme', `https%3A%2F%2Fnode.example%2F${SECRET}`, [SECRET, 'node.example']],
  ['bare key', `invalid api key ${SECRET}`, [SECRET]],
  ['url cut at the 200 boundary', `${'x'.repeat(190)} https://node.example/${SECRET}`, [SECRET, 'node.example']],
  ['url straddling char 200', `${'y'.repeat(195)}https://node.example/${SECRET}`, [SECRET, 'node.example']],
  ['newline + fake log line', 'boom\n{"event":"pass","status":"SYNCING","errorClass":null}', ['\n']],
  ['CR LF + quotes', 'a\r\n"},{"x":"', ['\r', '\n']],
  ['NUL and U+2028/2029', 'a\u2028b\u2029c\u0000d', ['\u2028', '\u2029', '\u0000']],
  ['lone surrogate at the cut', `${'z'.repeat(198)}😀😀`, []],
  ['postgres connection string', `could not connect postgres://indexer_writer:${SECRET}@db.neon.invalid:5432/db`, [SECRET, 'indexer_writer', 'neon']],
  ['postgresql scheme', `postgresql://u:${SECRET}@h/db`, [SECRET]],
  ['data: and file: urls', `data:text/plain;base64,${SECRET} file:///etc/passwd`, [SECRET, '/etc/passwd']],
  ['url with other case and trailing punctuation', `see (Http://node.example/${SECRET}),`, [SECRET, 'node.example']],
  // ---- our own ----
  ['IPv6 in brackets with port, no scheme', `dial [2001:db8:85a3::8a2e:370:7334]:8545 failed ${SECRET}`, [SECRET, '2001:db8', '8a2e']],
  ['bare IPv6', 'connect to fe80:0:0:0:202:b3ff:fe1e:8329 refused', ['fe80', 'b3ff']],
  ['userinfo, no scheme', `bad credentials ops:${SECRET}@rpc.node.invalid`, [SECRET, 'ops:', 'rpc.node']],
  ['encrypted / hex payload', `cannot decrypt 0x${'ab12'.repeat(30)}`, ['ab12ab12ab12']],
  ['hex 64 (a block hash)', `block ${HEX64} not found`, [HEX64, '9f3c9f3c']],
  ['base64 key', `unauthorized: token ${B64}`, [B64, 'dGhpcyBp']],
  ['JWT', `Authorization: Bearer ${JWT}`, [JWT, 'eyJhbGci']],
  ['fullwidth (NFKC) scheme', `ｈｔｔｐｓ：／／node.example/${SECRET}`, [SECRET, 'node.example']],
  ['cyrillic lookalike host', `https://nоde.example/${SECRET}`, [SECRET]],
  ['unicode text around a key', `ошибка: ключ ${SECRET} недействителен 😀`, [SECRET]],
  ['host:port without scheme or path', 'connect ECONNREFUSED localhost:8545', ['localhost', '8545']],
  ['key in a subdomain', `lookup ${SECRET.toLowerCase().replace(/_/g, '-')}.rpc.node.invalid failed`, ['abc123secret', 'rpc.node']],
  ['custom scheme', 'redirect to foo+bar://zzq', ['zzq']],
  ['percent-encoded key', 'GET /v2/%4Bey%2D%61bc failed', ['%4B']],
  ['url cut exactly at the 200 boundary', `${'q '.repeat(98)}https://node.example/${SECRET}`, [SECRET, 'node.example']],
  ['opaque letters-only token', 'bad key QwErTyUiOpAsDfGhJkLzXcVb', ['QwErTyUiOpAsDfGhJkLzXcVb']],
];

test(`${CORPUS.length} hostile messages (the reviewer's 21 + ours): no sensitive piece survives, one line, at most ${DETAIL_MAX} characters`, () => {
  assert.ok(CORPUS.length >= 21 + 10);
  for (const [name, msg, forbidden] of CORPUS) {
    const out = sanitizeDetail(msg);
    assert.ok(out.length <= DETAIL_MAX, `${name}: ${out.length} characters`);
    assert.ok(!/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(out), `${name}: not one line: ${JSON.stringify(out)}`);
    for (const f of forbidden) assert.ok(!out.includes(f), `${name}: ${JSON.stringify(f)} survived: ${JSON.stringify(out)}`);
    // and in the real one-line log
    const e = new RpcError('rpc', msg, -32000, { method: 'eth_getLogs', httpStatus: 400 });
    const run = { status: 'DEGRADED', errorClass: 'rpc_error', message: 'm', caughtUp: false, ns: 1, indexedHeight: 7n, indexedHash: null, batches: 0, logsKept: 0, logsDropped: 0, reorgs: 0, failure: failureDetail(e) } as RunResult;
    const line = JSON.stringify(passEvent(run, 1), (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    assert.ok(!line.includes(SECRET) && !/[\r\n]/.test(line), `${name}: ${line}`);
  }
});

test('the three branches each blank what the others cannot: any scheme://, host:port, a long opaque token', () => {
  assert.equal(sanitizeDetail('redirect to foo+bar://zzq'), 'redirect to <url>');
  assert.equal(sanitizeDetail('connect ECONNREFUSED localhost:8545'), 'connect ECONNREFUSED <redacted>');
  assert.equal(sanitizeDetail('bad key QwErTyUiOpAsDfGhJkLzXcVb'), 'bad key <redacted>');
});

test('what an operator needs stays readable: method names, block numbers, HTTP statuses, short words', () => {
  for (const m of ['eth_getBlockReceipts: header not found', 'eth_getTransactionByHash: HTTP 403', 'block 12264554: no receipts from the node', 'asked for block 5, node answered 6', 'rate limited, retry in 2 s (limit 12/100 ms)', 'at 12:34:56 the node said no']) {
    assert.equal(sanitizeDetail(m), m);
  }
});
