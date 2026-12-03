/**
 * P7-3b part C (C2): offline tests for scripts/evidence_lib.ts and the pure parts of the evidence tools.
 *
 *   node --test scripts/evidence_tools.test.ts
 *
 * Self-review, not an independent review. No node, no RPC, no key. 32-byte values are COMPUTED (keccak of a label):
 * the file holds no hash literal. `die` is exercised by replacing process.exit with a throw.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  EXIT, REPO, Report, classifySimulation, decodeRevertChain, deviationBps, hookErrorSignatures, improvingTokenIn, isLoopbackUrl, parseFlags,
  quoterWrapperSignatures, ratioToP18, resolveRpc, revertAbi, scrub, shortHash, sourceAddress, validateManifest, viem,
} from './evidence_lib.ts';
import { meetsExpectation, parseExpect } from './evidence_blocked_swap.ts';
import { defaultAmountIn } from './evidence_swap.ts';
import { maxWithSlippage, minWithSlippage } from './evidence_lp.ts';

/** Runs fn with process.exit replaced by a throw; returns the exit code it asked for (or null when it did not exit). */
function exitCodeOf(fn: () => unknown): number | null {
  const realExit = process.exit;
  const realWrite = process.stderr.write.bind(process.stderr);
  let code: number | null = null;
  (process as any).exit = (c: number) => {
    code = c;
    throw new Error('__exit__');
  };
  (process.stderr as any).write = () => true;
  try {
    fn();
  } catch (e: any) {
    if (e?.message !== '__exit__') throw e;
  } finally {
    (process as any).exit = realExit;
    (process.stderr as any).write = realWrite;
  }
  return code;
}

const A = (n: number): string => viem.getAddress(`0x${n.toString(16).padStart(40, '0')}`);
const HOOK = A(0xa1);
const OTHER = A(0xb2);
const word = (label: string): string => viem.keccak256(viem.toHex(label)); // a 32-byte value, computed at run time

// ------------------------------------------------------------------------------------------ scrub / shortHash
test('scrub removes URLs and shortens any 32-byte hex, keeps addresses and plain text', () => {
  const h = word('tx-1');
  assert.equal(scrub('rpc http://127.0.0.1:8845/path?key=abc'), 'rpc <url>');
  assert.equal(scrub('node wss://example.invalid/v2/secret'), 'node <url>');
  assert.equal(scrub(`tx ${h} done`), `tx ${h.slice(0, 10)}… done`);
  assert.equal(scrub(`raw ${h.slice(2)} done`), `raw ${h.slice(2, 10)}… done`);
  assert.equal(scrub(`addr ${HOOK}`), `addr ${HOOK}`);
  assert.equal(scrub('nothing to hide'), 'nothing to hide');
  assert.ok(!scrub(`a ${h} b https://x.invalid/k ${word('tx-2')}`).includes(h.slice(10)));
});
test('shortHash never returns the whole hash', () => {
  const h = word('tx-3');
  assert.equal(shortHash(h).length, 11);
  assert.ok(!shortHash(h).includes(h.slice(12)));
});

// ------------------------------------------------------------------------------------------ flags / rpc
test('parseFlags: unknown option, a key option and a missing value are usage errors (exit 2); known options parse', () => {
  const spec = { manifest: { type: 'string' }, json: { type: 'boolean' } } as const;
  const parsed = parseFlags(['--manifest', 'm.json', '--json', 'check'], spec as any);
  assert.deepEqual({ ...parsed.values }, { manifest: 'm.json', json: true });
  assert.deepEqual(parsed.positionals, ['check']);
  assert.equal(exitCodeOf(() => parseFlags(['--private-key', 'x'], spec as any)), EXIT.USAGE);
  assert.equal(exitCodeOf(() => parseFlags(['--nope'], spec as any)), EXIT.USAGE);
  assert.equal(exitCodeOf(() => parseFlags(['--manifest'], spec as any)), EXIT.USAGE);
});
test('isLoopbackUrl / resolveRpc: --rpc-url must be loopback; env unset is NOT RUN (3); env URL is accepted but flagged non-loopback', () => {
  assert.ok(isLoopbackUrl('http://127.0.0.1:8845'));
  assert.ok(isLoopbackUrl('http://localhost:8545'));
  assert.ok(!isLoopbackUrl('https://sepolia.example.invalid/v2/k'));
  assert.ok(!isLoopbackUrl('not a url'));
  assert.deepEqual(resolveRpc('http://127.0.0.1:8845', {}), { url: 'http://127.0.0.1:8845', loopback: true });
  assert.equal(exitCodeOf(() => resolveRpc('https://sepolia.example.invalid/v2/k', {})), EXIT.USAGE);
  assert.equal(exitCodeOf(() => resolveRpc(undefined, {})), EXIT.NOT_RUN);
  assert.equal(exitCodeOf(() => resolveRpc(undefined, { LIQSENTRY_SEPOLIA_RPC_URL: '' })), EXIT.NOT_RUN);
  const r = resolveRpc(undefined, { LIQSENTRY_SEPOLIA_RPC_URL: 'https://sepolia.example.invalid/v2/k' });
  assert.equal(r.loopback, false);
  assert.equal(resolveRpc(undefined, { LIQSENTRY_SEPOLIA_RPC_URL: 'http://127.0.0.1:1' }).loopback, true);
});

// ------------------------------------------------------------------------------------------ manifest / sources
function manifest(over: Record<string, unknown> = {}): any {
  const weth = A(0x11);
  const usdc = A(0x22);
  const base = {
    schema: 'liqsentry-p7-deploy-manifest/1',
    stage: 'C',
    chainId: 11155111,
    sender: A(0x33),
    contracts: { mockWeth: weth, mockUsdc: usdc, adapter: A(0x44), hook: HOOK },
    uniswap: { poolManager: A(0x55), positionManager: A(0x66), permit2: A(0x77) },
    parameters: { maxAge: 7200, maxDeviationBps: 200, tickSpacing: 60 },
    pool: { poolId: word('pool'), currency0: usdc, currency1: weth, wethIsCurrency0: false, tokenId: 7 },
  };
  return { ...base, ...over };
}
test('validateManifest accepts a consistent stage-C manifest (both token orders)', () => {
  assert.doesNotThrow(() => validateManifest(manifest()));
  const m = manifest();
  const flipped = manifest({ pool: { ...m.pool, currency0: m.contracts.mockWeth, currency1: m.contracts.mockUsdc, wethIsCurrency0: true } });
  assert.doesNotThrow(() => validateManifest(flipped));
});
test('validateManifest rejects: wrong schema, stage A/B, currencies that contradict wethIsCurrency0, missing tokenId, bad address (exit 4)', () => {
  const m = manifest();
  assert.equal(exitCodeOf(() => validateManifest(manifest({ schema: 'other/1' }))), EXIT.CHAIN);
  assert.equal(exitCodeOf(() => validateManifest(manifest({ stage: 'B' }))), EXIT.CHAIN);
  assert.equal(exitCodeOf(() => validateManifest(manifest({ pool: { ...m.pool, wethIsCurrency0: true } }))), EXIT.CHAIN);
  assert.equal(exitCodeOf(() => validateManifest(manifest({ pool: { ...m.pool, tokenId: undefined } }))), EXIT.CHAIN);
  assert.equal(exitCodeOf(() => validateManifest(manifest({ contracts: { ...m.contracts, hook: '0x12' } }))), EXIT.CHAIN);
  assert.equal(exitCodeOf(() => validateManifest(null)), EXIT.CHAIN);
});
test('sourceAddress needs exactly one row of the sources table; the real file resolves its three labels', () => {
  const row = (label: string, a: string) => `| ${label} | \`${a}\` | note |`;
  const md = [row('Alpha', A(1)), row('Beta', A(2)), row('Beta', A(3))].join('\n');
  assert.equal(sourceAddress(md, 'Alpha'), A(1));
  assert.equal(exitCodeOf(() => sourceAddress(md, 'Beta')), EXIT.CHAIN); // two rows
  assert.equal(exitCodeOf(() => sourceAddress(md, 'Gamma')), EXIT.CHAIN); // none
  const real = readFileSync(join(REPO, 'docs/deploy/sepolia-sources.md'), 'utf8');
  for (const label of ['Universal Router 2.1.2', 'Quoter (V4Quoter)', 'StateView']) assert.ok(viem.isAddress(sourceAddress(real, label)), label);
});

// ------------------------------------------------------------------------------------------ price helpers
test('deviationBps is the ceiling of |p-o|*10000/o, and the direction that improves it', () => {
  const o = 2000n * 10n ** 18n;
  assert.equal(deviationBps(o, o), 0n);
  assert.equal(deviationBps(o + o / 50n, o), 200n); // exactly 2 %
  assert.equal(deviationBps(o + o / 50n + 1n, o), 201n); // one wei more rounds UP (ceil)
  assert.equal(deviationBps(o - o / 50n, o), 200n);
  assert.throws(() => deviationBps(1n, 0n));
  assert.equal(improvingTokenIn(o + 1n, o), 'weth'); // pool above oracle: selling WETH pushes the price down
  assert.equal(improvingTokenIn(o - 1n, o), 'usdc');
  assert.equal(improvingTokenIn(o, o), null);
  assert.equal(ratioToP18({ numerator: 3n, denominator: 2n }), 15n * 10n ** 17n);
});
test('defaultAmountIn sizes a notional in token units (usdc: 6 decimals, weth: 18) from the oracle price', () => {
  const ctx: any = { weth: A(0x11), usdc: A(0x22), decimals: { [A(0x11)]: 18, [A(0x22)]: 6 } };
  assert.equal(defaultAmountIn(ctx, ctx.usdc, null, 10n), 10_000_000n);
  assert.equal(defaultAmountIn(ctx, ctx.weth, 2000n * 10n ** 18n, 10n), 5n * 10n ** 15n); // 10 USD at 2000 USD/WETH = 0.005 WETH
  assert.equal(exitCodeOf(() => defaultAmountIn(ctx, ctx.weth, null, 10n)), EXIT.USAGE);
});

// ------------------------------------------------------------------------------------------ revert decoding (synthetic revert data)
const abi = revertAbi();
const enc = (errorName: string, args: unknown[]): string => viem.encodeErrorResult({ abi, errorName, args });
/** What the router returns when the hook reverts inside beforeSwap: ExecutionFailed > WrappedError(hook, beforeSwap, reason). */
function routerRevert(target: string, reason: string): string {
  const wrapped = enc('WrappedError', [target, '0x575e24b4', reason, '0x']);
  return enc('ExecutionFailed', [0n, wrapped]);
}
const blockedReason = (p: bigint, o: bigint) => enc('WorseningSwapBlocked', [p, o]);
const sim = (data: string) => ({ ok: false, cause: { data } });

test('hook errors are read from the Solidity files and include the guard error', () => {
  const sigs = hookErrorSignatures();
  assert.ok(sigs.includes('error WorseningSwapBlocked(uint256 poolPrice18, uint256 oraclePrice18)'), 'WorseningSwapBlocked is parsed');
  assert.ok(sigs.length >= 15, `parsed ${sigs.length} signatures`);
  assert.deepEqual(quoterWrapperSignatures(), ['error UnexpectedRevertBytes(bytes revertData)']);
});
test('classify: a hook revert WorseningSwapBlocked through ExecutionFailed > WrappedError(hook) is BLOCKED_WORSENING, selector recorded', () => {
  const c = classifySimulation(sim(routerRevert(HOOK, blockedReason(1500n, 2000n))), HOOK);
  assert.equal(c.verdict, 'BLOCKED_WORSENING');
  assert.equal(c.viaHook, true);
  assert.equal(c.leaf?.name, 'WorseningSwapBlocked');
  assert.equal(c.leaf?.selector, viem.toFunctionSelector('WorseningSwapBlocked(uint256,uint256)'));
  assert.deepEqual(c.leaf?.args, [1500n, 2000n]);
});
test('classify: the V4Quoter wrapper UnexpectedRevertBytes is unwrapped to the same verdict', () => {
  const inner = viem.decodeErrorResult({ abi, data: routerRevert(HOOK, blockedReason(1n, 2n)) }).args[1] as string; // the WrappedError bytes
  const c = classifySimulation(sim(enc('UnexpectedRevertBytes', [inner])), HOOK);
  assert.equal(c.verdict, 'BLOCKED_WORSENING');
  assert.match(c.chain, /^UnexpectedRevertBytes\(.*\) > WrappedError\(.*\) > WorseningSwapBlocked\(1,2\)$/);
});
test('classify RED: the same leaf error from a target that is NOT the pool hook must never be reported as a guard block', () => {
  const c = classifySimulation(sim(routerRevert(OTHER, blockedReason(1500n, 2000n))), HOOK);
  assert.notEqual(c.verdict, 'BLOCKED_WORSENING');
  assert.equal(c.verdict, 'FAILED_AFTER_HOOK');
  // a bare leaf without any wrapping is not a hook revert either
  assert.notEqual(classifySimulation(sim(blockedReason(1500n, 2000n)), HOOK).verdict, 'BLOCKED_WORSENING');
});
test('classify: other hook errors, failures after the hook, success, no data, unknown selector', () => {
  const stale = routerRevert(HOOK, enc('StaleOraclePrice', [1n, 9000n, 7200n]));
  assert.equal(classifySimulation(sim(stale), HOOK).verdict, 'HOOK_REJECTED_OTHER');
  const after = enc('InsufficientAllowance', [0n]); // what the router reports when Permit2 has no allowance: the hook already passed
  assert.equal(classifySimulation(sim(after), HOOK).verdict, 'FAILED_AFTER_HOOK');
  const afterWrapped = enc('ExecutionFailed', [0n, enc('WrappedError', [OTHER, '0x12345678', after, '0x'])]);
  assert.equal(classifySimulation(sim(afterWrapped), HOOK).verdict, 'FAILED_AFTER_HOOK');
  const emptyReason = enc('ExecutionFailed', [0n, enc('WrappedError', [OTHER, '0x12345678', '0x', '0x'])]);
  assert.equal(classifySimulation(sim(emptyReason), HOOK).verdict, 'UNDECODED', 'an empty reason is never promoted to a verdict');
  assert.equal(classifySimulation({ ok: true }, HOOK).verdict, 'ALLOWED');
  assert.equal(classifySimulation({ ok: false, cause: new Error('boom') }, HOOK).verdict, 'UNDECODED');
  assert.equal(classifySimulation(sim('0xdeadbeef'), HOOK).verdict, 'UNDECODED');
  assert.equal(decodeRevertChain(routerRevert(HOOK, blockedReason(1n, 2n))).wrappedTargets.at(-1), HOOK);
});
test('classify: viem-style nested cause is found (cause.cause.data)', () => {
  const data = routerRevert(HOOK, blockedReason(5n, 9n));
  assert.equal(classifySimulation({ ok: false, cause: { cause: { cause: { data } } } }, HOOK).verdict, 'BLOCKED_WORSENING');
});

// ------------------------------------------------------------------------------------------ --expect
test('parseExpect / meetsExpectation', () => {
  assert.deepEqual(parseExpect('weth-in=blocked,usdc-in=allowed'), { 'weth-in': 'blocked', 'usdc-in': 'allowed' });
  assert.equal(exitCodeOf(() => parseExpect('weth-in=maybe')), EXIT.USAGE);
  assert.equal(exitCodeOf(() => parseExpect('dai-in=blocked')), EXIT.USAGE);
  const blocked = classifySimulation(sim(routerRevert(HOOK, blockedReason(1n, 2n))), HOOK);
  const later = classifySimulation(sim(enc('InsufficientAllowance', [0n])), HOOK);
  const ok = classifySimulation({ ok: true }, HOOK);
  assert.ok(meetsExpectation(blocked, 'blocked') && !meetsExpectation(blocked, 'allowed'));
  assert.ok(meetsExpectation(ok, 'allowed') && !meetsExpectation(ok, 'blocked'));
  assert.ok(meetsExpectation(later, 'allowed') && !meetsExpectation(later, 'blocked'), 'a failure after the hook is "not blocked by the guard"');
  assert.ok(meetsExpectation(blocked, 'any') && meetsExpectation(ok, 'any'));
});

// ------------------------------------------------------------------------------------------ report
test('Report: table has one line per row + SUMMARY + FAILED_IDS; JSON keeps the schema, turns bigint into strings, scrubs URLs and hashes', () => {
  const r = new Report('demo');
  const h = word('tx-4');
  r.pass('A01', 'first', 'ok');
  r.fail('A02', 'second', `see https://x.invalid/k and ${h}`);
  r.info('A03', 'third');
  r.notRun('A04', 'fourth', 'not now');
  assert.equal(r.expect('A05', 'fifth', 1n === 1n), true);
  r.data.big = 123456789012345678901234567890n;
  const table = r.render(false).split('\n');
  assert.equal(table.length, 5 + 2);
  assert.match(table[5]!, /^SUMMARY tool=demo pass=2 fail=1 info=1 notrun=1$/);
  assert.equal(table[6], 'FAILED_IDS=A02');
  assert.ok(!r.render(false).includes('x.invalid') && !r.render(false).includes(h.slice(10)));
  const j = JSON.parse(r.render(true, { chainId: 1 }));
  assert.equal(j.schema, 'liqsentry-p7-evidence/1');
  assert.equal(j.tool, 'demo');
  assert.deepEqual(j.summary, { pass: 2, fail: 1, info: 1, notRun: 1 });
  assert.deepEqual(j.failedIds, ['A02']);
  assert.equal(j.data.big, '123456789012345678901234567890');
  assert.ok(!JSON.stringify(j).includes('x.invalid'));
});

// ------------------------------------------------------------------------------------------ LP slippage helpers
test('LP slippage: the maximum to pay rounds UP, the minimum to receive rounds DOWN, zero stays zero, bounds are not crossed', () => {
  assert.equal(maxWithSlippage(0n, 100n), 0n);
  assert.equal(minWithSlippage(0n, 100n), 0n);
  assert.equal(maxWithSlippage(10000n, 100n), 10100n);
  assert.equal(minWithSlippage(10000n, 100n), 9900n);
  // 1 raw unit with 1 % slippage: the maximum is 2 (never 1: it would leave no room), the minimum is 0
  assert.equal(maxWithSlippage(1n, 100n), 2n);
  assert.equal(minWithSlippage(1n, 100n), 0n);
  // 333 * 1.01 = 336.33 -> 337 ; 333 * 0.99 = 329.67 -> 329
  assert.equal(maxWithSlippage(333n, 100n), 337n);
  assert.equal(minWithSlippage(333n, 100n), 329n);
  for (const x of [1n, 7n, 999n, 10n ** 18n + 1n, 10n ** 30n + 12345n]) {
    for (const bps of [0n, 1n, 50n, 100n, 500n]) {
      assert.ok(maxWithSlippage(x, bps) >= x, `max >= x for ${x}/${bps}`);
      assert.ok(minWithSlippage(x, bps) <= x, `min <= x for ${x}/${bps}`);
    }
  }
  assert.equal(maxWithSlippage(10n ** 30n, 0n), 10n ** 30n);
  assert.equal(minWithSlippage(10n ** 30n, 0n), 10n ** 30n);
});
