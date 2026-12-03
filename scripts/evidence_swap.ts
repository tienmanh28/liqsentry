// P7-3b part C (C2a): evidence tool "successful swap". Self-review, NOT an independent review.
//
// A small exact-input swap through the official UniversalRouter, planned by the frozen SDK
// (quoteExactInputSingle -> readPermit2State/planPermit2Approvals -> buildExactInputSingle -> simulatePlan).
// Default: read-only + eth_call, prints the planned calldata (to / selector / size; full data with --json).
// `--execute` sends the steps with `cast send` after a typed confirmation (see evidence_lib.ts for the signer rules).
// Success criteria checked after --execute: the pool price moved in the direction of the swap, the input balance fell
// by exactly amountIn, the output balance grew by at least the quoted minimum.
//
//   node scripts/evidence_swap.ts --manifest <manifest-C.json> [--rpc-url http://127.0.0.1:PORT]
//        [--token-in weth|usdc|auto] [--amount-in <human units>] [--slippage-bps 100] [--ttl 600]
//        [--caller 0x..] [--with-mint] [--execute (--account <keystore name> | --unlocked)] [--json]
import { fileURLToPath } from 'node:url';
import {
  EXIT, Report, balanceOf, castSend, checkSigner, confirmTyped, describePlans, die, errText, finish, loadContext, parseFlags,
  planMockMint, readPriceView, recordPlans, sdk, sendSteps, viem, classifySimulation, type Ctx, type Signer,
} from './evidence_lib.ts';

export type SwapOptions = {
  tokenIn: string;
  amountIn: bigint;
  slippageBps: bigint;
  ttl: bigint;
  withMint: boolean;
  execute: boolean;
  signer: Signer;
  idPrefix: string;
  /** Confirmation already given by an outer tool (scenario): do not ask again for this swap. */
  confirmed?: boolean;
};
export type SwapResult = {
  ok: boolean;
  executed: boolean;
  zeroForOne?: boolean;
  quotedOut?: bigint;
  receivedOut?: bigint;
  priceBefore?: bigint;
  priceAfter?: bigint;
  devAfter?: bigint | null;
};

/** Notional of about `usd` dollars in tokenIn units (selection of a size only; the quote itself comes from the V4Quoter). */
export function defaultAmountIn(ctx: Ctx, tokenIn: string, o18: bigint | null, usd: bigint): bigint {
  const dec = BigInt(ctx.decimals[tokenIn]!);
  if (tokenIn === ctx.usdc) return usd * 10n ** dec;
  if (o18 === null) die(EXIT.USAGE, 'usage: the oracle is unreadable, pass --amount-in explicitly');
  return (usd * 10n ** 18n * 10n ** dec) / o18;
}

export async function runSwap(ctx: Ctx, report: Report, o: SwapOptions): Promise<SwapResult> {
  const { client, deployment, caller } = ctx;
  const P = o.idPrefix;
  const now = await sdk.chainNow(client);
  const deadline = now + o.ttl;
  const tokenOut = o.tokenIn === ctx.weth ? ctx.usdc : ctx.weth;
  const symIn = o.tokenIn === ctx.weth ? 'mockWETH' : 'mockUSDC';
  const symOut = o.tokenIn === ctx.weth ? 'mockUSDC' : 'mockWETH';
  const fmt = (t: string, v: bigint) => viem.formatUnits(v, ctx.decimals[t]!);

  const before = await readPriceView(ctx);
  const dir = sdk.directionFor(ctx.poolKey, o.tokenIn);
  report.info(`${P}01`, `swap ${fmt(o.tokenIn, o.amountIn)} ${symIn} -> ${symOut}`, `zeroForOne=${dir.zeroForOne}, pool tick ${before.state.tick}, liquidity ${before.state.liquidity}`);

  // quote (V4Quoter, eth_call). A guard block surfaces here.
  let quote: any;
  try {
    quote = await sdk.quoteExactInputSingle(client, deployment, { quoter: ctx.quoter, poolKey: ctx.poolKey, tokenIn: o.tokenIn, amountIn: o.amountIn, slippageBps: o.slippageBps, allowedHookedPools: ctx.allowed });
  } catch (e: any) {
    const c = classifySimulation({ ok: false, cause: e?.cause ?? e }, ctx.hook);
    report.fail(`${P}02`, 'V4Quoter quote', `${c.verdict}: ${c.chain}`);
    return { ok: false, executed: false };
  }
  const minOut: bigint = quote.limit.minAmountOut;
  report.pass(`${P}02`, 'V4Quoter quote (eth_call)', `out ${fmt(tokenOut, quote.quotedAmount)} ${symOut}, min after ${o.slippageBps} bps slippage ${fmt(tokenOut, minOut)}, block ${quote.blockNumber}`);

  // balance and Permit2 (ERC-20 -> Permit2 -> router)
  const balIn = await balanceOf(ctx, o.tokenIn, caller);
  const steps: any[] = [];
  let planBalance = balIn;
  if (balIn < o.amountIn) {
    if (o.withMint) {
      steps.push(planMockMint(ctx, o.tokenIn, o.amountIn - balIn));
      planBalance = o.amountIn;
      report.info(`${P}03`, `caller holds enough ${symIn}`, `balance ${fmt(o.tokenIn, balIn)} < ${fmt(o.tokenIn, o.amountIn)}: a mock mint of the shortfall is planned as step 1`);
    } else {
      report.fail(`${P}03`, `caller holds enough ${symIn}`, `balance ${fmt(o.tokenIn, balIn)} < ${fmt(o.tokenIn, o.amountIn)} (the mocks have a public mint: --with-mint adds it as a step)`);
      return { ok: false, executed: false };
    }
  } else report.pass(`${P}03`, `caller holds enough ${symIn}`, `balance ${fmt(o.tokenIn, balIn)}`);
  const pstate = await sdk.readPermit2State(client, deployment, { token: o.tokenIn, owner: caller, spender: deployment.universalRouter });
  const approvals = sdk.planPermit2Approvals({ deployment, state: { ...pstate, balance: planBalance }, required: o.amountIn, now, expirationSeconds: o.ttl });
  steps.push(...approvals.steps);
  report.info(`${P}04`, 'Permit2 allowance for the router (exact amount, short expiry)', approvals.steps.length === 0 ? approvals.notes.join('; ') : `${approvals.steps.length} approval step(s) planned`);

  const swapPlan = sdk.buildExactInputSingle({ deployment, poolKey: ctx.poolKey, tokenIn: o.tokenIn, amountIn: o.amountIn, minAmountOut: minOut, caller, deadline, now, allowedHookedPools: ctx.allowed });
  const all = [...steps, swapPlan];
  report.pass(`${P}05`, 'SDK buildExactInputSingle', `to UniversalRouter, ${(swapPlan.data.length - 2) / 2} bytes, risk ${swapPlan.risk}${swapPlan.warnings.length ? `, warnings: ${swapPlan.warnings.join('; ')}` : ''}`);
  describePlans(report, `${P}P`, all);
  recordPlans(report, `${P}plans`, all);

  if (steps.length === 0) {
    const sim = await sdk.simulatePlan(client, swapPlan, { estimateGas: true });
    if (sim.ok) report.pass(`${P}06`, 'swap simulation (eth_call as the caller)', `ok, gas estimate ${sim.gas}, block ${sim.blockNumber}`);
    else {
      const c = classifySimulation(sim, ctx.hook);
      report.fail(`${P}06`, 'swap simulation (eth_call as the caller)', `${c.verdict}: ${c.chain}`);
      return { ok: false, executed: false };
    }
  } else report.notRun(`${P}06`, 'swap simulation', 'approvals/mint are still missing: it can only pass after they are mined');

  if (!o.execute) {
    report.notRun(`${P}07`, 'execution', 'default mode is read-only; add --execute to send the steps above');
    return { ok: true, executed: false, zeroForOne: dir.zeroForOne, quotedOut: quote.quotedAmount };
  }

  if (o.confirmed !== true) {
    await confirmTyped(`APPROVE-swap-${ctx.chainId}`, all.map((p, i) => `step ${i + 1}: ${p.kind} -> ${p.to} | ${p.summary}`));
  }
  const approvalsAndMint = await sendSteps(ctx, report, `${P}A`, steps, o.signer);
  if (approvalsAndMint.length !== steps.length) return { ok: false, executed: false };
  if (steps.length > 0) {
    // the approvals changed the state: re-simulate before the swap itself
    const sim = await sdk.simulatePlan(client, swapPlan, { estimateGas: true });
    if (!sim.ok) {
      const c = classifySimulation(sim, ctx.hook);
      report.fail(`${P}06b`, 'swap simulation after approvals', `${c.verdict}: ${c.chain}`);
      return { ok: false, executed: false };
    }
    report.pass(`${P}06b`, 'swap simulation after approvals', `ok, gas estimate ${sim.gas}`);
  }
  const balInBefore = await balanceOf(ctx, o.tokenIn, caller);
  const balOutBefore = await balanceOf(ctx, tokenOut, caller);
  const stateBefore = await readPriceView(ctx);
  const sent = await sendSteps(ctx, report, `${P}S`, [swapPlan], o.signer);
  if (sent.length !== 1) return { ok: false, executed: false };
  const balInAfter = await balanceOf(ctx, o.tokenIn, caller);
  const balOutAfter = await balanceOf(ctx, tokenOut, caller);
  const stateAfter = await readPriceView(ctx);
  const spent = balInBefore - balInAfter;
  const got = balOutAfter - balOutBefore;
  const movedRight = dir.zeroForOne ? stateAfter.state.sqrtPriceX96 < stateBefore.state.sqrtPriceX96 : stateAfter.state.sqrtPriceX96 > stateBefore.state.sqrtPriceX96;
  report.expect(`${P}08`, `pool price moved in the direction of the swap (zeroForOne=${dir.zeroForOne}: sqrtPrice ${dir.zeroForOne ? 'falls' : 'rises'})`, movedRight, `sqrtPriceX96 ${stateBefore.state.sqrtPriceX96} -> ${stateAfter.state.sqrtPriceX96}, WETH price ${viem.formatUnits(stateBefore.p18, 18)} -> ${viem.formatUnits(stateAfter.p18, 18)}`);
  report.expect(`${P}09`, `${symIn} balance fell by exactly amountIn`, spent === o.amountIn, `delta -${fmt(o.tokenIn, spent)}`);
  report.expect(`${P}10`, `${symOut} balance grew by at least the quoted minimum`, got >= minOut, `delta +${fmt(tokenOut, got)} (quote ${fmt(tokenOut, quote.quotedAmount)}, min ${fmt(tokenOut, minOut)})`);
  report.info(`${P}11`, 'executed amount vs quote', got === quote.quotedAmount ? 'equal to the quote' : `differs from the quote by ${got - quote.quotedAmount} raw units (state moved between quote and mining)`);
  report.info(`${P}12`, 'deviation after the swap', stateAfter.dev === null ? 'oracle unreadable' : `${stateAfter.dev} bps (limit ${ctx.maxBps})`);
  const ok = movedRight && spent === o.amountIn && got >= minOut;
  return { ok, executed: true, zeroForOne: dir.zeroForOne, quotedOut: quote.quotedAmount, receivedOut: got, priceBefore: stateBefore.p18, priceAfter: stateAfter.p18, devAfter: stateAfter.dev };
}

async function main(): Promise<void> {
  const { values: v } = parseFlags(process.argv.slice(2), {
    manifest: { type: 'string' }, 'rpc-url': { type: 'string' }, caller: { type: 'string' }, 'token-in': { type: 'string' }, 'amount-in': { type: 'string' },
    'slippage-bps': { type: 'string' }, ttl: { type: 'string' }, 'with-mint': { type: 'boolean' }, execute: { type: 'boolean' }, account: { type: 'string' },
    unlocked: { type: 'boolean' }, json: { type: 'boolean' },
  });
  if (v.manifest === undefined) die(EXIT.USAGE, 'usage: --manifest <manifest-C.json> is required');
  const choice = (v['token-in'] ?? 'auto') as string;
  if (!['weth', 'usdc', 'auto'].includes(choice)) die(EXIT.USAGE, 'usage: --token-in must be weth, usdc or auto');
  const report = new Report('swap');
  const ctx = await loadContext({ manifest: v.manifest, rpcUrl: v['rpc-url'], caller: v.caller, report });
  const signer: Signer = { account: v.account, unlocked: v.unlocked === true };
  if (v.execute === true) checkSigner(ctx, signer);
  else if (v.account !== undefined || v.unlocked === true) die(EXIT.USAGE, 'usage: --account/--unlocked only make sense with --execute');

  const pv = await readPriceView(ctx);
  report.info('N05', 'oracle and pool price', pv.o18 === null ? `oracle unreadable: ${pv.oracleError}` : `oracle ${viem.formatUnits(pv.o18, 18)}, pool ${viem.formatUnits(pv.p18, 18)}, deviation ${pv.dev} bps (limit ${ctx.maxBps}), improving input: ${pv.improving ?? 'none (equal)'}`);
  const which = choice === 'auto' ? (pv.improving ?? 'weth') : choice;
  const tokenIn = which === 'weth' ? ctx.weth : ctx.usdc;
  report.info('N06', 'input token', `${which === 'weth' ? 'mockWETH' : 'mockUSDC'} (${choice === 'auto' ? 'the direction that moves the pool toward the oracle' : 'chosen on the command line'})`);
  const amountIn = v['amount-in'] !== undefined ? viem.parseUnits(String(v['amount-in']), ctx.decimals[tokenIn]!) : defaultAmountIn(ctx, tokenIn, pv.o18, 10n);
  const result = await runSwap(ctx, report, {
    tokenIn, amountIn, slippageBps: BigInt(v['slippage-bps'] ?? '100'), ttl: BigInt(v.ttl ?? '600'), withMint: v['with-mint'] === true,
    execute: v.execute === true, signer, idPrefix: 'S',
  });
  report.data.result = result;
  finish(report, v.json === true, { chainId: ctx.chainId, mode: v.execute === true ? 'execute' : 'read-only' });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => die(EXIT.FAILED, `evidence_swap failed: ${errText(e)}`));
}
void castSend;
