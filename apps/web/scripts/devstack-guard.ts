/**
 * Devstack add-on (P5 Phase 2, Gate 1; Anvil 31337 only): ONE TradeGuard pool next to the unhooked
 * pools. Mirrors script/local/P4TradeGuardLocal.s.sol against the devstack's own PoolManager:
 *   1. MockPriceOracleAdapter(WETH, mUSDC-A, 18 decimals, updater = dev deployer);
 *   2. LiqSentryHook at a CREATE2 address mined here (TS port of HookMiner.find: low 14 bits exactly
 *      0x0080, no code yet), sent as salt‖initcode to Anvil's CREATE2 deployer 0x4e59…956C;
 *   3. oracle round = the canonical price of the init sqrtP (deviation ≈ 0), updatedAt = block time;
 *   4. initialize + first liquidity in ONE transaction: PositionManager.multicall([initializePool,
 *      modifyLiquidities]) — the modifyLiquidities part is the SDK's buildMintPosition with the
 *      hooked key in `allowedHookedPools` (Owner decision A). amountMax = exact principal at sqrtP.
 * Constants match P4: tickSpacing 60, maxAge 3600 s, M = 200 bps. The deployer funds and owns the seed
 * position. No key is read or stored: every transaction is sent from a node-unlocked dev account.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  concat,
  encodeDeployData,
  encodeFunctionData,
  getAddress,
  keccak256,
  numberToHex,
  parseAbi,
  type Abi,
  type Address,
  type Hex,
} from 'viem';
import { foundry } from 'viem/chains';
import {
  ALL_HOOK_MASK,
  DYNAMIC_FEE_FLAG,
  TRADEGUARD_HOOK_FLAGS,
  amountsForLiquidity,
  buildMintPosition,
  chainNow,
  planPermit2Approvals,
  readPermit2State,
  type Deployment,
  type PoolKey,
} from '../../../packages/sdk/src/index.ts';
import { ROOT, execute, walletCall, type Node } from '../../../packages/sdk/test/anvil-harness.ts';

export const CREATE2_DEPLOYER: Address = '0x4e59b44847b379578588920cA78FbF26c0B4956C';
export const GUARD_SPACING = 60;
export const GUARD_MAX_AGE = 3600n;
export const GUARD_MAX_DEV_BPS = 200n;
const SEED_L = 10n ** 15n; // a few WETH: small enough that a test swap visibly moves the price

const posmInitAbi = parseAbi([
  'function multicall(bytes[] data) payable returns (bytes[] results)',
  'function initializePool((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) key, uint160 sqrtPriceX96) payable returns (int24)',
]);
export const oracleAdminAbi = parseAbi(['function setRound(int256 answer, uint8 decimals, uint256 updatedAt)']);
const fundAbi = parseAbi(['function deposit() payable', 'function mint(address to, uint256 amount)']);

function artifact(name: string): { abi: Abi; bytecode: Hex } {
  const j = JSON.parse(readFileSync(join(ROOT, 'out', `${name}.sol`, `${name}.json`), 'utf8')) as { abi: Abi; bytecode: { object: Hex } };
  return { abi: j.abi, bytecode: j.bytecode.object };
}

/** Canonical oracle price (mUSDC-A per WETH, 18 decimals) for a pool price; devstack fixture only. */
export function price18FromSqrt(sqrtPriceX96: bigint, wethIs0: boolean): bigint {
  const q192 = 1n << 192n;
  const s2 = sqrtPriceX96 * sqrtPriceX96;
  return wethIs0 ? (s2 * 10n ** 30n) / q192 : (q192 * 10n ** 30n) / s2;
}

/** TS port of HookMiner.find: first salt whose CREATE2 address has EXACTLY the beforeSwap bit set. */
export async function mineHookSalt(node: Node, initCode: Hex): Promise<{ salt: Hex; address: Address }> {
  const codeHash = keccak256(initCode);
  for (let i = 0n; i < 160_000n; i++) {
    const salt = numberToHex(i, { size: 32 });
    const address = getAddress(`0x${keccak256(concat(['0xff', CREATE2_DEPLOYER, salt, codeHash])).slice(26)}`);
    if ((BigInt(address) & ALL_HOOK_MASK) !== TRADEGUARD_HOOK_FLAGS) continue;
    const code = await node.client.getCode({ address });
    if (code === undefined || code === '0x') return { salt, address };
  }
  throw new Error('devstack-guard: no hook salt found');
}

export type GuardPoolEntry = {
  name: string;
  poolKey: PoolKey;
  hook: Address;
  oracle: Address;
  maxDeviationBps: number;
  maxAgeSeconds: number;
};

/** Permit2 approvals so `owner` can pay `need` of each currency to the PositionManager. */
export async function approveForPosm(node: Node, d: Deployment, owner: Address, key: PoolKey, need: { amount0: bigint; amount1: bigint }, label: string) {
  for (const [token, amount] of [
    [key.currency0, need.amount0],
    [key.currency1, need.amount1],
  ] as const) {
    const state = await readPermit2State(node.client, d, { token, owner, spender: d.positionManager });
    for (const s of planPermit2Approvals({ deployment: d, state, required: amount, now: await chainNow(node.client) }).steps) {
      await execute(node, s, `seed approval ${label}`);
    }
  }
}

export async function deployGuardPool(
  node: Node,
  d: Deployment,
  p: { weth: Address; quote: Address; quoteSymbol: string; sqrtPriceX96: bigint; tick: number },
): Promise<GuardPoolEntry> {
  const deployer = node.accounts.deployer;
  // Gate 1 precondition (Owner 19/11/2026): the CREATE2 deployer must exist on THIS node.
  const proxy = await node.client.getCode({ address: CREATE2_DEPLOYER });
  if (proxy === undefined || proxy === '0x') throw new Error(`STOP: no CREATE2 deployer code at ${CREATE2_DEPLOYER}`);

  const oracleArt = artifact('MockPriceOracleAdapter');
  const oracleTx = await node.wallet.deployContract({ ...oracleArt, args: [p.weth, p.quote, 18, deployer], account: deployer, chain: foundry });
  const oracleRcpt = await node.client.waitForTransactionReceipt({ hash: oracleTx });
  if (oracleRcpt.status !== 'success' || oracleRcpt.contractAddress == null) throw new Error('devstack-guard: oracle deploy failed');
  const oracle = getAddress(oracleRcpt.contractAddress);
  node.receipts.push({ label: 'deploy MockPriceOracleAdapter', hash: oracleTx, block: oracleRcpt.blockNumber, status: oracleRcpt.status, gasUsed: oracleRcpt.gasUsed });

  const hookArt = artifact('LiqSentryHook');
  const initCode = encodeDeployData({
    ...hookArt,
    args: [d.poolManager, oracle, p.weth, p.quote, GUARD_SPACING, GUARD_MAX_AGE, GUARD_MAX_DEV_BPS],
  });
  const mined = await mineHookSalt(node, initCode);
  await walletCall(node, 'deploy LiqSentryHook (CREATE2)', () =>
    node.wallet.sendTransaction({ account: deployer, to: CREATE2_DEPLOYER, data: concat([mined.salt, initCode]), chain: foundry }),
  );
  const hookCode = await node.client.getCode({ address: mined.address });
  if (hookCode === undefined || hookCode === '0x') throw new Error('devstack-guard: hook not at the mined address');

  const wethIs0 = BigInt(p.weth) < BigInt(p.quote);
  const [currency0, currency1] = wethIs0 ? [p.weth, p.quote] : [p.quote, p.weth];
  const key: PoolKey = { currency0, currency1, fee: DYNAMIC_FEE_FLAG, tickSpacing: GUARD_SPACING, hooks: mined.address };
  const now = await chainNow(node.client);
  await walletCall(node, 'oracle setRound (deviation ~0)', () =>
    node.wallet.writeContract({
      address: oracle,
      abi: oracleAdminAbi,
      functionName: 'setRound',
      args: [price18FromSqrt(p.sqrtPriceX96, wethIs0), 18, now],
      account: deployer,
      chain: foundry,
    }),
  );

  // Atomic initialize + seed liquidity (P4 pattern): nobody can initialize this key at another price in between.
  const base = Math.floor(p.tick / GUARD_SPACING) * GUARD_SPACING;
  const r = { tickLower: base - 6000, tickUpper: base + 6000 };
  const need = amountsForLiquidity({ liquidity: SEED_L, sqrtPriceX96: p.sqrtPriceX96, ...r, roundUp: true });
  // Seeded by the DEPLOYER (wraps its own ETH, mints the test-only quote token), so the LP NFT of this
  // pool belongs to no test wallet: the trader/LP accounts keep exactly the positions they had before.
  const seeder = deployer;
  const [wethNeed, quoteNeed] = wethIs0 ? [need.amount0, need.amount1] : [need.amount1, need.amount0];
  await walletCall(node, 'deployer wraps ETH for the TradeGuard seed', () =>
    node.wallet.writeContract({ address: p.weth, abi: fundAbi, functionName: 'deposit', value: wethNeed, account: deployer, chain: foundry }),
  );
  await walletCall(node, `deployer mints ${p.quoteSymbol} for the TradeGuard seed`, () =>
    node.wallet.writeContract({ address: p.quote, abi: fundAbi, functionName: 'mint', args: [deployer, quoteNeed], account: deployer, chain: foundry }),
  );
  await approveForPosm(node, d, seeder, key, need, 'TradeGuard pool');
  const t = await chainNow(node.client);
  const mint = buildMintPosition({
    deployment: d,
    poolKey: key,
    ...r,
    liquidity: SEED_L,
    amount0Max: need.amount0,
    amount1Max: need.amount1,
    caller: seeder,
    deadline: t + 300n,
    now: t,
    allowedHookedPools: [key],
  });
  const init = encodeFunctionData({ abi: posmInitAbi, functionName: 'initializePool', args: [key, p.sqrtPriceX96] });
  const data = encodeFunctionData({ abi: posmInitAbi, functionName: 'multicall', args: [[init, mint.data]] });
  await execute(node, { ...mint, data }, 'init + seed TradeGuard pool (multicall)');

  return {
    name: `WETH / ${p.quoteSymbol} · TradeGuard`,
    poolKey: key,
    hook: mined.address,
    oracle,
    maxDeviationBps: Number(GUARD_MAX_DEV_BPS),
    maxAgeSeconds: Number(GUARD_MAX_AGE),
  };
}
