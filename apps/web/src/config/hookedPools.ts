import { getAddress, isAddress, type Address } from 'viem';
import {
  ALL_HOOK_MASK,
  LiqSentryError,
  TRADEGUARD_HOOK_FLAGS,
  validatePoolKey,
  type Deployment,
  type PoolKey,
  type ReadClient,
} from '../../../../packages/sdk/src/index.ts';
import { tradeGuardHookAbi } from '../lib/tradeguardAbi.ts';

/**
 * TradeGuard pools of the runtime config (P5 Phase 2, Gate 1). The FULL 5-field PoolKey of every
 * entry is the app's `allowedHookedPools` (SDK, Owner decision A 19/11/2026); nothing else is
 * allowlisted. Before use, every entry is checked on-chain against the hook itself
 * (checkHookedPools); any mismatch makes the whole deployment check fail (fail-closed).
 */
export type GuardInfo = {
  readonly hook: Address;
  readonly oracle: Address;
  readonly maxDeviationBps: bigint;
  readonly maxAgeSeconds: bigint;
};
export type HookedPoolConfig = { readonly name: string; readonly key: PoolKey; readonly guard: GuardInfo };

function bad(what: string): never {
  throw new LiqSentryError('INVALID_INPUT', `runtime config: ${what}`);
}

function addr(v: unknown, what: string): Address {
  if (typeof v !== 'string' || !isAddress(v, { strict: false })) bad(`${what} is not an address`);
  return getAddress(v);
}

function posInt(v: unknown, max: number, what: string): bigint {
  if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0 || v > max) bad(`${what} must be an integer in 1..${max}`);
  return BigInt(v);
}

const sameKey = (a: PoolKey, b: PoolKey) =>
  a.currency0 === b.currency0 && a.currency1 === b.currency1 && a.fee === b.fee && a.tickSpacing === b.tickSpacing && a.hooks === b.hooks;

/** `hookedPools` of deployment.local.json; absent = no hooked pool (and an empty allowlist). */
export function parseHookedPools(raw: unknown, knownTokens: readonly Address[]): readonly HookedPoolConfig[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) bad('hookedPools must be an array');
  const entries = raw.map((e: unknown, i): HookedPoolConfig => {
    const w = `hookedPools[${i}]`;
    if (typeof e !== 'object' || e === null) bad(`${w} is not an object`);
    const p = e as Record<string, unknown>;
    const name = p['name'];
    if (typeof name !== 'string' || name.length === 0 || name.length > 40) bad(`${w}.name`);
    const k = p['poolKey'] as Record<string, unknown> | undefined;
    if (typeof k !== 'object' || k === null) bad(`${w}.poolKey missing`);
    const fee = k['fee'];
    const tickSpacing = k['tickSpacing'];
    if (typeof fee !== 'number' || typeof tickSpacing !== 'number') bad(`${w}.poolKey fee/tickSpacing must be numbers`);
    const key: PoolKey = {
      currency0: addr(k['currency0'], `${w}.poolKey.currency0`),
      currency1: addr(k['currency1'], `${w}.poolKey.currency1`),
      fee,
      tickSpacing,
      hooks: addr(k['hooks'], `${w}.poolKey.hooks`),
    };
    const hook = addr(p['hook'], `${w}.hook`);
    if (hook !== key.hooks) bad(`${w}.hook differs from poolKey.hooks`);
    for (const t of [key.currency0, key.currency1]) if (!knownTokens.includes(t)) bad(`${w} uses an unknown token`);
    const guard: GuardInfo = {
      hook,
      oracle: addr(p['oracle'], `${w}.oracle`),
      maxDeviationBps: posInt(p['maxDeviationBps'], 10_000, `${w}.maxDeviationBps`),
      maxAgeSeconds: posInt(p['maxAgeSeconds'], 86_400 * 365, `${w}.maxAgeSeconds`),
    };
    return { name, key, guard };
  });
  const keys = entries.map((e) => e.key);
  entries.forEach((e, i) => {
    if (keys.findIndex((k) => sameKey(k, e.key)) !== i) bad(`hookedPools[${i}] duplicates another entry`);
    // TradeGuard shape (sorted pair, fee = DYNAMIC_FEE_FLAG, hook bits exactly 0x0080), via the SDK.
    try {
      validatePoolKey(e.key, { allowedHookedPools: keys });
    } catch (err) {
      bad(`hookedPools[${i}]: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  return entries;
}

/**
 * On-chain identity of every TradeGuard pool: hook code, permission bits, `supportedKey()` equal on
 * all 5 fields, `poolManager()` = this deployment, `oracle()` / `maxDeviationBps()` / `maxAge()` as
 * configured, oracle code. Returns undefined when all match, else what differs (app refuses).
 */
export async function checkHookedPools(client: ReadClient, d: Deployment, pools: readonly HookedPoolConfig[]): Promise<string | undefined> {
  for (const p of pools) {
    const g = p.guard;
    const at = `hooked pool "${p.name}"`;
    if ((BigInt(g.hook) & ALL_HOOK_MASK) !== TRADEGUARD_HOOK_FLAGS) return `${at}: hook address bits are not beforeSwap-only`;
    const code = await client.getCode({ address: g.hook });
    if (code === undefined || code === '0x') return `${at}: no code at hook ${g.hook}`;
    const read = <T,>(functionName: 'poolManager' | 'oracle' | 'maxAge' | 'maxDeviationBps' | 'supportedKey') =>
      client.readContract({ address: g.hook, abi: tradeGuardHookAbi, functionName }) as Promise<T>;
    let onchain: { key: PoolKey; manager: Address; oracle: Address; maxAge: bigint; maxDev: bigint };
    try {
      const sk = await read<{ currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address }>('supportedKey');
      onchain = {
        key: { currency0: getAddress(sk.currency0), currency1: getAddress(sk.currency1), fee: Number(sk.fee), tickSpacing: Number(sk.tickSpacing), hooks: getAddress(sk.hooks) },
        manager: getAddress(await read<Address>('poolManager')),
        oracle: getAddress(await read<Address>('oracle')),
        maxAge: await read<bigint>('maxAge'),
        maxDev: await read<bigint>('maxDeviationBps'),
      };
    } catch {
      return `${at}: contract at ${g.hook} is not a LiqSentry TradeGuard hook`;
    }
    if (!sameKey(onchain.key, p.key)) return `${at}: configured PoolKey differs from the hook's supportedKey()`;
    if (onchain.manager !== d.poolManager) return `${at}: hook serves another PoolManager`;
    if (onchain.oracle !== g.oracle) return `${at}: hook oracle differs from the config`;
    if (onchain.maxDev !== g.maxDeviationBps) return `${at}: maxDeviationBps on-chain ${onchain.maxDev} != config ${g.maxDeviationBps}`;
    if (onchain.maxAge !== g.maxAgeSeconds) return `${at}: maxAge on-chain ${onchain.maxAge} != config ${g.maxAgeSeconds}`;
    const oc = await client.getCode({ address: g.oracle });
    if (oc === undefined || oc === '0x') return `${at}: no code at oracle ${g.oracle}`;
  }
  return undefined;
}
