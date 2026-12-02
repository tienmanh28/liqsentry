/**
 * Who is "the client" for the rate limit (P7-1 gate 3). By default (0 trusted hops) it is the TCP peer, as before, and
 * X-Forwarded-For is ignored. Behind N reverse proxies that each APPEND the address they received the request from, the peer
 * is the last proxy, and the client is the N-th entry of X-Forwarded-For counted from the RIGHT: the entries to its right were
 * written by the trusted proxies, everything to its left was written by the client and can be anything, so it is never read.
 * A missing header, a list shorter than N, or an entry at that position that is not a plain IPv4 / IPv6 address falls back to
 * the TCP peer (all such requests then share the proxy's bucket: stricter, never looser).
 */

/** upper bound of LIQSENTRY_TRUSTED_PROXY_HOPS: more than a few proxies in front of the API is a misconfiguration */
export const MAX_TRUSTED_PROXY_HOPS = 10;

// The API process imports no socket module (test/unit/no-signing.test.ts), so the address check is written out here.
const OCTET = '(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])';
const IPV4 = new RegExp(`^${OCTET}(\\.${OCTET}){3}$`);
const GROUP = /^[0-9a-f]{1,4}$/;

/** dotted IPv4, four decimal octets 0..255 without leading zeros */
export const isIpv4 = (v: string): boolean => IPV4.test(v);

/** IPv6 text form (RFC 4291 2.2): 8 groups, or fewer with one "::", an optional dotted IPv4 tail; no zone, no brackets */
export function isIpv6(v: string): boolean {
  const halves = v.toLowerCase().split('::');
  if (halves.length > 2) return false;
  const groups = halves.map((h) => (h === '' ? [] : h.split(':')));
  const all = groups.flat();
  let count = all.length;
  const last = groups[groups.length - 1] ?? [];
  const tail = last[last.length - 1]; // only the very end may be dotted ("1.2.3.4::" is not an address)
  if (tail !== undefined && tail.includes('.')) {
    if (!isIpv4(tail)) return false;
    all.pop();
    count += 1; // an IPv4 tail is two groups
  }
  if (!all.every((g) => GROUP.test(g))) return false;
  return halves.length === 2 ? count <= 7 : count === 8;
}

/** a plain IP address, canonical enough for a bucket key (IPv6 lower-cased); undefined for anything else (port, brackets, name, empty) */
export function plainIp(raw: string): string | undefined {
  const v = raw.trim();
  if (isIpv4(v)) return v;
  if (isIpv6(v)) return v.toLowerCase();
  return undefined;
}

export function clientKey(peer: string | undefined, forwardedFor: string | readonly string[] | undefined, trustedHops: number): string {
  const fallback = peer ?? 'unknown';
  if (!Number.isInteger(trustedHops) || trustedHops <= 0) return fallback;
  if (forwardedFor === undefined) return fallback;
  const list = (typeof forwardedFor === 'string' ? forwardedFor : forwardedFor.join(',')).split(',');
  if (list.length < trustedHops) return fallback;
  return plainIp(list[list.length - trustedHops] as string) ?? fallback;
}
