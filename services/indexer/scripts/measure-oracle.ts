/**
 * P7-3a (S2): READ-ONLY measurement of a Chainlink price feed's round history.
 *
 *   LIQSENTRY_SEPOLIA_RPC_URL=... node scripts/measure-oracle.ts --network sepolia \
 *     --feed <proxy address> --heartbeat 3600 --rounds 2000 --out-json <path outside the repo> --out-md <path>
 *
 * - Only eth_call / eth_chainId / eth_getBlockByNumber (viem readContract, getChainId, getBlock). It cannot
 *   sign or send: there is no account, no wallet client and no key anywhere in this file.
 * - The RPC URL comes from the environment (sepolia -> LIQSENTRY_SEPOLIA_RPC_URL, mainnet ->
 *   LIQSENTRY_MAINNET_RPC_URL). It is NEVER printed or written: every error text is scrubbed first.
 * - The feed address is an argument (it is recorded, with its source, in docs/deploy/sepolia-sources.md).
 * - Walks back from latestRoundData() through getRoundData() inside the latest round's phase, stops on a
 *   phase change, on "no data", or when the RPC keeps refusing; a short run is reported, never padded.
 * - All arithmetic lives in scripts/oracle-stats.ts (pure, unit-tested).
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createPublicClient, http, parseAbi, type Address } from 'viem';
import { buildReport, planRoundIds, phaseOf, renderFeedMarkdown, type Round } from './oracle-stats.ts';

const ABI = parseAbi([
  'function decimals() view returns (uint8)',
  'function description() view returns (string)',
  'function version() view returns (uint256)',
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function getRoundData(uint80 _roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
]);

const NETWORKS = {
  sepolia: { env: 'LIQSENTRY_SEPOLIA_RPC_URL', chainId: 11155111 },
  mainnet: { env: 'LIQSENTRY_MAINNET_RPC_URL', chainId: 1 },
} as const;
type NetworkName = keyof typeof NETWORKS;

interface Args {
  network: NetworkName;
  feed: Address;
  heartbeat: number;
  rounds: number;
  chunk: number;
  pauseMs: number;
  expectDecimals: number;
  label: string;
  outJson: string | undefined;
  outMd: string | undefined;
}

class UsageError extends Error {}

export function parseArgs(argv: readonly string[]): Args {
  const m = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    if (!k.startsWith('--')) throw new UsageError(`unexpected argument: ${k}`);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new UsageError(`missing value for ${k}`);
    m.set(k.slice(2), v);
    i++;
  }
  const known = new Set(['network', 'feed', 'heartbeat', 'rounds', 'chunk', 'pause-ms', 'expect-decimals', 'label', 'out-json', 'out-md']);
  for (const k of m.keys()) if (!known.has(k)) throw new UsageError(`unknown option --${k}`);
  const network = m.get('network');
  if (network !== 'sepolia' && network !== 'mainnet') throw new UsageError('--network must be sepolia or mainnet');
  const feed = m.get('feed');
  if (!feed || !/^0x[0-9a-fA-F]{40}$/.test(feed)) throw new UsageError('--feed must be a 20-byte hex address');
  const int = (name: string, dflt: number, min: number, max: number): number => {
    const raw = m.get(name);
    const n = raw === undefined ? dflt : Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) throw new UsageError(`--${name} must be an integer in [${min}, ${max}]`);
    return n;
  };
  return {
    network,
    feed: feed as Address,
    heartbeat: int('heartbeat', 3600, 1, 7 * 86400),
    rounds: int('rounds', 2000, 2, 20000),
    chunk: int('chunk', 100, 1, 500),
    pauseMs: int('pause-ms', 250, 0, 10000),
    expectDecimals: int('expect-decimals', 8, 0, 18),
    label: m.get('label') ?? `${network} feed`,
    outJson: m.get('out-json'),
    outMd: m.get('out-md'),
  };
}

/** Remove the RPC URL (and any other URL) from a message before it reaches a terminal or a file. */
export function scrub(text: string, url: string): string {
  let t = url ? text.split(url).join('<RPC>') : text;
  t = t.replace(/https?:\/\/[^\s"')]+/g, '<url>');
  return t;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function describe(err: unknown, url: string): string {
  const e = err as { shortMessage?: string; message?: string; status?: number } | undefined;
  const msg = e?.shortMessage ?? e?.message ?? String(err);
  return scrub(`${e?.status ? `HTTP ${e.status}: ` : ''}${msg}`.split('\n')[0] ?? '', url);
}

function isRateLimit(err: unknown): boolean {
  const e = err as { status?: number; message?: string; shortMessage?: string } | undefined;
  const t = `${e?.shortMessage ?? ''} ${e?.message ?? ''}`.toLowerCase();
  return e?.status === 429 || t.includes('429') || t.includes('rate limit') || t.includes('too many requests') || t.includes('limit exceeded');
}

async function main(): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof UsageError ? e.message : String(e));
    return 64;
  }
  const net = NETWORKS[args.network];
  const url = process.env[net.env];
  if (!url) {
    console.error(`${net.env} is not set (value is never printed)`);
    return 2;
  }
  const client = createPublicClient({
    transport: http(url, { batch: { batchSize: 50, wait: 10 }, retryCount: 4, retryDelay: 500, timeout: 30_000 }),
  });

  try {
    const chainId = await client.getChainId();
    if (chainId !== net.chainId) {
      console.error(`STOP: chain id ${chainId}, expected ${net.chainId}`);
      return 3;
    }
    const address = args.feed;
    const code = await client.getCode({ address });
    if (!code || code === '0x') {
      console.error('STOP: no code at the feed address');
      return 3;
    }
    const [decimals, description, version, latest, head] = await Promise.all([
      client.readContract({ address, abi: ABI, functionName: 'decimals' }),
      client.readContract({ address, abi: ABI, functionName: 'description' }),
      client.readContract({ address, abi: ABI, functionName: 'version' }),
      client.readContract({ address, abi: ABI, functionName: 'latestRoundData' }),
      client.getBlock({ blockTag: 'latest' }),
    ]);
    if (decimals !== args.expectDecimals) {
      console.error(`STOP: decimals() = ${decimals}, expected ${args.expectDecimals}`);
      return 3;
    }
    const latestId = latest[0];
    const ids = planRoundIds(latestId, args.rounds);
    console.error(`feed: ${description} v${version}, decimals ${decimals}, phase ${phaseOf(latestId)}; fetching ${ids.length} rounds (chunk ${args.chunk})`);

    const got = new Map<bigint, Round>();
    let stoppedBecause: string | undefined;
    for (let off = 0; off < ids.length && stoppedBecause === undefined; off += args.chunk) {
      const part = ids.slice(off, off + args.chunk);
      let pending = part.filter((id) => !got.has(id));
      let lastErr: unknown;
      for (let attempt = 0; attempt < 6 && pending.length > 0; attempt++) {
        if (attempt > 0) await sleep(Math.min(8000, 500 * 2 ** attempt));
        const res = await Promise.allSettled(
          pending.map((id) => client.readContract({ address, abi: ABI, functionName: 'getRoundData', args: [id] })),
        );
        const still: bigint[] = [];
        res.forEach((r, i) => {
          const id = pending[i]!;
          if (r.status === 'fulfilled') {
            const [, answer, , updatedAt] = r.value;
            got.set(id, { roundId: id, answer, updatedAt: Number(updatedAt) });
          } else {
            lastErr = r.reason;
            still.push(id);
          }
        });
        pending = still;
        // a revert (not a rate limit) will not heal by retrying: stop at once
        if (pending.length > 0 && lastErr !== undefined && !isRateLimit(lastErr) && attempt >= 1) break;
      }
      if (pending.length > 0) {
        stoppedBecause = `RPC refused ${pending.length} getRoundData calls after retries (${describe(lastErr, url)})`;
      }
      await sleep(args.pauseMs);
      console.error(`  ${Math.min(off + args.chunk, ids.length)}/${ids.length}`);
    }

    // contiguous run from the newest round only: stop at the first missing id
    const ordered: Round[] = [];
    for (const id of ids) {
      const r = got.get(id);
      if (!r) {
        stoppedBecause ??= 'a round in the middle was unavailable';
        break;
      }
      ordered.push(r);
    }
    ordered.reverse(); // oldest -> newest
    const short = ordered.length < args.rounds && stoppedBecause === undefined ? 'reached the start of the phase' : stoppedBecause;

    const report = buildReport({
      label: args.label,
      chainId,
      decimals,
      heartbeat: args.heartbeat,
      phaseId: phaseOf(latestId),
      requestedRounds: args.rounds,
      rounds: ordered,
      stoppedBecause: short,
    });
    const header = [
      `Feed: ${description} (version ${version}); chain id ${chainId}; heartbeat công bố ${args.heartbeat} s.`,
      `Đọc lúc block ${head.number} (timestamp ${head.timestamp}); round mới nhất cách block đó ${Number(head.timestamp) - Number(latest[3])} s.`,
      '',
    ].join('\n');
    const md = `${header}\n${renderFeedMarkdown(report)}\n`;
    if (args.outMd) writeFileSync(args.outMd, md);
    if (args.outJson) {
      writeFileSync(
        args.outJson,
        JSON.stringify(
          { ...report, blockNumber: head.number.toString(), blockTimestamp: head.timestamp.toString(), description, version },
          (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
          1,
        ),
      );
    }
    process.stdout.write(md);
    return 0;
  } catch (e) {
    console.error(`FAILED: ${describe(e, url)}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
