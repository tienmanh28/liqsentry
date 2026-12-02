// FB-2 item 1 (Review A2-01 / A2-02): swap builders and prepareExact*Swap capture their input ONCE.
// A getter, or a caller that changes the params object while the quote is awaited, must not make the
// encoded calldata differ from the values that passed the guards (PoC-1 / PoC-2 of REPORT-A2).
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeAbiParameters, decodeFunctionData, encodeFunctionResult, getAddress, type Hex } from 'viem';
import {
  buildExactInputSingle,
  buildExactOutputSingle,
  createPoolKey,
  prepareExactInputSwap,
  prepareExactOutputSwap,
  universalRouterAbi,
  v4QuoterAbi,
  type PoolKey,
} from '../src/index.ts';
import { A, B, C, deployment, throwsCode } from './helpers.ts';

const key = createPoolKey({ tokenA: A, tokenB: B, fee: 3000, tickSpacing: 60 });
const otherKey = createPoolKey({ tokenA: A, tokenB: B, fee: 500, tickSpacing: 10 });
const quoter = getAddress('0x00000000000000000000000000000000000000b1');

const poolKeyType = {
  name: 'poolKey',
  type: 'tuple',
  components: [
    { name: 'currency0', type: 'address' },
    { name: 'currency1', type: 'address' },
    { name: 'fee', type: 'uint24' },
    { name: 'tickSpacing', type: 'int24' },
    { name: 'hooks', type: 'address' },
  ],
} as const;

function decodePlan(data: Hex) {
  const { args } = decodeFunctionData({ abi: universalRouterAbi, data });
  const [actions, params] = decodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], (args[1] as Hex[])[0] as Hex);
  const [swap] = decodeAbiParameters(
    [{ type: 'tuple', components: [
      poolKeyType, { name: 'zeroForOne', type: 'bool' }, { name: 'specified', type: 'uint128' },
      { name: 'limit', type: 'uint128' }, { name: 'h', type: 'uint256' }, { name: 'd', type: 'bytes' }] }],
    params[0] as Hex,
  );
  // SETTLE (exact-in) is (address,uint256,bool); SETTLE_ALL (exact-out) is (address,uint256).
  const settleAmount = actions === '0x060b0f'
    ? decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }, { type: 'bool' }], params[1] as Hex)[1]
    : decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], params[1] as Hex)[1];
  const takeAmount = decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], params[2] as Hex)[1];
  return { actions, swap, settleAmount, takeAmount, deadline: args[2] as bigint };
}

/** Object whose `field` returns `first` on the first `n` reads and `later` afterwards. */
function flipping<T extends object>(base: T, field: string, first: unknown, later: unknown, n = 1) {
  const state = { reads: 0 };
  Object.defineProperty(base, field, {
    enumerable: true,
    get() {
      state.reads++;
      return state.reads <= n ? first : later;
    },
  });
  return { p: base, state };
}

const swapBase = () => ({ deployment, poolKey: key, tokenIn: A, caller: C, deadline: 1100n, now: 1000n });

test('A2-02 PoC-1: a minAmountOut getter (1 for 3 reads, then 0) cannot slip 0 past the zero-min guard', () => {
  const { p, state } = flipping({ ...swapBase(), amountIn: 1000n }, 'minAmountOut', 1n, 0n, 3);
  const plan = buildExactInputSingle(p as never);
  const d = decodePlan(plan.data);
  assert.equal(d.swap.limit, 1n, 'swap amountOutMinimum must be the value that passed the guard');
  assert.equal(d.takeAmount, 1n, 'TAKE_ALL minimum must be the value that passed the guard');
  assert.equal(state.reads, 1, 'minAmountOut is read exactly once');
});

test('A2-02: a minAmountOut getter (0, then 1) is refused, not encoded as 1', () => {
  const { p } = flipping({ ...swapBase(), amountIn: 1000n }, 'minAmountOut', 0n, 1n);
  throwsCode(() => buildExactInputSingle(p as never), 'SLIPPAGE_CONSTRAINT');
});

test('A2-02: amountIn getter -> swap amountIn == SETTLE amount == first value, read once', () => {
  const { p, state } = flipping({ ...swapBase(), minAmountOut: 5n }, 'amountIn', 1000n, 1_000_000n);
  const d = decodePlan(buildExactInputSingle(p as never).data);
  assert.equal(d.swap.specified, 1000n);
  assert.equal(d.settleAmount, 1000n);
  assert.equal(state.reads, 1);
});

test('A2-02: deadline getter cannot pass the TTL check with one value and encode another', () => {
  const { p } = flipping({ ...swapBase(), amountIn: 1000n, minAmountOut: 5n }, 'deadline', 1100n, 10n ** 12n);
  assert.equal(decodePlan(buildExactInputSingle(p as never).data).deadline, 1100n);
});

test('A2-02: exact-out amountOut / maxAmountIn getters encode the captured values', () => {
  const a = flipping({ ...swapBase(), maxAmountIn: 50n }, 'amountOut', 10n, 10_000n);
  const da = decodePlan(buildExactOutputSingle(a.p as never).data);
  assert.equal(da.swap.specified, 10n);
  assert.equal(da.takeAmount, 10n);
  assert.equal(a.state.reads, 1);
  const m = flipping({ ...swapBase(), amountOut: 10n }, 'maxAmountIn', 50n, 2n ** 127n);
  const dm = decodePlan(buildExactOutputSingle(m.p as never).data);
  assert.equal(dm.swap.limit, 50n);
  assert.equal(dm.settleAmount, 50n);
  assert.equal(m.state.reads, 1);
});

/** Stub chain: quoter returns `quoted`; `onQuote` runs while the quote is being awaited. */
function stubClient(quoted: bigint, onQuote: () => void = () => {}) {
  return {
    getChainId: async () => deployment.chainId,
    getBlock: async () => ({ number: 10n, timestamp: 1000n }),
    getCode: async () => '0x60' as Hex,
    readContract: async ({ functionName }: { functionName: string }) => {
      if (functionName === 'poolManager') return deployment.poolManager;
      throw new Error(`unexpected readContract ${functionName}`);
    },
    call: async ({ to, data }: { to: string; data: Hex }) => {
      if (getAddress(to) === quoter) {
        onQuote();
        const fn = decodeFunctionData({ abi: v4QuoterAbi, data }).functionName as 'quoteExactInputSingle' | 'quoteExactOutputSingle';
        return { data: encodeFunctionResult({ abi: v4QuoterAbi, functionName: fn, result: [quoted, 1n] }) };
      }
      return { data: '0x' as Hex };
    },
    estimateGas: async () => 1n,
  };
}

test('A2-01 PoC-2: amountIn getter -> plan amountIn == quoted amountIn, min from that quote', async () => {
  const { p } = flipping(
    { client: stubClient(990n) as never, deployment, quoter, poolKey: key, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n },
    'amountIn', 1000n, 1_000_000n,
  );
  const r = await prepareExactInputSwap(p as never);
  const d = decodePlan(r.plan.data);
  assert.equal(r.quote.specifiedAmount, 1000n);
  assert.equal(d.swap.specified, 1000n, 'plan must swap the quoted amount');
  assert.equal(d.settleAmount, 1000n);
  assert.equal(d.swap.limit, 985n);
});

test('A2-01: params changed WHILE the quote is awaited (amountIn, poolKey, tokenIn) do not reach the plan', async () => {
  const p: { amountIn: bigint; poolKey: PoolKey; tokenIn: string } & Record<string, unknown> = {
    deployment, quoter, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountIn: 1000n, poolKey: key, tokenIn: A,
  };
  p['client'] = stubClient(990n, () => {
    p.amountIn = 1_000_000n;
    p.poolKey = otherKey;
    p.tokenIn = B;
  });
  const r = await prepareExactInputSwap(p as never);
  const d = decodePlan(r.plan.data);
  assert.equal(d.swap.specified, r.quote.specifiedAmount);
  assert.equal(d.swap.specified, 1000n);
  assert.equal(d.swap.poolKey.fee, r.quote.poolKey.fee);
  assert.equal(d.swap.poolKey.fee, 3000);
  assert.equal(d.swap.zeroForOne, r.quote.zeroForOne);
  assert.equal(d.swap.limit, 985n);
});

test('A2-01: exact-out amountOut changed while the quote is awaited -> plan uses the quoted amountOut', async () => {
  const p: { amountOut: bigint } & Record<string, unknown> = {
    deployment, quoter, poolKey: key, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountOut: 10n,
  };
  p['client'] = stubClient(100n, () => {
    p.amountOut = 10_000n;
  });
  const r = await prepareExactOutputSwap(p as never);
  const d = decodePlan(r.plan.data);
  assert.equal(r.quote.specifiedAmount, 10n);
  assert.equal(d.swap.specified, 10n);
  assert.equal(d.takeAmount, 10n);
  assert.equal(d.swap.limit, 101n); // ceil(100 * 1.005)
});

// FB-3 R-05 (Review R, PoC R-SDK1): the snapshot was shallow. `deployment` (not frozen by
// defineDeployment), `poolKey` and the `allowedHookedPools` entries stayed the caller's objects, so
// changing them IN PLACE while prepare* awaits changed what was checked or built. prepare* now copies
// them deeply on entry; the caller's objects are never frozen or modified.
const EVIL = getAddress('0x00000000000000000000000000000000000e0111');
const HOOK = getAddress('0x6f39075f8ff660fa3a2b37625bd2640a73ec4080'); // low 14 bits 0x0080 (TradeGuard)
/** stubClient, plus `early` run inside getCode (the quoter check: before the pool key is validated). */
function stubClientEarly(quoted: bigint, onQuote: () => void, early: () => void) {
  return {
    ...stubClient(quoted, onQuote),
    getCode: async () => {
      early();
      return '0x60' as Hex;
    },
  };
}

test('R-05 PoC R-SDK1: deployment.universalRouter changed in place while the quote is awaited -> plan.to is still the router of the entry', async () => {
  for (const prepare of ['in', 'out'] as const) {
    const dep = { ...deployment };
    const client = stubClient(990n, () => {
      dep.universalRouter = EVIL;
      dep.permit2 = EVIL;
    });
    const base = { client: client as never, deployment: dep, quoter, poolKey: key, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n };
    const r = prepare === 'in' ? await prepareExactInputSwap({ ...base, amountIn: 1000n }) : await prepareExactOutputSwap({ ...base, amountOut: 10n });
    assert.equal(r.plan.to, deployment.universalRouter, `${prepare}: plan.to is the router that was configured on entry`);
    assert.equal(dep.universalRouter, EVIL, 'the caller object itself is not frozen or restored');
  }
});

test('R-05: deployment.poolManager changed in place before the quoter check -> the check uses the entry value', async () => {
  const dep = { ...deployment };
  const client = stubClientEarly(990n, () => {}, () => {
    dep.poolManager = EVIL;
  });
  const r = await prepareExactInputSwap({ client: client as never, deployment: dep, quoter, poolKey: key, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountIn: 1000n });
  assert.equal(r.plan.to, deployment.universalRouter);
});

test('R-05: poolKey fields changed in place before validation -> quote and plan use the key of the entry', async () => {
  const k: { -readonly [F in keyof PoolKey]: PoolKey[F] } = { ...key };
  const client = stubClientEarly(990n, () => {}, () => {
    k.fee = 500;
    k.tickSpacing = 10;
  });
  const r = await prepareExactInputSwap({ client: client as never, deployment, quoter, poolKey: k, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountIn: 1000n });
  const d = decodePlan(r.plan.data);
  assert.deepEqual([r.quote.poolKey.fee, d.swap.poolKey.fee, d.swap.poolKey.tickSpacing], [3000, 3000, 60]);
});

test('R-05: an allowedHookedPools entry changed in place before validation -> the allowlist of the entry still applies', async () => {
  const hooked: PoolKey = { currency0: key.currency0, currency1: key.currency1, fee: 0x800000, tickSpacing: 60, hooks: HOOK };
  const entry: { -readonly [F in keyof PoolKey]: PoolKey[F] } = { ...hooked };
  const client = stubClientEarly(990n, () => {}, () => {
    entry.tickSpacing = 10;
  });
  const r = await prepareExactInputSwap({
    client: client as never, deployment, quoter, poolKey: hooked, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountIn: 1000n,
    allowedHookedPools: [entry],
  });
  assert.equal(decodePlan(r.plan.data).swap.poolKey.hooks, HOOK);
});

// FB-4 / R2-02 (Review R2, mutant M6): copyHooked keeps the own-property rule of hookedPoolOptions. A call WITHOUT
// allowedHookedPools gets `{}` from hookedPoolOptions; `'allowedHookedPools' in {}` is true once Object.prototype is
// polluted, so an `in` check (M6) would copy the polluted list into an own allowlist and accept an un-allowlisted hook.
// Pollute in try, delete in finally, check it is absent before and after (same pattern as R-16).
const PREPARE = [
  ['prepareExactInputSwap', (client: unknown, poolKey: PoolKey, extra: object = {}) =>
    prepareExactInputSwap({ client: client as never, deployment, quoter, poolKey, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountIn: 1000n, ...extra })],
  ['prepareExactOutputSwap', (client: unknown, poolKey: PoolKey, extra: object = {}) =>
    prepareExactOutputSwap({ client: client as never, deployment, quoter, poolKey, tokenIn: A, caller: C, slippageBps: 50n, ttlSeconds: 60n, amountOut: 1000n, ...extra })],
] as const;

for (const [name, run] of PREPARE) {
  test(`R2-02 ${name}: Object.prototype.allowedHookedPools does not allowlist a hooked pool the caller did not allow`, async () => {
    const hooked: PoolKey = { currency0: key.currency0, currency1: key.currency1, fee: 0x800000, tickSpacing: 60, hooks: HOOK };
    // control: the same key with an OWN allowlist entry is built (so the rejection below is the allowlist, nothing else)
    const own = await run(stubClient(990n), hooked, { allowedHookedPools: [{ ...hooked }] });
    assert.equal(decodePlan(own.plan.data).swap.poolKey.hooks, HOOK);
    const proto = Object.prototype as Record<string, unknown>;
    assert.equal(Object.hasOwn(proto, 'allowedHookedPools'), false, 'test starts unpolluted');
    proto['allowedHookedPools'] = [{ ...hooked }];
    const seen = { quotes: 0 };
    try {
      assert.deepEqual(({} as Record<string, unknown>)['allowedHookedPools'], [hooked], 'pollution is active');
      await assert.rejects(run(stubClient(990n, () => seen.quotes++), hooked), (e: unknown) =>
        e instanceof Error && (e as { code?: string }).code === 'UNSUPPORTED_OPERATION');
      assert.equal(seen.quotes, 0, 'the quoter is never asked for an un-allowlisted hooked pool');
    } finally {
      delete proto['allowedHookedPools'];
    }
    assert.equal(Object.hasOwn(proto, 'allowedHookedPools'), false, 'pollution removed');
  });
}
