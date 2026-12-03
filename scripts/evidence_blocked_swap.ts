// P7-3b part C (C2b): evidence tool "swap blocked by the guard". Self-review, NOT an independent review.
//
//   check      (default, READ-ONLY) for both swap directions, simulate the exact-input swap with eth_call and say whether
//              the TradeGuard hook rejects it. A guard block is a hook revert: no transaction is mined, no gas is spent
//              (P0-D06: this is eth_call evidence at a block, never a "confirmed transaction"). The revert is decoded
//              ExecutionFailed > WrappedError(target = the pool hook) > WorseningSwapBlocked(poolPrice18, oraclePrice18);
//              the leaf selector is recorded. `--expect weth-in=blocked,usdc-in=allowed` turns the verdicts into PASS/FAIL.
//   real-readonly  (READ-ONLY, any network incl. the real Sepolia pool; P7-3b part D) shows the guard blocking on the pool AS IT
//              IS, with eth_call only: no transaction, no key, no anvil_*, no state override (the client refuses any RPC
//              method outside a five-method allowlist). The hook decides on the price BEFORE a swap, so the size of one
//              swap never matters; the mode therefore simulates two same-direction swaps in ONE router command (a "push",
//              then a probe of a few USD) and finds, by repeated halving, the smallest push after which the hook rejects
//              the probe. The search is capped by the caller's real mock-token balance; if that is not enough it prints
//              KHÔNG ĐỦ SỐ DƯ, the amount to mint, and exits 3 (NOT RUN). A pool that is already beyond the limit is
//              reported as "bị chặn tự nhiên". See scripts/evidence_guard_probe.ts and docs/deploy/CHECKLIST-P7-4.md.
//   scenario   LOCAL NODE ONLY (loopback + --unlocked). Creates the state in which the guard blocks, WITHOUT any code
//              change: with the mock tokens' public mint and exact Permit2 approvals it pushes the pool price with
//              ordinary swaps (each one is allowed because the pre-swap deviation is still inside the limit) until the
//              deviation exceeds the limit. Then the same direction is blocked and the opposite direction is allowed.
//
//   node scripts/evidence_blocked_swap.ts [check|scenario|real-readonly] --manifest <manifest-C.json> [--rpc-url http://127.0.0.1:PORT]
//        [--expect weth-in=blocked,usdc-in=allowed] [--caller 0x..] [--json]
//        real-readonly: [--ceiling-usd 1000000000] [--probe-usd 10]   (no --execute/--unlocked/--push/--expect; exit 0 | 1 | 3)
//        scenario: --push weth-in|usdc-in [--target-bps 225] [--round-usd 250000] [--max-rounds 12] [--control-swap]
//                  --execute --unlocked
import { fileURLToPath } from 'node:url';
import {
  EXIT, Report, checkSigner, classifySimulation, confirmTyped, deviationBps, die, errText, finish, loadContext, parseFlags, readPriceView,
  sdk, viem, type Classified, type Ctx, type Signer,
} from './evidence_lib.ts';
import { defaultAmountIn, runSwap } from './evidence_swap.ts';
import { finishReadOnly, runRealReadonly } from './evidence_guard_probe.ts';

export type Direction = 'weth-in' | 'usdc-in';
export type Want = 'blocked' | 'allowed' | 'any';

/** `weth-in=blocked,usdc-in=allowed` -> { 'weth-in': 'blocked', 'usdc-in': 'allowed' }. Anything else is a usage error. */
export function parseExpect(spec: string): Partial<Record<Direction, Want>> {
  const out: Partial<Record<Direction, Want>> = {};
  for (const part of spec.split(',')) {
    const m = /^(weth-in|usdc-in)=(blocked|allowed|any)$/.exec(part.trim());
    if (m === null) die(EXIT.USAGE, `usage: bad --expect entry '${part}' (use weth-in|usdc-in=blocked|allowed|any)`);
    out[m![1] as Direction] = m![2] as Want;
  }
  return out;
}
/** 'allowed' = the hook did not reject the swap (it passed, or the router failed LATER at the token pull). */
export function meetsExpectation(c: Classified, want: Want): boolean {
  if (want === 'any') return true;
  if (want === 'blocked') return c.verdict === 'BLOCKED_WORSENING';
  return c.verdict === 'ALLOWED' || c.verdict === 'FAILED_AFTER_HOOK';
}

export type Probe = { which: Direction; tokenIn: string; zeroForOne: boolean; blockNumber: bigint; viaRouter: Classified; viaQuoter: Classified };

/** The same swap two ways: the router transaction as an eth_call, and the V4Quoter. Never sends anything. */
export async function probeDirection(ctx: Ctx, which: Direction): Promise<Probe> {
  const tokenIn = which === 'weth-in' ? ctx.weth : ctx.usdc;
  const dir = sdk.directionFor(ctx.poolKey, tokenIn);
  const pv = await readPriceView(ctx);
  const amountIn = defaultAmountIn(ctx, tokenIn, pv.o18, 10n);
  const now = await sdk.chainNow(ctx.client);
  // minAmountOut = 1: the router's slippage check runs AFTER the swap, so a revert here can only come from the swap itself.
  const plan = sdk.buildExactInputSingle({ deployment: ctx.deployment, poolKey: ctx.poolKey, tokenIn, amountIn, minAmountOut: 1n, caller: ctx.caller, deadline: now + 600n, now, allowedHookedPools: ctx.allowed });
  const sim = await sdk.simulatePlan(ctx.client, plan);
  const viaRouter = classifySimulation(sim, ctx.hook);
  let viaQuoter: Classified;
  try {
    await sdk.quoteExactInputSingle(ctx.client, ctx.deployment, { quoter: ctx.quoter, poolKey: ctx.poolKey, tokenIn, amountIn, slippageBps: 100n, allowedHookedPools: ctx.allowed });
    viaQuoter = { verdict: 'ALLOWED', chain: 'quote returned', leaf: null, viaHook: false };
  } catch (e: any) {
    viaQuoter = classifySimulation({ ok: false, cause: e?.cause ?? e }, ctx.hook);
  }
  return { which, tokenIn, zeroForOne: dir.zeroForOne, blockNumber: sim.blockNumber, viaRouter, viaQuoter };
}

/** Rows for one probe; returns false when an expectation failed. */
export async function reportCheck(ctx: Ctx, report: Report, expect: Partial<Record<Direction, Want>>, prefix = 'B'): Promise<boolean> {
  const pv = await readPriceView(ctx);
  report.info(`${prefix}01`, 'state at this block', `block ${pv.state.blockNumber}: oracle ${pv.o18 === null ? 'unreadable' : viem.formatUnits(pv.o18, 18)}, pool ${viem.formatUnits(pv.p18, 18)}, deviation ${pv.dev ?? '?'} bps (limit ${ctx.maxBps}), wethIsCurrency0=${ctx.manifest.pool.wethIsCurrency0}`);
  report.info(`${prefix}02`, 'kind of evidence', 'eth_call at a block (P0-D06): no transaction is mined, no gas is spent, this is NOT a confirmed transaction');
  let ok = true;
  const probes: any[] = [];
  let n = 2;
  for (const which of ['weth-in', 'usdc-in'] as Direction[]) {
    const p = await probeDirection(ctx, which);
    n += 1;
    const id = `${prefix}${String(n).padStart(2, '0')}`;
    const leaf = p.viaRouter.leaf;
    report.info(id, `${which} (zeroForOne=${p.zeroForOne}) via the UniversalRouter eth_call`, `${p.viaRouter.verdict}: ${p.viaRouter.chain}${leaf ? ` | leaf selector ${leaf.selector}` : ''} | block ${p.blockNumber}`);
    n += 1;
    report.info(`${prefix}${String(n).padStart(2, '0')}`, `${which} via the V4Quoter`, `${p.viaQuoter.verdict}: ${p.viaQuoter.chain}`);
    const want = expect[which];
    if (want !== undefined) {
      n += 1;
      const met = meetsExpectation(p.viaRouter, want) && (want !== 'blocked' || p.viaQuoter.verdict === 'BLOCKED_WORSENING');
      ok = report.expect(`${prefix}${String(n).padStart(2, '0')}`, `${which} is ${want}`, met, `verdict ${p.viaRouter.verdict}`) && ok;
    }
    if (p.viaRouter.verdict === 'BLOCKED_WORSENING' && leaf !== null) {
      const [hookP, hookO] = leaf.args as [bigint, bigint];
      n += 1;
      const hookDev = deviationBps(hookP, hookO);
      report.expect(`${prefix}${String(n).padStart(2, '0')}`, 'the hook\'s own numbers show a deviation above the limit', hookDev > ctx.maxBps, `poolPrice18 ${hookP}, oraclePrice18 ${hookO} -> ${hookDev} bps > ${ctx.maxBps}`);
      n += 1;
      const sdkDiffBps = hookP > pv.p18 ? ((hookP - pv.p18) * 10000n) / pv.p18 : ((pv.p18 - hookP) * 10000n) / pv.p18;
      report.expect(`${prefix}${String(n).padStart(2, '0')}`, 'the hook\'s pool price agrees with the SDK priceOf (within 1 bps)', sdkDiffBps <= 1n, `difference ${sdkDiffBps} bps`);
    }
    probes.push({ which, zeroForOne: p.zeroForOne, router: { verdict: p.viaRouter.verdict, chain: p.viaRouter.chain, selector: leaf?.selector ?? null, args: leaf?.args ?? [] }, quoter: { verdict: p.viaQuoter.verdict, chain: p.viaQuoter.chain }, block: p.blockNumber });
  }
  report.data[`${prefix}probes`] = probes;
  return ok;
}

export type ScenarioOptions = { push: Direction; targetBps: bigint; roundUsd: bigint; maxRounds: number; controlSwap: boolean; signer: Signer };

/** Pushes the pool price with ordinary swaps until the deviation exceeds the target. LOCAL NODE ONLY. */
export async function runScenario(ctx: Ctx, report: Report, o: ScenarioOptions): Promise<boolean> {
  const tokenIn = o.push === 'weth-in' ? ctx.weth : ctx.usdc;
  const start = await readPriceView(ctx);
  report.info('C01', 'scenario: push the pool price away from the oracle', `direction ${o.push}, target > ${o.targetBps} bps, rounds of about ${o.roundUsd} USD, start deviation ${start.dev ?? '?'} bps`);
  let dev = start.dev ?? 0n;
  let rounds = 0;
  while (dev < o.targetBps && rounds < o.maxRounds) {
    rounds += 1;
    const pv = await readPriceView(ctx);
    const sub = new Report('round');
    const amountIn = defaultAmountIn(ctx, tokenIn, pv.o18, o.roundUsd);
    const r = await runSwap(ctx, sub, { tokenIn, amountIn, slippageBps: 100n, ttl: 600n, withMint: true, execute: true, signer: o.signer, idPrefix: 'R', confirmed: true });
    const id = `C${String(rounds + 1).padStart(2, '0')}`;
    if (!r.ok) {
      const q = sub.rows.find((x) => x.id === 'R02' && x.status === 'FAIL');
      if (q !== undefined && q.detail.startsWith('BLOCKED_WORSENING')) {
        report.info(id, `round ${rounds}`, 'the guard already blocks this direction: the target state is reached');
        dev = (await readPriceView(ctx)).dev ?? dev;
        break;
      }
      report.fail(id, `round ${rounds}: push swap`, sub.rows.filter((x) => x.status === 'FAIL').map((x) => `${x.id} ${x.check}: ${x.detail}`).join(' || '));
      return false;
    }
    dev = r.devAfter ?? dev;
    report.pass(id, `round ${rounds}: push swap mined (pre-swap deviation was inside the limit, so the guard allowed it)`, `pool price ${viem.formatUnits(r.priceBefore!, 18)} -> ${viem.formatUnits(r.priceAfter!, 18)}, deviation now ${dev} bps`);
  }
  const reached = dev > ctx.maxBps;
  report.expect('C90', `the deviation exceeds the limit (${ctx.maxBps} bps)`, reached, `${dev} bps after ${rounds} round(s)`);
  return reached;
}

async function main(): Promise<void> {
  const { values: v, positionals } = parseFlags(process.argv.slice(2), {
    manifest: { type: 'string' }, 'rpc-url': { type: 'string' }, caller: { type: 'string' }, expect: { type: 'string' }, push: { type: 'string' },
    'target-bps': { type: 'string' }, 'round-usd': { type: 'string' }, 'max-rounds': { type: 'string' }, 'control-swap': { type: 'boolean' },
    execute: { type: 'boolean' }, unlocked: { type: 'boolean' }, json: { type: 'boolean' },
    'ceiling-usd': { type: 'string' }, 'probe-usd': { type: 'string' },
  });
  const mode = positionals[0] ?? 'check';
  if (!['check', 'scenario', 'real-readonly'].includes(mode) || positionals.length > 1) die(EXIT.USAGE, 'usage: mode must be check, scenario or real-readonly');
  if (v.manifest === undefined) die(EXIT.USAGE, 'usage: --manifest <manifest-C.json> is required');
  const expect = v.expect === undefined ? {} : parseExpect(String(v.expect));
  const report = new Report('blocked-swap');
  if (mode === 'real-readonly') {
    const forbidden = ['execute', 'unlocked', 'push', 'expect', 'target-bps', 'round-usd', 'max-rounds', 'control-swap'].filter((k) => v[k] !== undefined);
    if (forbidden.length > 0) die(EXIT.USAGE, `usage: real-readonly is read-only and takes no --${forbidden.join(' / --')}`);
    const usd = (name: string, dflt: string): bigint => {
      const raw = String(v[name] ?? dflt);
      if (!/^[1-9][0-9]{0,12}$/.test(raw)) die(EXIT.USAGE, `usage: --${name} must be a whole number of USD`);
      return BigInt(raw);
    };
    const opts = { ceilingUsd: usd('ceiling-usd', '1000000000'), probeUsd: usd('probe-usd', '10') };
    if (opts.ceilingUsd <= opts.probeUsd) die(EXIT.USAGE, 'usage: --ceiling-usd must be larger than --probe-usd');
    const roCtx = await loadContext({ manifest: v.manifest, rpcUrl: v['rpc-url'], caller: v.caller, report, readOnly: true });
    await runRealReadonly(roCtx, report, opts);
    finishReadOnly(report, v.json === true, { chainId: roCtx.chainId, mode: 'real-readonly' });
  }
  const ctx = await loadContext({ manifest: v.manifest, rpcUrl: v['rpc-url'], caller: v.caller, report });

  if (mode === 'check') {
    if (v.execute === true || v.unlocked === true || v.push !== undefined) die(EXIT.USAGE, 'usage: check is read-only; --execute/--unlocked/--push belong to scenario');
    await reportCheck(ctx, report, expect);
    finish(report, v.json === true, { chainId: ctx.chainId, mode: 'check' });
  }

  // scenario: local node only, and only with --execute --unlocked
  if (!ctx.loopback) die(EXIT.USAGE, 'usage: scenario is refused on a non-loopback node (it mints mock tokens and moves the pool price)');
  if (v.push !== 'weth-in' && v.push !== 'usdc-in') die(EXIT.USAGE, 'usage: scenario needs --push weth-in|usdc-in');
  const push = v.push as Direction;
  const other: Direction = push === 'weth-in' ? 'usdc-in' : 'weth-in';
  const opts: ScenarioOptions = {
    push, targetBps: BigInt(v['target-bps'] ?? '225'), roundUsd: BigInt(v['round-usd'] ?? '250000'), maxRounds: Number(v['max-rounds'] ?? '12'),
    controlSwap: v['control-swap'] === true, signer: { unlocked: v.unlocked === true },
  };
  if (v.execute !== true) {
    await reportCheck(ctx, report, expect);
    report.notRun('C00', 'scenario', 'read-only: add --execute --unlocked to push the price on this LOCAL node');
    finish(report, v.json === true, { chainId: ctx.chainId, mode: 'scenario (not executed)' });
  }
  checkSigner(ctx, opts.signer);
  if (!opts.signer.unlocked) die(EXIT.USAGE, 'usage: scenario needs --unlocked (a local node with a dev account)');
  const accounts: string[] = await ctx.client.request({ method: 'eth_accounts' });
  if (!accounts.map((a) => viem.getAddress(a)).includes(ctx.caller)) die(EXIT.USAGE, 'usage: the caller is not an unlocked account of this node');
  await confirmTyped(`APPROVE-scenario-${ctx.chainId}`, [
    `scenario: up to ${opts.maxRounds} push swap(s) of about ${opts.roundUsd} USD (${push}), each with a mock mint and exact Permit2 approvals, as ${ctx.caller} on the LOCAL node`,
    ...(opts.controlSwap ? ['then one small swap in the opposite direction (the guard must allow it)'] : []),
  ]);
  const reached = await runScenario(ctx, report, opts);
  if (reached) {
    await reportCheck(ctx, report, { [push]: 'blocked', [other]: 'allowed', ...expect }, 'D');
    if (opts.controlSwap) {
      const tokenIn = other === 'weth-in' ? ctx.weth : ctx.usdc;
      const pv = await readPriceView(ctx);
      const sub = new Report('control');
      const r = await runSwap(ctx, sub, { tokenIn, amountIn: defaultAmountIn(ctx, tokenIn, pv.o18, 10n), slippageBps: 100n, ttl: 600n, withMint: true, execute: true, signer: opts.signer, idPrefix: 'K', confirmed: true });
      report.expect('E01', `control: a small ${other} swap (the improving direction) is MINED while ${push} is blocked`, r.ok && r.executed, r.ok ? `deviation after ${r.devAfter ?? '?'} bps` : sub.rows.filter((x) => x.status === 'FAIL').map((x) => `${x.id}: ${x.detail}`).join(' || '));
    }
  }
  finish(report, v.json === true, { chainId: ctx.chainId, mode: 'scenario' });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => die(EXIT.FAILED, `evidence_blocked_swap failed: ${errText(e)}`));
}
