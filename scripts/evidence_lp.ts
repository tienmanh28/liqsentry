// P7-3b part C (C2c): evidence tool "LP lifecycle" on the position minted in stage C. Self-review, NOT an independent review.
//
// One calldata-building command per step, all built by the frozen SDK (readPosition / readPositionContext /
// buildIncreaseLiquidity / buildDecreaseLiquidity / buildCollectFees / buildBurnPosition, Permit2 for the principal):
//   read       the position (owner, range, liquidity, principal, uncollected fees) and the pool, nothing else
//   increase   --liquidity <raw> (default 1 % of the position)    principal paid via Permit2, fees netted (SDK doc)
//   decrease   --percent 1..100 (default 50) | --liquidity <raw>   principal + fees paid to the NFT owner
//   collect    DECREASE_LIQUIDITY(0) + TAKE_PAIR: fees only
//   burn       BURN_POSITION + TAKE_PAIR: everything out, the NFT is destroyed
// Default is read-only: the plan is built and simulated (eth_call), calldata is only described (full data with --json).
// `--execute` sends it with `cast send` after the typed confirmation APPROVE-lp-<mode>-<chainId> (signer rules in
// evidence_lib.ts: --unlocked on a loopback node, or --account <keystore name> typed by the Owner; never a key).
// After --execute the tool re-reads the position and the balances and checks that they changed as the step promises.
//
//   node scripts/evidence_lp.ts <read|increase|decrease|collect|burn> --manifest <manifest-C.json>
//        [--rpc-url http://127.0.0.1:PORT] [--token-id N] [--liquidity RAW | --percent N] [--slippage-bps 100] [--ttl 600]
//        [--caller 0x..] [--with-mint] [--execute (--account <keystore name> | --unlocked)] [--json]
import { fileURLToPath } from 'node:url';
import {
  EXIT, Report, balanceOf, checkSigner, confirmTyped, describePlans, die, errText, finish, loadContext, parseFlags, planMockMint,
  recordPlans, sdk, sendSteps, viem, classifySimulation, type Ctx, type Signer,
} from './evidence_lib.ts';

export type LpMode = 'read' | 'increase' | 'decrease' | 'collect' | 'burn';
export type LpOptions = {
  mode: LpMode;
  tokenId: bigint;
  liquidity?: bigint | undefined;
  percent?: bigint | undefined;
  slippageBps: bigint;
  ttl: bigint;
  withMint: boolean;
  execute: boolean;
  signer: Signer;
  idPrefix?: string;
  confirmed?: boolean;
};
export type LpResult = { ok: boolean; executed: boolean; liquidityBefore?: bigint; liquidityAfter?: bigint };

/** x * (10000 + bps) / 10000, rounded UP (a maximum to pay). */
export function maxWithSlippage(x: bigint, bps: bigint): bigint {
  return x === 0n ? 0n : (x * (10000n + bps) + 9999n) / 10000n;
}
/** x * (10000 - bps) / 10000, rounded DOWN (a minimum to receive). */
export function minWithSlippage(x: bigint, bps: bigint): bigint {
  return (x * (10000n - bps)) / 10000n;
}

type Snap = { pos: any; b0: bigint; b1: bigint };
async function snap(ctx: Ctx, tokenId: bigint): Promise<Snap> {
  const pos = await sdk.readPosition(ctx.client, ctx.deployment, tokenId, { allowedHookedPools: ctx.allowed });
  return { pos, b0: await balanceOf(ctx, pos.poolKey.currency0, ctx.caller), b1: await balanceOf(ctx, pos.poolKey.currency1, ctx.caller) };
}

export async function runLp(ctx: Ctx, report: Report, o: LpOptions): Promise<LpResult> {
  const P = o.idPrefix ?? 'L';
  const { client, deployment, caller } = ctx;
  const sym = (t: string) => (t === ctx.weth ? 'mockWETH' : 'mockUSDC');
  const fmt = (t: string, v: bigint) => viem.formatUnits(v, ctx.decimals[t]!);
  const before = await snap(ctx, o.tokenId).catch((e: any) => {
    report.fail(`${P}01`, `read LP NFT #${o.tokenId}`, errText(e));
    return null;
  });
  if (before === null) return { ok: false, executed: false };
  const pos = before.pos;
  const k = pos.poolKey;
  const [c0, c1] = [k.currency0 as string, k.currency1 as string];
  const owed = pos.uncollectedFees;
  report.info(`${P}01`, `position #${o.tokenId}`, `owner ${pos.owner}, range [${pos.tickLower}, ${pos.tickUpper}), liquidity ${pos.liquidity}, status ${pos.rangeStatus}, principal ${fmt(c0, pos.principal.amount0)} ${sym(c0)} + ${fmt(c1, pos.principal.amount1)} ${sym(c1)}, uncollected fees ${fmt(c0, owed.amount0)} ${sym(c0)} + ${fmt(c1, owed.amount1)} ${sym(c1)} (derived)`);
  report.data[`${P}position`] = {
    tokenId: o.tokenId, owner: pos.owner, tickLower: pos.tickLower, tickUpper: pos.tickUpper, liquidity: pos.liquidity, rangeStatus: pos.rangeStatus,
    principal0: pos.principal.amount0, principal1: pos.principal.amount1, uncollected0: owed.amount0, uncollected1: owed.amount1, block: pos.blockNumber,
  };
  report.info(`${P}02`, 'pool at this block', `block ${pos.blockNumber}: tick ${pos.pool.tick}, sqrtPriceX96 ${pos.pool.sqrtPriceX96}, pool liquidity ${pos.pool.liquidity}, stored lpFee ${pos.pool.lpFee}`);
  report.expect(`${P}03`, 'the position belongs to the manifest pool (poolId equal)', pos.poolId.toLowerCase() === ctx.manifest.pool.poolId.toLowerCase(), `poolId ${String(pos.poolId).slice(0, 10)}…`);
  report.info(`${P}04`, 'balances of the caller before', `${fmt(c0, before.b0)} ${sym(c0)}, ${fmt(c1, before.b1)} ${sym(c1)}`);
  if (o.mode === 'read') return { ok: true, executed: false, liquidityBefore: pos.liquidity };

  const now = await sdk.chainNow(client);
  const deadline = now + o.ttl;
  const pctx = await sdk.readPositionContext(client, deployment, o.tokenId, caller);
  report.info(`${P}05`, 'caller role for this NFT', `${pctx.role}${pctx.hasSubscriber ? `, subscriber ${pctx.subscriber}` : ', no subscriber'}`);
  const common = { deployment, context: pctx, deadline, now, allowedHookedPools: ctx.allowed };
  const prep: any[] = [];
  let plan: any;
  let liquidityDelta = 0n;
  let expect0 = 0n; // principal (increase: to pay, decrease/burn: to receive) at the price read above
  let expect1 = 0n;
  try {
    if (o.mode === 'increase') {
      liquidityDelta = o.liquidity ?? pos.liquidity / 100n;
      if (liquidityDelta <= 0n) die(EXIT.USAGE, 'usage: the liquidity to add is 0 (pass --liquidity)');
      const need = sdk.amountsForLiquidity({ liquidity: liquidityDelta, sqrtPriceX96: pos.pool.sqrtPriceX96, tickLower: pos.tickLower, tickUpper: pos.tickUpper, roundUp: true });
      [expect0, expect1] = [need.amount0, need.amount1];
      const max0 = maxWithSlippage(need.amount0, o.slippageBps);
      const max1 = maxWithSlippage(need.amount1, o.slippageBps);
      report.info(`${P}06`, `increase by liquidity ${liquidityDelta}`, `principal to pay at this price: ${fmt(c0, need.amount0)} ${sym(c0)} + ${fmt(c1, need.amount1)} ${sym(c1)}; maxima with ${o.slippageBps} bps: ${fmt(c0, max0)} / ${fmt(c1, max1)}`);
      for (const [tok, max, bal] of [[c0, max0, before.b0], [c1, max1, before.b1]] as [string, bigint, bigint][]) {
        if (max === 0n) continue;
        let planBal = bal;
        if (bal < max) {
          if (!o.withMint) {
            report.fail(`${P}07`, `caller holds enough ${sym(tok)}`, `balance ${fmt(tok, bal)} < ${fmt(tok, max)} (the mocks have a public mint: --with-mint plans it as a step)`);
            return { ok: false, executed: false };
          }
          prep.push(planMockMint(ctx, tok, max - bal));
          planBal = max;
        }
        const st = await sdk.readPermit2State(client, deployment, { token: tok, owner: caller, spender: deployment.positionManager });
        prep.push(...sdk.planPermit2Approvals({ deployment, state: { ...st, balance: planBal }, required: max, now, expirationSeconds: o.ttl }).steps);
      }
      plan = sdk.buildIncreaseLiquidity({ ...common, liquidity: liquidityDelta, amount0Max: max0, amount1Max: max1 });
    } else if (o.mode === 'decrease') {
      liquidityDelta = o.liquidity ?? (pos.liquidity * (o.percent ?? 50n)) / 100n;
      if (liquidityDelta <= 0n) die(EXIT.USAGE, 'usage: the liquidity to remove is 0');
      const out = sdk.amountsForLiquidity({ liquidity: liquidityDelta, sqrtPriceX96: pos.pool.sqrtPriceX96, tickLower: pos.tickLower, tickUpper: pos.tickUpper, roundUp: false });
      [expect0, expect1] = [out.amount0, out.amount1];
      const min0 = minWithSlippage(out.amount0, o.slippageBps);
      const min1 = minWithSlippage(out.amount1, o.slippageBps);
      report.info(`${P}06`, `decrease by liquidity ${liquidityDelta}`, `principal to receive at this price: ${fmt(c0, out.amount0)} ${sym(c0)} + ${fmt(c1, out.amount1)} ${sym(c1)}; minima with ${o.slippageBps} bps: ${fmt(c0, min0)} / ${fmt(c1, min1)}; the accrued fees come on top`);
      plan = sdk.buildDecreaseLiquidity({ ...common, liquidity: liquidityDelta, amount0Min: min0, amount1Min: min1 });
    } else if (o.mode === 'collect') {
      [expect0, expect1] = [owed.amount0, owed.amount1];
      report.info(`${P}06`, 'collect the accrued fees', `expected: ${fmt(c0, owed.amount0)} ${sym(c0)} + ${fmt(c1, owed.amount1)} ${sym(c1)}${owed.amount0 === 0n && owed.amount1 === 0n ? ' (nothing accrued: the call still succeeds and pays 0)' : ''}`);
      plan = sdk.buildCollectFees(common);
    } else {
      liquidityDelta = pos.liquidity;
      [expect0, expect1] = [pos.principal.amount0, pos.principal.amount1];
      const min0 = minWithSlippage(pos.principal.amount0, o.slippageBps);
      const min1 = minWithSlippage(pos.principal.amount1, o.slippageBps);
      report.info(`${P}06`, `burn #${o.tokenId}`, `all liquidity out: principal ${fmt(c0, pos.principal.amount0)} ${sym(c0)} + ${fmt(c1, pos.principal.amount1)} ${sym(c1)} plus fees; minima with ${o.slippageBps} bps ${fmt(c0, min0)} / ${fmt(c1, min1)}; the NFT is destroyed`);
      plan = sdk.buildBurnPosition({ ...common, amount0Min: min0, amount1Min: min1 });
    }
  } catch (e: any) {
    report.fail(`${P}07`, `SDK build${o.mode[0]!.toUpperCase()}${o.mode.slice(1)}`, `${e?.code ?? 'ERROR'}: ${errText(e)}`);
    return { ok: false, executed: false };
  }
  report.pass(`${P}07`, `SDK ${plan.kind} plan`, `to PositionManager, ${(plan.data.length - 2) / 2} bytes, risk ${plan.risk}${plan.warnings.length ? `, warnings: ${plan.warnings.join('; ')}` : ''}`);
  const all = [...prep, plan];
  describePlans(report, `${P}P`, all);
  recordPlans(report, `${P}plans`, all);

  if (prep.length === 0) {
    const sim = await sdk.simulatePlan(client, plan, { estimateGas: true });
    if (sim.ok) report.pass(`${P}08`, `${plan.kind} simulation (eth_call as the caller)`, `ok, gas estimate ${sim.gas}, block ${sim.blockNumber}`);
    else {
      const c = classifySimulation(sim, ctx.hook);
      report.fail(`${P}08`, `${plan.kind} simulation (eth_call as the caller)`, `${c.verdict}: ${c.chain}`);
      return { ok: false, executed: false };
    }
  } else report.notRun(`${P}08`, `${plan.kind} simulation`, 'mint/approvals are still missing: it can only pass after they are mined');

  if (!o.execute) {
    report.notRun(`${P}09`, 'execution', 'default mode is read-only; add --execute to send the steps above');
    return { ok: true, executed: false, liquidityBefore: pos.liquidity };
  }
  if (o.confirmed !== true) await confirmTyped(`APPROVE-lp-${o.mode}-${ctx.chainId}`, all.map((p, i) => `step ${i + 1}: ${p.kind} -> ${p.to} | ${p.summary}`));
  const sentPrep = await sendSteps(ctx, report, `${P}A`, prep, o.signer);
  if (sentPrep.length !== prep.length) return { ok: false, executed: false };
  if (prep.length > 0) {
    const sim = await sdk.simulatePlan(client, plan, { estimateGas: true });
    if (!sim.ok) {
      const c = classifySimulation(sim, ctx.hook);
      report.fail(`${P}08b`, `${plan.kind} simulation after the approvals`, `${c.verdict}: ${c.chain}`);
      return { ok: false, executed: false };
    }
    report.pass(`${P}08b`, `${plan.kind} simulation after the approvals`, `ok, gas estimate ${sim.gas}`);
  }
  const pre = await snap(ctx, o.tokenId); // after the prep steps: this is the state the step itself acts on
  const sent = await sendSteps(ctx, report, `${P}S`, [plan], o.signer);
  if (sent.length !== 1) return { ok: false, executed: false };

  // ---- post-checks
  const d0 = (await balanceOf(ctx, c0, caller)) - pre.b0; // signed change of the caller's balances
  const d1 = (await balanceOf(ctx, c1, caller)) - pre.b1;
  const sd = (t: string, v: bigint) => `${v >= 0n ? '+' : '-'}${fmt(t, v >= 0n ? v : -v)} ${sym(t)}`;
  let liqAfter = 0n;
  let ok = true;
  if (o.mode === 'burn') {
    let gone = false;
    try {
      await sdk.readPositionContext(client, deployment, o.tokenId, caller);
    } catch (e: any) {
      gone = e?.code === 'POSITION_NOT_FOUND';
    }
    ok = report.expect(`${P}10`, `the NFT #${o.tokenId} no longer exists`, gone, gone ? 'ownerOf reverts (POSITION_NOT_FOUND)' : 'the position can still be read') && ok;
  } else {
    const post = await snap(ctx, o.tokenId);
    liqAfter = post.pos.liquidity;
    const want = o.mode === 'increase' ? pre.pos.liquidity + liquidityDelta : o.mode === 'decrease' ? pre.pos.liquidity - liquidityDelta : pre.pos.liquidity;
    ok = report.expect(`${P}10`, `position liquidity ${o.mode === 'increase' ? 'grew by exactly the requested amount' : o.mode === 'decrease' ? 'fell by exactly the requested amount' : 'is unchanged'}`, liqAfter === want, `${pre.pos.liquidity} -> ${liqAfter} (expected ${want})`) && ok;
    ok = report.expect(`${P}11`, 'uncollected fees are 0 after the step (it settles them)', post.pos.uncollectedFees.amount0 === 0n && post.pos.uncollectedFees.amount1 === 0n, `${post.pos.uncollectedFees.amount0} / ${post.pos.uncollectedFees.amount1} raw`) && ok;
  }
  const f0 = pre.pos.uncollectedFees.amount0;
  const f1 = pre.pos.uncollectedFees.amount1;
  if (o.mode === 'increase') {
    // principal paid = -(balance change) + fees netted in (SDK doc of buildIncreaseLiquidity)
    const paid0 = -d0 + f0;
    const paid1 = -d1 + f1;
    ok = report.expect(`${P}12`, 'principal paid is what the pool asked for (within 1 raw unit) and within the maxima', paid0 >= expect0 - 1n && paid0 <= maxWithSlippage(expect0, o.slippageBps) && paid1 >= expect1 - 1n && paid1 <= maxWithSlippage(expect1, o.slippageBps), `balance change ${sd(c0, d0)} / ${sd(c1, d1)}, fees netted ${fmt(c0, f0)} / ${fmt(c1, f1)}, so principal ${fmt(c0, paid0)} / ${fmt(c1, paid1)} (quote ${fmt(c0, expect0)} / ${fmt(c1, expect1)})`) && ok;
  } else if (o.mode === 'decrease' || o.mode === 'burn') {
    const got0 = d0 - f0;
    const got1 = d1 - f1;
    const min0 = minWithSlippage(expect0, o.slippageBps);
    const min1 = minWithSlippage(expect1, o.slippageBps);
    ok = report.expect(`${P}12`, 'principal received is at least the minimum and close to the quote (within 1 raw unit)', got0 >= min0 && got1 >= min1 && got0 >= expect0 - 1n && got1 >= expect1 - 1n && got0 <= expect0 + 1n && got1 <= expect1 + 1n, `balance change ${sd(c0, d0)} / ${sd(c1, d1)}, fees ${fmt(c0, f0)} / ${fmt(c1, f1)}, so principal ${fmt(c0, got0)} / ${fmt(c1, got1)} (quote ${fmt(c0, expect0)} / ${fmt(c1, expect1)})`) && ok;
  } else {
    ok = report.expect(`${P}12`, 'the caller received exactly the accrued fees (within 1 raw unit)', d0 >= f0 - 1n && d0 <= f0 + 1n && d1 >= f1 - 1n && d1 <= f1 + 1n, `balance change ${sd(c0, d0)} / ${sd(c1, d1)} (accrued ${fmt(c0, f0)} / ${fmt(c1, f1)})`) && ok;
  }
  return { ok, executed: true, liquidityBefore: pre.pos.liquidity, liquidityAfter: liqAfter };
}

async function main(): Promise<void> {
  const { values: v, positionals } = parseFlags(process.argv.slice(2), {
    manifest: { type: 'string' }, 'rpc-url': { type: 'string' }, caller: { type: 'string' }, 'token-id': { type: 'string' }, liquidity: { type: 'string' },
    percent: { type: 'string' }, 'slippage-bps': { type: 'string' }, ttl: { type: 'string' }, 'with-mint': { type: 'boolean' }, execute: { type: 'boolean' },
    account: { type: 'string' }, unlocked: { type: 'boolean' }, json: { type: 'boolean' },
  });
  const mode = positionals[0] as LpMode | undefined;
  if (mode === undefined || !['read', 'increase', 'decrease', 'collect', 'burn'].includes(mode) || positionals.length > 1) die(EXIT.USAGE, 'usage: mode must be read, increase, decrease, collect or burn');
  if (v.manifest === undefined) die(EXIT.USAGE, 'usage: --manifest <manifest-C.json> is required');
  if (v.liquidity !== undefined && v.percent !== undefined) die(EXIT.USAGE, 'usage: --liquidity and --percent are mutually exclusive');
  if (v.percent !== undefined && !(mode === 'decrease' && /^[1-9][0-9]?$|^100$/.test(String(v.percent)))) die(EXIT.USAGE, 'usage: --percent (1..100) is only for decrease');
  if (v.liquidity !== undefined && !(mode === 'increase' || mode === 'decrease')) die(EXIT.USAGE, 'usage: --liquidity is only for increase and decrease');
  if (v.liquidity !== undefined && !/^[1-9][0-9]*$/.test(String(v.liquidity))) die(EXIT.USAGE, 'usage: --liquidity must be a positive integer (raw liquidity units)');
  if (v['with-mint'] === true && mode !== 'increase') die(EXIT.USAGE, 'usage: --with-mint is only for increase');
  const report = new Report(`lp-${mode}`);
  const ctx = await loadContext({ manifest: v.manifest, rpcUrl: v['rpc-url'], caller: v.caller, report });
  const signer: Signer = { account: v.account, unlocked: v.unlocked === true };
  if (mode === 'read' || v.execute !== true) {
    if (v.account !== undefined || v.unlocked === true) die(EXIT.USAGE, 'usage: --account/--unlocked only make sense with --execute');
  } else checkSigner(ctx, signer);
  if (mode === 'read' && v.execute === true) die(EXIT.USAGE, 'usage: read never sends anything');
  const tokenId = BigInt(v['token-id'] ?? ctx.manifest.pool.tokenId);
  const r = await runLp(ctx, report, {
    mode, tokenId, liquidity: v.liquidity === undefined ? undefined : BigInt(v.liquidity), percent: v.percent === undefined ? undefined : BigInt(v.percent),
    slippageBps: BigInt(v['slippage-bps'] ?? '100'), ttl: BigInt(v.ttl ?? '600'), withMint: v['with-mint'] === true, execute: v.execute === true, signer,
  });
  report.data.result = r;
  finish(report, v.json === true, { chainId: ctx.chainId, mode: v.execute === true ? 'execute' : 'read-only', step: mode });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => die(EXIT.FAILED, `evidence_lp failed: ${errText(e)}`));
}
