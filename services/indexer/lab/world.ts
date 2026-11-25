/**
 * P6 G6 Security Lab: the world every scenario runs in. ONE devstack (its own Anvil on a free loopback port, chain
 * 31337, node-unlocked dev accounts, no key) with the TradeGuard pool, three funded traders and Permit2 approvals.
 * Every transaction goes through lab/anvil-send.ts (loopback + chain id guard). Scenarios start from a snapshot and
 * are reverted afterwards, so each one begins from the same pool state.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeFunctionData, getAddress, numberToHex, parseAbi, parseEventLogs, type Address, type Hex } from 'viem';
import { oracleAdminAbi, price18FromSqrt } from '../../../apps/web/scripts/devstack-guard.ts';
import { startDevStack, type DevStack } from '../../../apps/web/scripts/devstack.ts';
import { hookRevertOfData } from '../../../apps/web/src/lib/tradeguardErrors.ts';
import {
  buildExactInputSingle, chainNow, decodeRevert, extractRevertData, planPermit2Approvals, readPermit2State, readPoolState, type Deployment, type PoolKey, type TransactionPlan,
} from '../../../packages/sdk/src/index.ts';
import { poolManagerEvents } from '../src/chain/event-abi.generated.ts';
import { sendFrom, type Sent } from './anvil-send.ts';
import type { LabReceipt } from './evidence.ts';

export type Who = 'trader' | 'mallory' | 'alice' | 'deployer';
export type Side = 'WETH' | 'USDC';
export type SwapOut = {
  status: 'success' | 'reverted'; callError: string | null; revertArgs: string[]; fee: number | null; block: number; hash: Hex;
  amount0: bigint | null; amount1: bigint | null; spotBefore18: bigint; spotAfter18: bigint;
};
const fundAbi = parseAbi(['function deposit() payable', 'function mint(address to, uint256 amount)', 'function balanceOf(address) view returns (uint256)']);
const HEX_ARGS = new Set(['ExecutionFailed', 'WrappedError']);

/** Name of the innermost known revert (hook, oracle, router, slippage), or `UNKNOWN 0x…` / `NO_DATA`. */
export function revertName(data: Hex | undefined): string {
  if (data === undefined) return 'NO_DATA';
  const h = hookRevertOfData(data);
  if (h.name !== undefined) return h.name;
  let cur = decodeRevert(data);
  for (let i = 0; i < 6; i++) {
    if (cur.name !== undefined && !HEX_ARGS.has(cur.name)) return cur.name;
    const next = cur.inner ?? cur.args.filter((a): a is Hex => typeof a === 'string' && a.startsWith('0x') && a.length > 10).map((a) => decodeRevert(a))[0];
    if (next === undefined) break;
    cur = next;
  }
  return `UNKNOWN ${data.slice(0, 10)}`;
}

export type World = Awaited<ReturnType<typeof startWorld>>;

export async function startWorld(fromPort: number) {
  const dir = mkdtempSync(join(tmpdir(), 'p6-lab-'));
  const stack: DevStack = await startDevStack({ fromPort, outFiles: [join(dir, 'deployment.json')] });
  try {
    return await build(stack, dir);
  } catch (e) {
    stack.stop();
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

async function build(stack: DevStack, dir: string) {
  const { node } = stack;
  const cfg = stack.config as { chainId: number; deployment: object; tokens: { address: string; symbol: string }[]; hookedPools: { poolKey: PoolKey; hook: Address; oracle: Address; maxDeviationBps: number; maxAgeSeconds: number }[] };
  const dep = { ...cfg.deployment, chainId: cfg.chainId } as Deployment;
  const guard = cfg.hookedPools[0] as (typeof cfg.hookedPools)[number];
  const tok = (s: string) => getAddress(cfg.tokens.find((t) => t.symbol === s)?.address as string);
  const weth = tok('WETH');
  const usdc = tok('mUSDC-A');
  const wethIs0 = getAddress(guard.poolKey.currency0) === weth;
  const key = guard.poolKey;
  const deps = { rpc: node.rpc, client: node.client, wallet: node.wallet };
  const rec: LabReceipt[] = [];
  const addr = (w: Who): Address => node.accounts[w];

  const send = async (label: string, tx: { from: Address; to: Address; data: Hex; value?: bigint; gas?: bigint }): Promise<Sent> => {
    const s = await sendFrom(deps as never, tx);
    rec.push({ label, status: s.status, block: s.block, hash: s.hash });
    return s;
  };
  const must = async (label: string, tx: Parameters<typeof send>[1]): Promise<void> => {
    if ((await send(label, tx)).status !== 'success') throw new Error(`Lab setup step reverted: ${label}`);
  };
  const sendPlan = (label: string, p: TransactionPlan, gas?: bigint) => send(label, { from: p.from as Address, to: p.to as Address, data: p.data, value: p.value, ...(gas === undefined ? {} : { gas }) });
  const rpc = async <T>(method: string, params: unknown[] = []): Promise<T> => (await node.client.request({ method, params } as never)) as T;

  const w = {
    stack, dep, guard, key, weth, usdc, wethIs0, rec, addr, send, must, sendPlan, rpc,
    maxDevBps: BigInt(guard.maxDeviationBps), maxAge: BigInt(guard.maxAgeSeconds),
    client: node.client,
    now: () => chainNow(node.client),
    async spot18(): Promise<bigint> {
      const st = await readPoolState(node.client, dep, key, { allowedHookedPools: [key] });
      return price18FromSqrt(st.sqrtPriceX96, wethIs0);
    },
    /** Writes one oracle round (mock oracle, updater = dev deployer). offsetBps moves the answer from the CURRENT pool price. */
    async setOracle(p: { offsetBps?: bigint; ageSeconds?: bigint; answer?: bigint; updatedAt?: bigint }): Promise<{ answer: bigint; updatedAt: bigint; block: number }> {
      const now = await chainNow(node.client);
      const answer = p.answer ?? ((await w.spot18()) * (10_000n + (p.offsetBps ?? 0n))) / 10_000n;
      const updatedAt = p.updatedAt ?? now - (p.ageSeconds ?? 0n);
      const data = encodeFunctionData({ abi: oracleAdminAbi, functionName: 'setRound', args: [answer, 18, updatedAt] });
      const s = await send('oracle setRound', { from: addr('deployer'), to: guard.oracle, data });
      if (s.status !== 'success') throw new Error('Lab setup step reverted: oracle setRound');
      return { answer, updatedAt, block: s.block };
    },
    async balance(token: Address, who: Who): Promise<bigint> {
      return (await node.client.readContract({ address: token, abi: fundAbi, functionName: 'balanceOf', args: [addr(who)] })) as bigint;
    },
    /**
     * One real UniversalRouter exact-in swap on the TradeGuard pool, mined with fixed gas (a revert is a RESULT). A reverted
     * swap is named by replaying the same call at the block that mined it, so a time-pinned block (staleness) is judged at
     * the same block.timestamp as the real tx.
     */
    async swap(who: Who, side: Side, amountIn: bigint, o: { minOut?: bigint; deadline?: bigint } = {}): Promise<SwapOut> {
      const now = await chainNow(node.client);
      const spotBefore18 = await w.spot18();
      const plan = buildExactInputSingle({
        deployment: dep, poolKey: key, tokenIn: side === 'WETH' ? weth : usdc, caller: addr(who), deadline: o.deadline ?? now + 300n, now, amountIn,
        minAmountOut: o.minOut ?? 0n, allowZeroMinAmountOut: o.minOut === undefined, allowedHookedPools: [key],
      });
      const s = await sendPlan(`${who} swap ${side}`, plan, 1_500_000n);
      let callError: string | null = null;
      let revertArgs: string[] = [];
      let fee: number | null = null;
      let amount0: bigint | null = null;
      let amount1: bigint | null = null;
      if (s.status === 'reverted') {
        callError = 'NO_REVERT_ON_REPLAY';
        try {
          await node.client.call({ account: addr(who), to: plan.to as Address, data: plan.data, blockNumber: BigInt(s.block) });
        } catch (e) {
          const data = extractRevertData(e);
          callError = revertName(data);
          revertArgs = (data === undefined ? [] : hookRevertOfData(data).args ?? []).map((a) => String(a));
        }
      } else {
        const r = await node.client.getTransactionReceipt({ hash: s.hash });
        const ev = parseEventLogs({ abi: poolManagerEvents, logs: r.logs, eventName: 'Swap' }).filter((l) => l.address.toLowerCase() === dep.poolManager.toLowerCase());
        if (ev.length !== 1) throw new Error(`Lab: expected exactly one Swap event, got ${ev.length}`);
        const a = (ev[0] as { args: { fee: number; amount0: bigint; amount1: bigint } }).args;
        fee = Number(a.fee);
        amount0 = a.amount0;
        amount1 = a.amount1;
      }
      return { status: s.status, callError, revertArgs, fee, block: s.block, hash: s.hash, amount0, amount1, spotBefore18, spotAfter18: await w.spot18() };
    },
    async snapshot(): Promise<Hex> {
      return rpc<Hex>('evm_snapshot');
    },
    async revertTo(id: Hex): Promise<void> {
      if ((await rpc<boolean>('evm_revert', [id])) !== true) throw new Error('Lab: evm_revert failed');
    },
    /** The NEXT mined block gets exactly this timestamp (must be later than the head). */
    async nextBlockAt(ts: bigint): Promise<void> {
      await rpc('evm_setNextBlockTimestamp', [numberToHex(ts)]);
    },
    stop(): void {
      stack.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };

  // setup (not part of any scenario): fund and approve the three traders, once
  for (const who of ['trader', 'mallory', 'alice'] as const) {
    await must(`${who} wraps ETH`, { from: addr(who), to: weth, data: encodeFunctionData({ abi: fundAbi, functionName: 'deposit' }), value: 3n * 10n ** 18n });
    await must(`mint mUSDC-A for ${who}`, { from: addr('deployer'), to: usdc, data: encodeFunctionData({ abi: fundAbi, functionName: 'mint', args: [addr(who), 10n ** 13n] }) });
    for (const [token, spender] of [[weth, dep.universalRouter], [usdc, dep.universalRouter], [weth, dep.positionManager], [usdc, dep.positionManager]] as const) {
      const state = await readPermit2State(node.client, dep, { token, owner: addr(who), spender });
      // exactly the trader's whole balance of this token (a trader cannot spend more than it has)
      for (const step of planPermit2Approvals({ deployment: dep, state, required: state.balance, now: await chainNow(node.client), expirationSeconds: 86_400n }).steps) await sendPlan(`${who} approval`, step);
    }
  }
  rec.length = 0; // setup receipts are not scenario evidence
  return w;
}
