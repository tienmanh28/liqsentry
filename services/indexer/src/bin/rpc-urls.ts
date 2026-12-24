/**
 * Which RPC nodes a process may read from besides LIQSENTRY_RPC_URL (P7-E1). One public node is not enough for the hosted worker: on
 * 23/12/2026 the only one it had rate limited the host's address and the history page went down with it.
 *   LIQSENTRY_RPC_FALLBACK_URLS   comma-separated https urls, tried in order after LIQSENTRY_RPC_URL; "none" = no fallback.
 * Unset: the hosted launcher uses HOSTED_RPC_FALLBACKS of its chain, every other command has no fallback.
 * An error names the variable, never its value (a url may hold a provider key).
 */
import { UsageError } from './usage-error.ts';

export const FALLBACK_VAR = 'LIQSENTRY_RPC_FALLBACK_URLS';
export const NO_FALLBACK = 'none';
export const MAX_FALLBACKS = 5;
/** Public nodes without a key, by chain. Each answered eth_getBlockReceipts for an old block when it was added (docs/deploy/INCIDENT-2026-12-23-rpc-rate-limit.md). */
export const HOSTED_RPC_FALLBACKS: Readonly<Record<number, readonly string[]>> = {
  11155111: ['https://sepolia.gateway.tenderly.co', 'https://sepolia.drpc.org', 'https://ethereum-sepolia-rpc.publicnode.com'],
};

export const isLoopbackHost = (h: string): boolean => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
const same = (a: string, b: string): boolean => new URL(a).href === new URL(b).href;

/** The value of LIQSENTRY_RPC_FALLBACK_URLS as a list, without the primary and without repeats; [] when unset or "none". */
export function parseRpcFallbacks(value: string | undefined, primary: string): string[] {
  if (value === undefined || value.trim() === '' || value.trim() === NO_FALLBACK) return [];
  const out: string[] = [];
  for (const part of value.split(',').map((s) => s.trim())) {
    let u: URL;
    try {
      u = new URL(part);
    } catch {
      throw new UsageError(`${FALLBACK_VAR}: comma-separated urls (or "${NO_FALLBACK}") expected`);
    }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopbackHost(u.hostname))) throw new UsageError(`${FALLBACK_VAR}: https expected (http only towards loopback)`);
    if (!same(part, primary) && !out.some((x) => same(x, part))) out.push(part);
  }
  if (out.length > MAX_FALLBACKS) throw new UsageError(`${FALLBACK_VAR}: at most ${MAX_FALLBACKS} urls expected`);
  return out;
}

/** The hosted launcher's list: the variable when it is set, else the public nodes of the chain. A loopback primary (local tests) never gets a public node. */
export function hostedRpcFallbacks(value: string | undefined, primary: string, chainId: number): string[] {
  if (value !== undefined && value.trim() !== '') return parseRpcFallbacks(value, primary);
  if (isLoopbackHost(new URL(primary).hostname)) return [];
  return parseRpcFallbacks((HOSTED_RPC_FALLBACKS[chainId] ?? []).join(','), primary);
}
