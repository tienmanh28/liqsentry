// P7-3b part C (C2): shared code of the three evidence tools (swap, blocked swap, LP lifecycle).
// Self-review by the model family that wrote it, NOT an independent review.
//
// Rules this file enforces for every tool:
//  - the tools use the FROZEN SDK (packages/sdk/src) for quoting, pricing, planning and simulation; nothing of
//    that logic is rewritten here. The SDK and viem are loaded by path (no new dependency, no file added under
//    packages/sdk);
//  - nothing signs by itself. Default = read-only + eth_call. `--execute` sends through `cast send`, after a typed
//    confirmation that cannot be skipped: with `--account <keystore name>` (cast asks for the password) or, on a
//    LOCAL node only, with `--unlocked --from <dev account>`. No private key is read from env or from a file;
//  - the RPC URL comes from LIQSENTRY_SEPOLIA_RPC_URL or a LOOPBACK --rpc-url, is handed to cast through the child
//    environment, and is never printed (every message passes scrub());
//  - full transaction hashes are never printed (10 hex characters only).
//  - the READ-ONLY mode of the blocked-swap tool (P7-3b part D) builds its client with `readOnlyTransport`: an allowlist
//    of five JSON-RPC methods (below). A transaction, anvil_*, evm_*, debug_* or an eth_call with a state override is
//    refused inside this process, before anything is sent.
// Exit codes: 0 ok | 1 a check failed | 2 usage | 3 NOT RUN (no RPC; also: read-only mode could not run for lack of
//             test-token balance) | 4 wrong chain / bad manifest | 5 confirmation mismatch | 13 a broadcast failed.
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO: string = resolve(HERE, '..');
const SDK_DIR = join(REPO, 'packages', 'sdk');

// ------------------------------------------------------------------------------------------ module loading
export async function loadViem(): Promise<any> {
  const dir = join(SDK_DIR, 'node_modules', 'viem');
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return import(pathToFileURL(join(dir, pkg.exports['.'].import)).href);
}
export async function loadSdk(): Promise<any> {
  return import(pathToFileURL(join(SDK_DIR, 'src', 'index.ts')).href);
}
export const viem: any = await loadViem();
export const sdk: any = await loadSdk();

export const DYNAMIC_FEE_FLAG = 0x800000;
export const EXIT = { OK: 0, FAILED: 1, USAGE: 2, NOT_RUN: 3, CHAIN: 4, CONFIRM: 5, BROADCAST: 13 } as const;

// ------------------------------------------------------------------------------------------ scrubbing
const URL_RE = /[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s"'<>)]+/g;
const HEX64_RE = /(?<![0-9a-fA-F])(0x)?[0-9a-fA-F]{64}(?![0-9a-fA-F])/g;
/** Removes anything that must never reach a screen or a log: URLs and 32-byte hex (hashes, keys). */
export function scrub(text: unknown): string {
  return String(text).replace(URL_RE, '<url>').replace(HEX64_RE, (m) => `${m.slice(0, m.startsWith('0x') ? 10 : 8)}…`);
}
/** Transaction hash for display: 10 hex characters, never the whole hash. */
export function shortHash(h: string): string {
  return `${h.slice(0, 10)}…`;
}
export function errText(e: any): string {
  const m = typeof e?.shortMessage === 'string' ? e.shortMessage : typeof e?.message === 'string' ? e.message : String(e);
  return scrub(m).replace(/\s+/g, ' ').slice(0, 300);
}
export function die(code: number, message: string): never {
  process.stderr.write(`${scrub(message)}\n`);
  process.exit(code);
}

// ------------------------------------------------------------------------------------------ report
export type Status = 'PASS' | 'FAIL' | 'INFO' | 'NOT RUN';
export type Row = { id: string; status: Status; check: string; detail: string };

export class Report {
  readonly rows: Row[] = [];
  readonly data: Record<string, unknown> = {};
  readonly tool: string;
  constructor(tool: string) {
    this.tool = tool;
  }
  add(id: string, status: Status, check: string, detail = ''): void {
    this.rows.push({ id, status, check, detail: scrub(detail) });
  }
  pass(id: string, check: string, detail = ''): void { this.add(id, 'PASS', check, detail); }
  fail(id: string, check: string, detail = ''): void { this.add(id, 'FAIL', check, detail); }
  info(id: string, check: string, detail = ''): void { this.add(id, 'INFO', check, detail); }
  notRun(id: string, check: string, detail = ''): void { this.add(id, 'NOT RUN', check, detail); }
  /** PASS when `ok`, FAIL otherwise. */
  expect(id: string, check: string, ok: boolean, detail = ''): boolean {
    this.add(id, ok ? 'PASS' : 'FAIL', check, detail);
    return ok;
  }
  count(s: Status): number { return this.rows.filter((r) => r.status === s).length; }
  get failedIds(): string[] { return this.rows.filter((r) => r.status === 'FAIL').map((r) => r.id); }
  render(json: boolean, header: Record<string, unknown> = {}): string {
    if (json) {
      return JSON.stringify(
        {
          schema: 'liqsentry-p7-evidence/1',
          tool: this.tool,
          ...header,
          rows: this.rows,
          summary: { pass: this.count('PASS'), fail: this.count('FAIL'), info: this.count('INFO'), notRun: this.count('NOT RUN') },
          failedIds: this.failedIds,
          data: this.data,
        },
        (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
        2,
      );
    }
    const lines = this.rows.map((r) => `${r.id.padEnd(5)} ${r.status.padEnd(7)} ${r.check}${r.detail ? ` | ${r.detail}` : ''}`);
    lines.push(
      `SUMMARY tool=${this.tool} pass=${this.count('PASS')} fail=${this.count('FAIL')} info=${this.count('INFO')} notrun=${this.count('NOT RUN')}`,
      `FAILED_IDS=${this.failedIds.join(',')}`,
    );
    return lines.join('\n');
  }
}

// ------------------------------------------------------------------------------------------ arguments
export type FlagSpec = Record<string, { type: 'string' | 'boolean' }>;
/** Strict: an unknown option is a usage error (exit 2). There is no signer/key option by design. */
export function parseFlags(argv: string[], spec: FlagSpec): { values: Record<string, any>; positionals: string[] } {
  try {
    const r = (parseArgs as any)({ args: argv, options: spec, allowPositionals: true, strict: true });
    return { values: r.values, positionals: r.positionals };
  } catch (e: any) {
    return die(EXIT.USAGE, `usage: ${errText(e)}`);
  }
}
export function isLoopbackUrl(u: string): boolean {
  try {
    const h = new URL(u).hostname;
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1';
  } catch {
    return false;
  }
}

/** `--rpc-url` must be loopback (a real URL would sit in the shell history); otherwise LIQSENTRY_SEPOLIA_RPC_URL. */
export function resolveRpc(argUrl: string | undefined, env: Record<string, string | undefined> = process.env): { url: string; loopback: boolean } {
  if (argUrl !== undefined) {
    if (!isLoopbackUrl(argUrl)) die(EXIT.USAGE, 'usage: --rpc-url must be a loopback URL; for a real network export LIQSENTRY_SEPOLIA_RPC_URL instead');
    return { url: argUrl, loopback: true };
  }
  const v = env.LIQSENTRY_SEPOLIA_RPC_URL;
  if (v === undefined || v === '') die(EXIT.NOT_RUN, 'NOT RUN: LIQSENTRY_SEPOLIA_RPC_URL is not set and no loopback --rpc-url given (this is not a pass)');
  return { url: v, loopback: isLoopbackUrl(v) };
}

// ------------------------------------------------------------------------------------------ files: manifest, sources
export function assertOutsideRepo(path: string): string {
  const real = realpathSync(path);
  if (real === REPO || real.startsWith(REPO + sep)) die(EXIT.USAGE, 'usage: the manifest must live OUTSIDE the repository');
  return real;
}

export type Manifest = {
  chainId: number;
  sender: string;
  contracts: { mockWeth: string; mockUsdc: string; adapter: string; hook: string };
  uniswap: { poolManager: string; positionManager: string; permit2: string };
  parameters: { maxAge: number; maxDeviationBps: number; tickSpacing: number };
  pool: { poolId: string; currency0: string; currency1: string; wethIsCurrency0: boolean; tokenId: number | string };
};

/** Shape check of a stage-C manifest (the on-chain truth is checked by scripts/post_deploy_check.py). */
export function validateManifest(m: any): Manifest {
  const bad = (why: string): never => die(EXIT.CHAIN, `manifest: ${why}`);
  if (m === null || typeof m !== 'object') bad('not an object');
  if (m.schema !== 'liqsentry-p7-deploy-manifest/1') bad('schema is not liqsentry-p7-deploy-manifest/1');
  if (m.stage !== 'C') bad('stage is not C (the evidence tools need the minted position)');
  if (!Number.isSafeInteger(m.chainId)) bad('chainId missing');
  for (const k of ['mockWeth', 'mockUsdc', 'adapter', 'hook']) if (!viem.isAddress(m.contracts?.[k], { strict: false })) bad(`contracts.${k} is not an address`);
  for (const k of ['poolManager', 'positionManager', 'permit2']) if (!viem.isAddress(m.uniswap?.[k], { strict: false })) bad(`uniswap.${k} is not an address`);
  if (!viem.isAddress(m.sender, { strict: false })) bad('sender is not an address');
  for (const k of ['currency0', 'currency1']) if (!viem.isAddress(m.pool?.[k], { strict: false })) bad(`pool.${k} is not an address`);
  if (typeof m.pool?.wethIsCurrency0 !== 'boolean') bad('pool.wethIsCurrency0 missing');
  if (!Number.isSafeInteger(m.parameters?.tickSpacing) || !Number.isSafeInteger(m.parameters?.maxDeviationBps) || !Number.isSafeInteger(m.parameters?.maxAge)) bad('parameters missing');
  if (m.pool.tokenId === undefined || BigInt(m.pool.tokenId) <= 0n) bad('pool.tokenId missing');
  const weth = viem.getAddress(m.contracts.mockWeth);
  const usdc = viem.getAddress(m.contracts.mockUsdc);
  const [c0, c1] = [viem.getAddress(m.pool.currency0), viem.getAddress(m.pool.currency1)];
  if (m.pool.wethIsCurrency0 ? c0 !== weth || c1 !== usdc : c0 !== usdc || c1 !== weth) bad('pool currencies do not match wethIsCurrency0 and the mock tokens');
  return m as Manifest;
}

/** Address of one row of docs/deploy/sepolia-sources.md (the only source of the Uniswap addresses). */
export function sourceAddress(markdown: string, label: string): string {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hits = [...markdown.matchAll(new RegExp('^\\|\\s*' + esc + '\\s*\\|\\s*`(0x[0-9a-fA-F]{40})`', 'gm'))];
  if (hits.length !== 1) die(EXIT.CHAIN, `sepolia-sources.md: label '${label}' matched ${hits.length} rows (need exactly 1)`);
  return viem.getAddress(hits[0]![1]!);
}

// ------------------------------------------------------------------------------------------ price helpers (display and direction only)
/** ceil(|p18 - o18| * 10000 / o18): the definition of DeviationMath.deviationBps. */
export function deviationBps(p18: bigint, o18: bigint): bigint {
  if (o18 <= 0n) throw new Error('oracle price must be positive');
  const delta = p18 > o18 ? p18 - o18 : o18 - p18;
  const n = delta * 10000n;
  return n / o18 + (n % o18 === 0n ? 0n : 1n);
}
/** Which input token moves the pool price TOWARD the oracle: pool above oracle => sell WETH; below => sell the quote token. */
export function improvingTokenIn(p18: bigint, o18: bigint): 'weth' | 'usdc' | null {
  if (p18 > o18) return 'weth';
  if (p18 < o18) return 'usdc';
  return null;
}
export function ratioToP18(r: { numerator: bigint; denominator: bigint }): bigint {
  return (r.numerator * 10n ** 18n) / r.denominator;
}

// ------------------------------------------------------------------------------------------ revert decoding
/** Error declarations of the TradeGuard sources, read FROM THE FILES (never typed from memory). */
export function hookErrorSignatures(repo: string = REPO): string[] {
  const files = [
    'src/tradeguard/LiqSentryHook.sol',
    'src/tradeguard/oracle/ChainlinkOracleAdapter.sol',
    'src/tradeguard/libraries/PriceMath.sol',
    'src/tradeguard/libraries/DeviationMath.sol',
  ];
  const seen = new Set<string>();
  for (const f of files) {
    const text = readFileSync(join(repo, f), 'utf8');
    for (const m of text.matchAll(/^\s*error\s+(\w+)\(([^)]*)\);/gm)) seen.add(`error ${m[1]}(${m[2]!.trim()})`);
  }
  return [...seen].sort();
}
/** The V4Quoter wraps every non-QuoteSwap revert in UnexpectedRevertBytes(bytes); declared in v4-periphery (read from the file). */
export function quoterWrapperSignatures(repo: string = REPO): string[] {
  const text = readFileSync(join(repo, 'lib/v4-periphery/src/libraries/QuoterRevert.sol'), 'utf8');
  const out = [...text.matchAll(/^\s*error\s+(UnexpectedRevertBytes)\(([^)]*)\);/gm)].map((m) => `error ${m[1]}(${m[2]!.trim()})`);
  if (out.length !== 1) throw new Error('QuoterRevert.sol: expected exactly one UnexpectedRevertBytes declaration');
  return out;
}
let abiCache: any;
export function revertAbi(): any {
  abiCache ??= [...sdk.knownErrorsAbi, ...viem.parseAbi(hookErrorSignatures()), ...viem.parseAbi(quoterWrapperSignatures())];
  return abiCache;
}

export type RevertStep = { name: string | null; selector: string; args: unknown[] };
export type Decoded = { steps: RevertStep[]; leaf: RevertStep; wrappedTargets: string[] };
/** ExecutionFailed(cmd, message) | UnexpectedRevertBytes(bytes) -> WrappedError(target, selector, reason, details) -> reason ... down to the leaf. */
export function decodeRevertChain(data: string, abi: any = revertAbi()): Decoded {
  const steps: RevertStep[] = [];
  const wrappedTargets: string[] = [];
  let cur = data;
  for (let i = 0; i < 6; i++) {
    const selector = cur.slice(0, 10);
    let d: any;
    try {
      d = viem.decodeErrorResult({ abi, data: cur });
    } catch {
      const leaf = { name: null, selector, args: [] as unknown[] };
      steps.push(leaf);
      return { steps, leaf, wrappedTargets };
    }
    const step = { name: d.errorName as string, selector, args: [...(d.args ?? [])] as unknown[] };
    steps.push(step);
    if (d.errorName === 'ExecutionFailed') cur = d.args[1];
    else if (d.errorName === 'UnexpectedRevertBytes') cur = d.args[0];
    else if (d.errorName === 'WrappedError') {
      wrappedTargets.push(viem.getAddress(d.args[0]));
      cur = d.args[2];
    } else return { steps, leaf: step, wrappedTargets };
  }
  return { steps, leaf: steps[steps.length - 1]!, wrappedTargets };
}

export type Verdict = 'ALLOWED' | 'BLOCKED_WORSENING' | 'HOOK_REJECTED_OTHER' | 'FAILED_AFTER_HOOK' | 'UNDECODED';
export type Classified = { verdict: Verdict; chain: string; leaf: RevertStep | null; viaHook: boolean };
const HOOK_NAMES = new Set(
  hookErrorSignatures().map((s) => /^error (\w+)/.exec(s)![1]!),
);
function stepText(s: RevertStep): string {
  const a = s.args.map((x) => (typeof x === 'bigint' ? x.toString() : String(x))).join(',');
  return s.name === null ? `unknown(${s.selector})` : `${s.name}(${a.length > 60 ? a.slice(0, 60) + '…' : a})`;
}
/**
 * One simulation -> one verdict. BLOCKED_WORSENING needs BOTH the leaf error WorseningSwapBlocked AND a WrappedError
 * whose target is the pool's hook; a revert that is not from the hook can never be reported as a guard block.
 */
export function classifySimulation(sim: { ok: boolean; cause?: unknown }, hook: string): Classified {
  if (sim.ok) return { verdict: 'ALLOWED', chain: 'eth_call succeeded', leaf: null, viaHook: false };
  const data: string | undefined = sdk.extractRevertData(sim.cause);
  if (data === undefined || data === '0x') return { verdict: 'UNDECODED', chain: `no revert data: ${errText(sim.cause)}`, leaf: null, viaHook: false };
  const dec = decodeRevertChain(data);
  const chain = dec.steps.map(stepText).join(' > ');
  const hookAddr = viem.getAddress(hook);
  const viaHook = dec.wrappedTargets.length > 0 && dec.wrappedTargets[dec.wrappedTargets.length - 1] === hookAddr;
  if (viaHook && dec.leaf.name === 'WorseningSwapBlocked') return { verdict: 'BLOCKED_WORSENING', chain, leaf: dec.leaf, viaHook };
  if (viaHook && dec.leaf.name !== null && HOOK_NAMES.has(dec.leaf.name)) return { verdict: 'HOOK_REJECTED_OTHER', chain, leaf: dec.leaf, viaHook };
  if (dec.leaf.name === null && !viaHook) return { verdict: 'UNDECODED', chain, leaf: dec.leaf, viaHook };
  return { verdict: 'FAILED_AFTER_HOOK', chain, leaf: dec.leaf, viaHook };
}

// ------------------------------------------------------------------------------------------ read-only transport
/** The only JSON-RPC methods the read-only mode may use: what the SDK reads (chain id, block, code) and eth_call. */
export const READ_ONLY_RPC_METHODS: readonly string[] = ['eth_chainId', 'eth_blockNumber', 'eth_getBlockByNumber', 'eth_call', 'eth_getCode'];
export type RpcStats = Map<string, number>;
type RpcRequest = (args: { method: string; params?: unknown }, opts?: unknown) => Promise<unknown>;
/**
 * Wraps a viem transport request: a method outside READ_ONLY_RPC_METHODS is refused (nothing leaves the process), and an
 * eth_call with a third parameter (state override) is refused. Counts the calls that were let through.
 */
export function guardRequest(inner: RpcRequest, stats: RpcStats): RpcRequest {
  return async (args, opts) => {
    if (!READ_ONLY_RPC_METHODS.includes(args.method)) throw new Error(`read-only mode: the RPC method ${args.method} is refused`);
    if (args.method === 'eth_call' && Array.isArray(args.params) && args.params.length > 2) throw new Error('read-only mode: eth_call with a state override is refused');
    stats.set(args.method, (stats.get(args.method) ?? 0) + 1);
    return inner(args, opts);
  };
}
/** viem http transport whose `request` passes through guardRequest. */
export function readOnlyTransport(url: string, stats: RpcStats): any {
  const make = viem.http(url);
  return (o: any) => {
    const t = make(o);
    return { ...t, request: guardRequest(t.request, stats) };
  };
}

// ------------------------------------------------------------------------------------------ context
export type Ctx = {
  rpcUrl: string;
  loopback: boolean;
  client: any;
  manifest: Manifest;
  deployment: any;
  quoter: string;
  poolKey: any;
  allowed: any[];
  weth: string;
  usdc: string;
  decimals: Record<string, number>;
  hook: string;
  adapter: string;
  maxAge: bigint;
  maxBps: bigint;
  caller: string;
  chainId: number;
  /** Set only by the read-only mode: the RPC methods that went out, counted. */
  rpcStats?: RpcStats;
};

export const erc20Abi: any = viem.parseAbi([
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function mint(address to, uint256 amount)',
]);
export const oracleAbi: any = viem.parseAbi(['function latestPrice18(uint256 callerMaxAge) view returns (uint256 price18, uint256 updatedAt)']);

/** Everything the tools need, built from files and checked against the chain. Rows go to `report`. */
export async function loadContext(o: { manifest: string; rpcUrl?: string; caller?: string; report: Report; readOnly?: boolean }): Promise<Ctx> {
  const { report } = o;
  const rpc = resolveRpc(o.rpcUrl);
  let manifest: Manifest;
  try {
    manifest = validateManifest(JSON.parse(readFileSync(assertOutsideRepo(o.manifest), 'utf8')));
  } catch (e: any) {
    return die(EXIT.CHAIN, `manifest unreadable: ${errText(e)}`);
  }
  const rpcStats: RpcStats | undefined = o.readOnly === true ? new Map() : undefined;
  const client = viem.createPublicClient({ transport: rpcStats === undefined ? viem.http(rpc.url) : readOnlyTransport(rpc.url, rpcStats) });
  let chainId: number;
  try {
    chainId = await client.getChainId();
  } catch (e) {
    return die(EXIT.NOT_RUN, `NOT RUN: the node does not answer (${errText(e)})`);
  }
  if (chainId !== manifest.chainId) die(EXIT.CHAIN, `wrong chain: node ${chainId}, manifest ${manifest.chainId}`);
  report.pass('N01', 'chain id equals the manifest', String(chainId));

  const sources = readFileSync(join(REPO, 'docs', 'deploy', 'sepolia-sources.md'), 'utf8');
  const fromSources = {
    poolManager: sourceAddress(sources, 'PoolManager'),
    positionManager: sourceAddress(sources, 'PositionManager'),
    permit2: sourceAddress(sources, 'Permit2'),
    universalRouter: sourceAddress(sources, 'Universal Router 2.1.2'),
    stateView: sourceAddress(sources, 'StateView'),
  };
  const quoter = sourceAddress(sources, 'Quoter (V4Quoter)');
  const same =
    viem.getAddress(manifest.uniswap.poolManager) === fromSources.poolManager &&
    viem.getAddress(manifest.uniswap.positionManager) === fromSources.positionManager &&
    viem.getAddress(manifest.uniswap.permit2) === fromSources.permit2;
  report.expect('N02', 'manifest Uniswap addresses equal docs/deploy/sepolia-sources.md', same);
  const deployment = sdk.defineDeployment({ chainId, ...fromSources });
  try {
    await sdk.verifyDeployment(client, deployment);
    report.pass('N03', 'SDK verifyDeployment: code and getters of the 5 protocol contracts');
  } catch (e) {
    report.fail('N03', 'SDK verifyDeployment', errText(e));
  }

  const hook = viem.getAddress(manifest.contracts.hook);
  const weth = viem.getAddress(manifest.contracts.mockWeth);
  const usdc = viem.getAddress(manifest.contracts.mockUsdc);
  const entry = { currency0: viem.getAddress(manifest.pool.currency0), currency1: viem.getAddress(manifest.pool.currency1), fee: DYNAMIC_FEE_FLAG, tickSpacing: manifest.parameters.tickSpacing, hooks: hook };
  const allowed = [entry];
  const poolKey = sdk.createHookedPoolKey({ tokenA: weth, tokenB: usdc, tickSpacing: manifest.parameters.tickSpacing, hook, allowedHookedPools: allowed });
  const id = sdk.poolId(poolKey, { allowedHookedPools: allowed });
  report.expect('N04', 'poolId derived by the SDK equals the manifest poolId', id.toLowerCase() === manifest.pool.poolId.toLowerCase(), `${id.slice(0, 10)}…`);
  const decimals: Record<string, number> = {};
  for (const t of [weth, usdc]) decimals[t] = Number(await client.readContract({ address: t, abi: erc20Abi, functionName: 'decimals' }));
  const caller = viem.getAddress(o.caller ?? manifest.sender);
  return {
    rpcUrl: rpc.url, loopback: rpc.loopback, client, manifest, deployment, quoter, poolKey, allowed, weth, usdc, decimals, hook,
    adapter: viem.getAddress(manifest.contracts.adapter), maxAge: BigInt(manifest.parameters.maxAge), maxBps: BigInt(manifest.parameters.maxDeviationBps), caller, chainId,
    ...(rpcStats === undefined ? {} : { rpcStats }),
  };
}

/** Pool price (WETH in quote-token units, x1e18, from the SDK's priceOf), oracle price and the deviation. */
export async function readPriceView(ctx: Ctx, blockNumber?: bigint) {
  const state = await sdk.readPoolState(ctx.client, ctx.deployment, ctx.poolKey, { allowedHookedPools: ctx.allowed, ...(blockNumber === undefined ? {} : { blockNumber }) });
  const p18 = ratioToP18(sdk.priceOf(state, ctx.weth, ctx.decimals));
  let o18: bigint | null = null;
  let oracleUpdatedAt: bigint | null = null;
  let oracleError: string | null = null;
  try {
    const r = await ctx.client.readContract({ address: ctx.adapter, abi: oracleAbi, functionName: 'latestPrice18', args: [ctx.maxAge], ...(blockNumber === undefined ? {} : { blockNumber }) });
    o18 = r[0];
    oracleUpdatedAt = r[1];
  } catch (e) {
    oracleError = errText(e);
  }
  const dev = o18 === null ? null : deviationBps(p18, o18);
  return { state, p18, o18, oracleUpdatedAt, oracleError, dev, improving: o18 === null ? null : improvingTokenIn(p18, o18) };
}

export async function balanceOf(ctx: Ctx, token: string, who: string, blockNumber?: bigint): Promise<bigint> {
  return ctx.client.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [who], ...(blockNumber === undefined ? {} : { blockNumber }) });
}

/** Planned (unsigned) mint of a MOCK token to the caller. Refused for any other token. */
export function planMockMint(ctx: Ctx, token: string, amount: bigint): any {
  const t = viem.getAddress(token);
  if (t !== ctx.weth && t !== ctx.usdc) die(EXIT.USAGE, 'mint is only for the two mock tokens of the manifest');
  return {
    kind: 'mockMint', chainId: ctx.chainId, from: ctx.caller, to: t, value: 0n,
    data: viem.encodeFunctionData({ abi: erc20Abi, functionName: 'mint', args: [ctx.caller, amount] }),
    summary: `mint ${amount} of the mock token ${t} to ${ctx.caller} (test token, public mint)`, risk: 'LOW', warnings: ['mock token: public mint, test tokens only'],
  };
}

// ------------------------------------------------------------------------------------------ execution
export type Signer = { account?: string; unlocked: boolean };
export function checkSigner(ctx: Ctx, s: Signer): void {
  if (s.unlocked && s.account !== undefined) die(EXIT.USAGE, 'usage: --unlocked and --account are mutually exclusive');
  if (!s.unlocked && s.account === undefined) die(EXIT.USAGE, 'usage: --execute needs --account <keystore name> (real network) or --unlocked (local node only)');
  if (s.unlocked && !ctx.loopback) die(EXIT.USAGE, 'usage: --unlocked is refused on a non-loopback node');
}

/** One typed confirmation, never skippable: the exact string is printed and compared. */
export async function confirmTyped(expected: string, listing: string[]): Promise<void> {
  for (const l of listing) process.stderr.write(`${scrub(l)}\n`);
  process.stderr.write(`Type exactly: ${expected}\n`);
  const rl = createInterface({ input: process.stdin, terminal: false });
  const line: string = await new Promise((res) => {
    rl.once('line', (l) => res(l));
    rl.once('close', () => res(''));
  });
  rl.close();
  if (line.trim() !== expected) die(EXIT.CONFIRM, 'confirmation did not match: nothing was sent');
}

export type Sent = { ok: boolean; txShort: string; status: string; gasUsed: bigint; blockNumber: bigint; from: string; error?: string };
/** `cast send --json`; the RPC URL travels in the child environment only. Never prints the receipt. */
export function castSend(ctx: Ctx, plan: any, s: Signer): Sent {
  const args = ['send', plan.to, '--data', plan.data, '--value', '0', '--json', '--from', plan.from, ...(s.unlocked ? ['--unlocked'] : ['--account', s.account!])];
  const r = spawnSync('cast', args, { env: { ...process.env, ETH_RPC_URL: ctx.rpcUrl }, encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
  if (r.status !== 0) return { ok: false, txShort: '', status: 'error', gasUsed: 0n, blockNumber: 0n, from: '', error: scrub(`${r.stderr ?? ''}`).replace(/\s+/g, ' ').slice(0, 300) };
  let j: any;
  try {
    j = JSON.parse(r.stdout);
  } catch {
    return { ok: false, txShort: '', status: 'unparsed', gasUsed: 0n, blockNumber: 0n, from: '', error: 'cast output was not JSON' };
  }
  const st = String(j.status);
  return {
    ok: st === '0x1' || st === '1' || st.startsWith('1 '),
    txShort: shortHash(String(j.transactionHash)), status: st, gasUsed: BigInt(j.gasUsed), blockNumber: BigInt(j.blockNumber), from: String(j.from),
  };
}

/** Sends the steps in order; stops at the first failure. Returns the receipts that were mined. */
export async function sendSteps(ctx: Ctx, report: Report, idPrefix: string, steps: any[], s: Signer): Promise<Sent[]> {
  const out: Sent[] = [];
  let n = 0;
  for (const p of steps) {
    n += 1;
    const id = `${idPrefix}${String(n).padStart(2, '0')}`;
    const r = castSend(ctx, p, s);
    if (!r.ok) {
      report.fail(id, `send ${p.kind}`, r.error ?? `status ${r.status}`);
      return out;
    }
    const sender = viem.getAddress(r.from) === viem.getAddress(p.from);
    report.expect(id, `send ${p.kind}: mined, status success, sender is the expected account`, sender, `block ${r.blockNumber}, gasUsed ${r.gasUsed}, tx ${r.txShort}`);
    out.push(r);
    if (!sender) return out;
  }
  return out;
}

/** Table of the planned steps (selector and size only; the full calldata goes to --json). */
export function describePlans(report: Report, idPrefix: string, plans: any[]): void {
  let n = 0;
  for (const p of plans) {
    n += 1;
    report.info(`${idPrefix}${String(n).padStart(2, '0')}`, `plan ${p.kind}`, `to ${p.to} selector ${p.data.slice(0, 10)} ${(p.data.length - 2) / 2} bytes | ${p.summary}`);
  }
}

export function recordPlans(report: Report, key: string, plans: any[]): void {
  report.data[key] = plans.map((p) => ({ kind: p.kind, chainId: p.chainId, from: p.from, to: p.to, value: p.value, data: p.data, summary: p.summary, risk: p.risk, warnings: p.warnings }));
}

export function finish(report: Report, json: boolean, header: Record<string, unknown>): never {
  process.stdout.write(`${report.render(json, header)}\n`);
  process.exit(report.count('FAIL') > 0 ? EXIT.FAILED : EXIT.OK);
}
