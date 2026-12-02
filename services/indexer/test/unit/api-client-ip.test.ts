/** P7-1 gate 3: the rate-limit client behind N trusted reverse proxies (LIQSENTRY_TRUSTED_PROXY_HOPS). */
import assert from 'node:assert/strict';
import { request, type Server } from 'node:http';
import { isIP, type AddressInfo } from 'node:net';
import { afterEach, test } from 'node:test';
import { clientKey, isIpv4, isIpv6, MAX_TRUSTED_PROXY_HOPS, plainIp } from '../../src/api/client-ip.ts';
import { createApiServer, stopServer } from '../../src/api/http.ts';
import { TokenBuckets } from '../../src/api/ratelimit.ts';
import { resolveTrustedProxyHops, UsageError } from '../../src/bin/env.ts';

const PEER = '10.0.0.5'; // the last proxy, as the TCP peer

test('N = 0 (default): the TCP peer, whatever X-Forwarded-For says (unchanged behaviour)', () => {
  assert.equal(clientKey(PEER, '1.2.3.4', 0), PEER);
  assert.equal(clientKey(PEER, ['1.2.3.4', '5.6.7.8'], 0), PEER);
  assert.equal(clientKey(PEER, undefined, 0), PEER);
  assert.equal(clientKey(undefined, '1.2.3.4', 0), 'unknown');
});

test('N > 0: the N-th entry from the RIGHT; a spoofed left part is never read', () => {
  // the client sends "6.6.6.6" itself; proxy 1 appends the client's real address 203.0.113.7
  assert.equal(clientKey(PEER, '6.6.6.6, 203.0.113.7', 1), '203.0.113.7');
  assert.equal(clientKey(PEER, '6.6.6.6,7.7.7.7,8.8.8.8, 203.0.113.7', 1), '203.0.113.7');
  // two proxies: proxy 1 appends the client, proxy 2 appends proxy 1
  assert.equal(clientKey(PEER, '6.6.6.6, 203.0.113.7, 10.0.0.4', 2), '203.0.113.7');
  // changing anything left of the trusted part does not change the key
  for (const spoof of ['1.1.1.1', '1.1.1.1, 2.2.2.2', 'garbage', '', '::1']) assert.equal(clientKey(PEER, `${spoof}, 203.0.113.7`, 1), '203.0.113.7', spoof);
});

test('a missing header falls back to the TCP peer', () => {
  assert.equal(clientKey(PEER, undefined, 1), PEER);
  assert.equal(clientKey(undefined, undefined, 1), 'unknown');
});

test('a malformed entry at the trusted position falls back to the TCP peer', () => {
  for (const bad of ['', ' ', 'not-an-ip', '203.0.113.7:4444', '[2001:db8::1]', '[2001:db8::1]:443', '203.0.113', '256.1.1.1', '203.0.113.7 x', 'unknown', '_hidden', 'for=203.0.113.7', '0x7f.1']) {
    assert.equal(clientKey(PEER, `6.6.6.6, ${bad}`, 1), PEER, JSON.stringify(bad));
  }
  assert.equal(clientKey(PEER, '', 1), PEER);
  assert.equal(clientKey(PEER, ',', 1), PEER);
  assert.equal(clientKey(PEER, '203.0.113.7,', 1), PEER, 'a trailing comma leaves an empty last entry: not an address');
});

test('N larger than the list falls back to the TCP peer', () => {
  assert.equal(clientKey(PEER, '203.0.113.7', 2), PEER);
  assert.equal(clientKey(PEER, '1.1.1.1, 203.0.113.7', 3), PEER);
  assert.equal(clientKey(PEER, '1.1.1.1, 203.0.113.7', 2), '1.1.1.1', 'exactly N entries: the leftmost is the N-th from the right');
});

test('IPv6: accepted at the trusted position, lower-cased; brackets / ports / zone-less garbage rejected', () => {
  assert.equal(clientKey(PEER, '6.6.6.6, 2001:DB8::7', 1), '2001:db8::7');
  assert.equal(clientKey(PEER, '2001:db8::1, ::ffff:203.0.113.7', 1), '::ffff:203.0.113.7');
  assert.equal(clientKey('::1', '6.6.6.6, 2001:db8:::7', 1), '::1');
  assert.equal(plainIp(' 2001:db8::1 '), '2001:db8::1');
  assert.equal(plainIp('2001:db8::g'), undefined);
});

test('the address check agrees with node:net isIP (the API itself may not import node:net) on valid and broken forms', () => {
  const samples = [
    '0.0.0.0', '127.0.0.1', '255.255.255.255', '203.0.113.7', '256.0.0.1', '1.2.3', '1.2.3.4.5', '01.2.3.4', '1.2.3.04', '1..2.3', ' 1.2.3.4', '1.2.3.4 ', '+1.2.3.4', '1.2.3.-4', '١.٢.٣.٤',
    '::', '::1', '1::', '2001:db8::7', '2001:DB8::7', '2001:0db8:0000:0000:0000:ff00:0042:8329', '1:2:3:4:5:6:7:8', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7', '1::2::3', ':1', '1:',
    '1::2:', ':::', '12345::', 'g::1', '::ffff:1.2.3.4', '::1.2.3.4', '1:2:3:4:5:6:1.2.3.4', '1:2:3:4:5:6:7:1.2.3.4', '1.2.3.4::', '1.2.3.4::1', '::1.2.3.4:1', '::ffff:1.2.3', '::ffff:256.1.1.1',
    'fe80::1%eth0', 'fe80::1%1', '[::1]', '::1/128', '1::2:3:4:5:6:7', '1:2:3:4:5:6:7::', '::2:3:4:5:6:7:8', '', 'localhost', '0x7f.0.0.1',
  ];
  for (const v of samples) {
    // one deliberate difference: a zone id ("%eth0") names an interface of the proxy's host, never a remote client: refused
    const want = v.includes('%') ? 0 : isIP(v);
    assert.equal(isIpv4(v) ? 4 : isIpv6(v) ? 6 : 0, want, JSON.stringify(v));
  }
});

test('several X-Forwarded-For headers are read as one list, in order', () => {
  assert.equal(clientKey(PEER, ['6.6.6.6', '203.0.113.7'], 1), '203.0.113.7');
  assert.equal(clientKey(PEER, ['6.6.6.6, 203.0.113.7', '10.0.0.4'], 2), '203.0.113.7');
});

test('LIQSENTRY_TRUSTED_PROXY_HOPS: default 0, integer 0..MAX, anything else is a usage error', () => {
  assert.equal(resolveTrustedProxyHops({}), 0);
  assert.equal(resolveTrustedProxyHops({ LIQSENTRY_TRUSTED_PROXY_HOPS: '' }), 0);
  assert.equal(resolveTrustedProxyHops({ LIQSENTRY_TRUSTED_PROXY_HOPS: '2' }), 2);
  assert.equal(resolveTrustedProxyHops({ LIQSENTRY_TRUSTED_PROXY_HOPS: String(MAX_TRUSTED_PROXY_HOPS) }), MAX_TRUSTED_PROXY_HOPS);
  for (const bad of ['-1', '1.5', 'one', ' 1', String(MAX_TRUSTED_PROXY_HOPS + 1), '0x1']) {
    assert.throws(() => resolveTrustedProxyHops({ LIQSENTRY_TRUSTED_PROXY_HOPS: bad }), UsageError, bad);
  }
});

// ---- through the real HTTP shell --------------------------------------------------------------------------------------------

const live: Server[] = [];
afterEach(() => { for (const s of live.splice(0)) { s.closeAllConnections(); s.close(); } });

async function boot(trustedProxyHops: number | undefined) {
  const server = createApiServer({
    allowOrigin: 'http://127.0.0.1:5173', limiter: new TokenBuckets({ burst: 1, perMinute: 1, now: () => 1_000_000 }),
    handle: async () => ({ status: 200, body: { data: 'ok' } }), ...(trustedProxyHops === undefined ? {} : { trustedProxyHops }),
  });
  live.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const get = (xff?: string): Promise<number> => new Promise((res, rej) => {
    request({ host: '127.0.0.1', port, path: '/v1/x', agent: false, headers: xff === undefined ? {} : { 'X-Forwarded-For': xff } }, (x) => { x.resume(); res(x.statusCode as number); }).on('error', rej).end();
  });
  return { get, stop: () => stopServer(server, 500) };
}

test('HTTP, 1 trusted hop: one bucket per real client; rotating the spoofed left part does not buy new tokens', async () => {
  const t = await boot(1);
  assert.equal(await t.get('9.9.9.1, 203.0.113.7'), 200);
  assert.equal(await t.get('9.9.9.2, 203.0.113.7'), 429, 'same real client, different spoof: same bucket');
  assert.equal(await t.get('203.0.113.8'), 200, 'another real client has its own bucket');
  assert.equal(await t.get(), 200, 'no header: the TCP peer bucket');
  assert.equal(await t.get('not-an-ip'), 429, 'malformed: the TCP peer bucket too (already empty)');
  assert.equal(await t.get('a, b, c, 203.0.113.8'), 429);
  await t.stop();
});

test('HTTP, hops absent or 0: X-Forwarded-For is ignored (unchanged behaviour)', async () => {
  for (const hops of [undefined, 0]) {
    const t = await boot(hops);
    assert.equal(await t.get('203.0.113.7'), 200);
    assert.equal(await t.get('203.0.113.8'), 429, `hops=${String(hops)}`);
    await t.stop();
  }
});
