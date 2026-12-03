// P7-3b part D (D1): READ-ONLY proof that the TradeGuard hook blocks a swap on a pool as it is (the real Sepolia pool,
// or a local fork of it). Self-review by the model family that wrote it, NOT an independent review.
//
// WHAT IT DOES. Everything is a plain JSON-RPC eth_call at ONE pinned block. No transaction, no signature, no key, no
// anvil_*/evm_*/vm.*, no state override. The client is built with readOnlyTransport (evidence_lib.ts), which refuses
// every method outside a five-method allowlist inside this process.
//
// WHY TWO SWAPS IN ONE CALL. The hook decides in beforeSwap, on the pool price BEFORE the swap
// (src/tradeguard/LiqSentryHook.sol: "it never sees the post-swap price"; DeviationMath.decide blocks only when the
// CURRENT deviation is above the limit and the swap worsens it). So the size of ONE swap never changes the verdict: a
// single swap of any size from a pool inside the limit is allowed. What can be shown without touching the chain is a
// router command with two swaps in the same direction: the first ("push") moves the price, the second ("probe", a few
// dollars) then meets the hook at the moved price. The smallest push after which the probe is rejected is found by
// bisection over eth_call. The decoded revert is WorseningSwapBlocked(poolPrice18, oraclePrice18) from the hook (the
// WrappedError target is the pool hook); the post-push deviation is computed from the hook's own two numbers.
// This relies on the accepted property that several swaps in one transaction are judged one by one (R2-L1, TH-049).
//
// WHAT IT IS NOT. An eth_call at a block is evidence of the hook's decision, allowed by P0-D06; it is NOT a
// confirmed transaction and no real swap was rejected on chain. Balance: a guard block needs no balance (the hook
// reverts before the token pull), but the search is capped by the caller's real mock-token balance so that the amount
// shown is one the caller could really send. If the balance is too small the tool says KHÔNG ĐỦ SỐ DƯ, gives the amount
// to mint, and exits 3 (NOT RUN, not a pass).
import {
  EXIT, Report, balanceOf, classifySimulation, deviationBps, planMockMint, readPriceView, sdk, viem, type Classified, type Ctx,
} from './evidence_lib.ts';
import { defaultAmountIn } from './evidence_swap.ts';

export type Direction = 'weth-in' | 'usdc-in';
export const DIRECTIONS: readonly Direction[] = ['weth-in', 'usdc-in'];

/** The tool could not tell a guard block from something else (hook rejected for another reason, or an undecodable revert). */
export class InconclusiveError extends Error {
  readonly classified: Classified;
  constructor(c: Classified) {
    super(`${c.verdict}: ${c.chain}`);
    this.classified = c;
  }
}

// ------------------------------------------------------------------------------------------ bisection (pure)
export type BisectResult = { lo: bigint; hi: bigint; calls: number };
/**
 * Smallest-blocking-amount search by repeated halving. Precondition: `isBlocked(hi)` is true and `isBlocked(lo)` is false
 * (lo = 0 is "not blocked" by definition). Invariant: lo is not blocked, hi is blocked. Stops when the bracket is one
 * unit wide or narrower than 1/1000 of hi, or after maxCalls. Every call is one eth_call.
 */
export async function bisectMinimal(isBlocked: (x: bigint) => Promise<boolean>, lo: bigint, hi: bigint, maxCalls = 80): Promise<BisectResult> {
  if (lo < 0n || hi <= lo) throw new Error('bisect: need 0 <= lo < hi');
  let calls = 0;
  while (hi - lo > 1n && (hi - lo) * 1000n > hi && calls < maxCalls) {
    const mid = lo + (hi - lo) / 2n;
    calls += 1;
    if (await isBlocked(mid)) hi = mid;
    else lo = mid;
  }
  return { lo, hi, calls };
}

// ------------------------------------------------------------------------------------------ composite router command
type Decoded = { commands: string; actions: string; params: string[] };
function decodePlan(plan: any): Decoded {
  const ex: any = viem.decodeFunctionData({ abi: sdk.universalRouterAbi, data: plan.data });
  const [commands, inputs] = ex.args as [string, string[]];
  if (inputs.length !== 1) throw new Error('unexpected router plan: need exactly one V4_SWAP input');
  const [actions, params] = viem.decodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], inputs[0]!) as [string, string[]];
  const expected = viem.concatHex([sdk.Actions.SWAP_EXACT_IN_SINGLE, sdk.Actions.SETTLE, sdk.Actions.TAKE_ALL].map((a: number) => viem.numberToHex(a, { size: 1 })));
  if (actions.toLowerCase() !== expected.toLowerCase() || params.length !== 3) throw new Error('unexpected router plan shape: the SDK plan is no longer SWAP, SETTLE, TAKE_ALL');
  return { commands, actions, params };
}

function exactIn(ctx: Ctx, tokenIn: string, amountIn: bigint, now: bigint): any {
  // minAmountOut = 1: the router's slippage check runs AFTER the swaps, so a revert can only come from a swap itself.
  return sdk.buildExactInputSingle({ deployment: ctx.deployment, poolKey: ctx.poolKey, tokenIn, amountIn, minAmountOut: 1n, caller: ctx.caller, deadline: now + 600n, now, allowedHookedPools: ctx.allowed });
}

/** One exact-input swap, built by the SDK (the same plan `evidence_swap.ts` uses). */
export function buildSinglePlan(ctx: Ctx, tokenIn: string, amountIn: bigint, now: bigint): any {
  return exactIn(ctx, tokenIn, amountIn, now);
}

/**
 * V4_SWAP with the actions SWAP_EXACT_IN_SINGLE(push), SWAP_EXACT_IN_SINGLE(probe), SETTLE(push + probe), TAKE_ALL. The two swap
 * parameter blobs and the TAKE_ALL blob come from two SDK plans; only the SETTLE amount is rebuilt (the sum).
 */
export function buildCompositePlan(ctx: Ctx, tokenIn: string, push: bigint, probe: bigint, now: bigint): any {
  const p1 = exactIn(ctx, tokenIn, push, now);
  const p2 = exactIn(ctx, tokenIn, probe, now);
  const d1 = decodePlan(p1);
  const d2 = decodePlan(p2);
  const dir = sdk.directionFor(ctx.poolKey, tokenIn);
  const A = sdk.Actions;
  const actions = viem.concatHex([A.SWAP_EXACT_IN_SINGLE, A.SWAP_EXACT_IN_SINGLE, A.SETTLE, A.TAKE_ALL].map((a: number) => viem.numberToHex(a, { size: 1 })));
  const settle = viem.encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }, { type: 'bool' }], [dir.currencyIn, push + probe, true]);
  const input = viem.encodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], [actions, [d1.params[0]!, d2.params[0]!, settle, d1.params[2]!]]);
  const data = viem.encodeFunctionData({ abi: sdk.universalRouterAbi, functionName: 'execute', args: [d1.commands, [input], now + 600n] });
  return { ...p1, data };
}

/** eth_call of a plan at a pinned block (never `latest`, so every probe of one run sees the same state). */
export async function simulateAt(ctx: Ctx, plan: any, blockNumber: bigint): Promise<Classified> {
  try {
    await ctx.client.call({ account: plan.from, to: plan.to, data: plan.data, value: plan.value, blockNumber });
  } catch (cause: any) {
    return classifySimulation({ ok: false, cause }, ctx.hook);
  }
  return { verdict: 'ALLOWED', chain: 'eth_call succeeded', leaf: null, viaHook: false };
}

/** true = the guard blocks; false = it does not; anything else (hook rejected for another reason, undecodable) is inconclusive. */
export function blockedOrThrow(c: Classified): boolean {
  if (c.verdict === 'BLOCKED_WORSENING') return true;
  if (c.verdict === 'HOOK_REJECTED_OTHER' || c.verdict === 'UNDECODED') throw new InconclusiveError(c);
  return false;
}

// ------------------------------------------------------------------------------------------ helpers
function usdOf(ctx: Ctx, token: string, amount: bigint, o18: bigint): bigint {
  const dec = BigInt(ctx.decimals[token]!);
  if (token === ctx.usdc) return amount / 10n ** dec;
  return (amount * o18) / 10n ** (18n + dec);
}
const fmtAmt = (ctx: Ctx, token: string, v: bigint) => viem.formatUnits(v, ctx.decimals[token]!);
const symOf = (ctx: Ctx, token: string) => (token === ctx.weth ? 'mockWETH' : 'mockUSDC');

export type RealOptions = { ceilingUsd: bigint; probeUsd: bigint };
export type Outcome =
  | { which: Direction; kind: 'natural'; hookP: bigint; hookO: bigint; devBps: bigint }
  | { which: Direction; kind: 'control-allowed'; verdict: string }
  | { which: Direction; kind: 'found'; push: bigint; below: bigint; calls: number; hookP: bigint; hookO: bigint; devBps: bigint; selector: string }
  | { which: Direction; kind: 'insufficient'; balance: bigint; pushNeeded: bigint; mintAmount: bigint }
  | { which: Direction; kind: 'unreachable' }
  | { which: Direction; kind: 'inconclusive'; detail: string };

// ------------------------------------------------------------------------------------------ the mode
/**
 * Rows: R01..R03 state and kind of evidence; per direction R1x (weth-in) and R2x (usdc-in); R90 the RPC methods that went
 * out. Never sends. Returns one outcome per direction.
 */
export async function runRealReadonly(ctx: Ctx, report: Report, o: RealOptions): Promise<Outcome[]> {
  const block = await ctx.client.getBlock({ blockTag: 'latest' });
  const blockNumber: bigint = block.number;
  const now: bigint = block.timestamp;
  const pv = await readPriceView(ctx, blockNumber);
  const balances: Record<string, bigint> = {
    [ctx.weth]: await balanceOf(ctx, ctx.weth, ctx.caller, blockNumber),
    [ctx.usdc]: await balanceOf(ctx, ctx.usdc, ctx.caller, blockNumber),
  };
  report.info('R01', 'state at the pinned block', `block ${blockNumber}: oracle ${pv.o18 === null ? 'unreadable' : viem.formatUnits(pv.o18, 18)}, pool ${viem.formatUnits(pv.p18, 18)}, deviation ${pv.dev ?? '?'} bps (limit ${ctx.maxBps}), wethIsCurrency0=${ctx.manifest.pool.wethIsCurrency0}`);
  report.info('R02', 'caller and its mock-token balance (the search cap)', `${ctx.caller}: ${fmtAmt(ctx, ctx.weth, balances[ctx.weth]!)} mockWETH, ${fmtAmt(ctx, ctx.usdc, balances[ctx.usdc]!)} mockUSDC`);
  report.info('R03', 'kind of evidence', 'eth_call at one pinned block (P0-D06): two same-direction swaps in ONE router command (push, then a probe of a few USD); no transaction, no state change, NOT a confirmed transaction and no real swap was rejected on chain');
  const outcomes: Outcome[] = [];
  if (pv.o18 === null) {
    report.fail('R04', 'the oracle price is readable at this block', pv.oracleError ?? 'unreadable');
    return outcomes;
  }
  const o18 = pv.o18;

  // 1. natural state: does ONE small swap of either direction already get rejected?
  const natural: Record<Direction, Classified> = {} as any;
  for (const which of DIRECTIONS) {
    const tokenIn = which === 'weth-in' ? ctx.weth : ctx.usdc;
    natural[which] = await simulateAt(ctx, buildSinglePlan(ctx, tokenIn, defaultAmountIn(ctx, tokenIn, o18, o.probeUsd), now), blockNumber);
  }
  const anyNatural = DIRECTIONS.some((w) => natural[w].verdict === 'BLOCKED_WORSENING');

  for (const which of DIRECTIONS) {
    const base = which === 'weth-in' ? 10 : 20;
    const row = (k: number) => `R${base + k}`;
    const tokenIn = which === 'weth-in' ? ctx.weth : ctx.usdc;
    const sym = symOf(ctx, tokenIn);
    const dir = sdk.directionFor(ctx.poolKey, tokenIn);
    const probe = defaultAmountIn(ctx, tokenIn, o18, o.probeUsd);
    report.info(row(0), `${which} (zeroForOne=${dir.zeroForOne})`, `probe swap ${fmtAmt(ctx, tokenIn, probe)} ${sym} (about ${o.probeUsd} USD)`);
    const nat = natural[which];
    try {
      blockedOrThrow(nat);
    } catch (e) {
      const c = (e as InconclusiveError).classified;
      report.fail(row(1), `${which}: the hook's answer to one small swap`, `no guard-block evidence, the hook rejected for another reason or the revert is undecodable: ${c.verdict}: ${c.chain}`);
      outcomes.push({ which, kind: 'inconclusive', detail: c.verdict });
      continue;
    }
    if (anyNatural) {
      if (nat.verdict === 'BLOCKED_WORSENING' && nat.leaf !== null) {
        const [hp, ho] = nat.leaf.args as [bigint, bigint];
        const dev = deviationBps(hp, ho);
        report.expect(row(1), `${which}: bị chặn tự nhiên (the pool already deviates beyond the oracle; ONE small worsening swap is rejected by the hook)`, dev > ctx.maxBps && nat.viaHook, `WorseningSwapBlocked ${nat.leaf.selector}, the hook's numbers: pool ${viem.formatUnits(hp, 18)} vs oracle ${viem.formatUnits(ho, 18)} = ${dev} bps > ${ctx.maxBps}; no search needed`);
        outcomes.push({ which, kind: 'natural', hookP: hp, hookO: ho, devBps: dev });
      } else {
        report.pass(row(1), `${which}: control, the swap that does not worsen the deviation is not blocked`, `${nat.verdict}: ${nat.chain}`);
        outcomes.push({ which, kind: 'control-allowed', verdict: nat.verdict });
      }
      continue;
    }
    report.info(row(1), `${which}: one small swap now`, `${nat.verdict}: not blocked (the pool is inside the limit); start the search`);

    // 2. search: the smallest push after which the probe is rejected
    let calls = 0;
    const blockedAt = async (push: bigint): Promise<Classified> => {
      calls += 1;
      return simulateAt(ctx, buildCompositePlan(ctx, tokenIn, push, probe, now), blockNumber);
    };
    const isBlocked = async (push: bigint) => blockedOrThrow(await blockedAt(push));
    const balance = balances[tokenIn]!;
    const room = balance > probe ? balance - probe : 0n; // push + probe must stay within the balance
    const ceiling = defaultAmountIn(ctx, tokenIn, o18, o.ceilingUsd);
    try {
      let found: BisectResult | null = null;
      if (room > 0n && (await isBlocked(room))) found = await bisectMinimal(isBlocked, 0n, room);
      if (found !== null) {
        const final = await blockedAt(found.hi);
        const leaf = final.leaf;
        if (final.verdict !== 'BLOCKED_WORSENING' || leaf === null || !final.viaHook) throw new InconclusiveError(final);
        const [hp, ho] = leaf.args as [bigint, bigint];
        const dev = deviationBps(hp, ho);
        report.expect(row(2), `${which}: the guard blocks after a push of ${fmtAmt(ctx, tokenIn, found.hi)} ${sym} (about ${usdOf(ctx, tokenIn, found.hi, o18)} USD)`, dev > ctx.maxBps, `hook error WorseningSwapBlocked ${leaf.selector}, WrappedError target = the pool hook; the hook's numbers: pool ${viem.formatUnits(hp, 18)} vs oracle ${viem.formatUnits(ho, 18)} = ${dev} bps > ${ctx.maxBps}; push + probe ${fmtAmt(ctx, tokenIn, found.hi + probe)} <= balance ${fmtAmt(ctx, tokenIn, balance)}`);
        const belowOk = found.lo === 0n ? true : !blockedOrThrow(await blockedAt(found.lo));
        report.expect(row(3), `${which}: just below it (push ${fmtAmt(ctx, tokenIn, found.lo)} ${sym}) the same command is NOT blocked`, belowOk, `bracket ${found.lo} .. ${found.hi} (width ${found.hi - found.lo} units, ${found.calls} halving steps)`);
        const single = await simulateAt(ctx, buildSinglePlan(ctx, tokenIn, found.hi, now), blockNumber);
        report.info(row(4), `${which}: the SAME amount as ONE swap`, `${single.verdict}${single.verdict === 'BLOCKED_WORSENING' ? '' : ' (not blocked: the hook decides on the price before the swap, so the size of one swap does not matter)'}`);
        outcomes.push({ which, kind: 'found', push: found.hi, below: found.lo, calls, hookP: hp, hookO: ho, devBps: dev, selector: leaf.selector });
        continue;
      }
      // not found within the balance: how much would be needed?
      if (ceiling <= room || !(await isBlocked(ceiling))) {
        report.fail(row(2), `${which}: the guard did not block even a push of about ${o.ceilingUsd} USD`, `no guard-block evidence for this direction; ${calls} eth_call(s)`);
        outcomes.push({ which, kind: 'unreachable' });
        continue;
      }
      const need = await bisectMinimal(isBlocked, room, ceiling);
      const mintAmount = need.hi + probe > balance ? need.hi + probe - balance : 0n;
      const plan = planMockMint(ctx, tokenIn, mintAmount);
      report.notRun(row(2), `${which}: KHÔNG ĐỦ SỐ DƯ`, `the caller holds ${fmtAmt(ctx, tokenIn, balance)} ${sym}; the guard blocks after a push of about ${fmtAmt(ctx, tokenIn, need.hi)} ${sym} (${usdOf(ctx, tokenIn, need.hi, o18)} USD) plus the ${fmtAmt(ctx, tokenIn, probe)} probe. Mint at least ${fmtAmt(ctx, tokenIn, mintAmount)} ${sym} (${mintAmount} units) to ${ctx.caller}: mint(address,uint256) on ${plan.to}, selector ${plan.data.slice(0, 10)}, a separate transaction signed by the Owner. This run sent nothing.`);
      outcomes.push({ which, kind: 'insufficient', balance, pushNeeded: need.hi, mintAmount });
    } catch (e) {
      if (!(e instanceof InconclusiveError)) throw e;
      report.fail(row(2), `${which}: inconclusive`, `no guard-block evidence, the hook rejected for another reason or the revert is undecodable: ${e.message}`);
      outcomes.push({ which, kind: 'inconclusive', detail: e.classified.verdict });
    }
  }

  // 3. what went out on the wire
  const stats = ctx.rpcStats ?? new Map<string, number>();
  const used = [...stats.entries()].map(([m, c]) => `${m} x${c}`).join(', ');
  report.pass('R90', 'RPC methods that went out (all inside the read-only allowlist; no transaction, no anvil_*)', used);
  report.data['realReadonly'] = {
    block: blockNumber,
    outcomes: outcomes.map((x) => ({ ...x })),
    rpcMethods: Object.fromEntries(stats),
  };
  return outcomes;
}
/** Exit code convention of the mode: a FAIL row -> 1; else a NOT RUN row (not enough balance) -> 3; else 0. */
export function exitCodeFor(report: Report): number {
  if (report.count('FAIL') > 0) return EXIT.FAILED;
  if (report.count('NOT RUN') > 0) return EXIT.NOT_RUN;
  return EXIT.OK;
}
export function finishReadOnly(report: Report, json: boolean, header: Record<string, unknown>): never {
  process.stdout.write(`${report.render(json, header)}\n`);
  process.exit(exitCodeFor(report));
}
