/**
 * Shared local-Anvil harness for SDK integration tests: starts an OWN node on a free loopback
 * port, deploys the OFFICIAL stack with script/local/P302LocalLp.s.sol (and optionally the WP-2
 * quoter/second-pool add-on), and plays the wallet with node-unlocked dev accounts. No private
 * key is read or stored; only chain 31337. Suites must run serially (--test-concurrency=1).
 * FB-2 item 8: forge writes each script's <script>/31337/run-latest.json into a temporary directory
 * owned by the node (FOUNDRY_BROADCAST), never into the repo's broadcast/; it is removed when the
 * node's Anvil process exits. Read it with broadcastFile(node, '<Script>.s.sol').
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { createPublicClient, createWalletClient, getAddress, http, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { foundry } from 'viem/chains';
import { defineDeployment, simulatePlan, type Deployment, type TransactionPlan } from '../src/index.ts';

export const ROOT = join(import.meta.dirname, '..', '..', '..');

export type Receipt = { label: string; hash: Hex; block: bigint; status: string; gasUsed: bigint };

export type Node = {
  rpc: string;
  anvil: ChildProcess;
  client: PublicClient;
  wallet: WalletClient;
  accounts: { deployer: Address; alice: Address; bob: Address; trader: Address; mallory: Address };
  receipts: Receipt[];
  /** temporary forge broadcast directory of THIS node (absolute, outside the repo) */
  broadcastDir: string;
};

async function freePort(from: number): Promise<number> {
  for (let p = from; p < from + 100; p++) {
    const ok = await new Promise<boolean>((res) => {
      const s = createServer();
      s.once('error', () => res(false));
      s.listen(p, '127.0.0.1', () => s.close(() => res(true)));
    });
    if (ok) return p;
  }
  throw new Error('no free loopback port');
}

export async function startNode(fromPort: number): Promise<Node> {
  const port = await freePort(fromPort);
  const rpc = `http://127.0.0.1:${port}`;
  const broadcastDir = mkdtempSync(join(tmpdir(), 'liqsentry-broadcast-'));
  const anvil = spawn('anvil', ['--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--silent', '--max-persisted-states', '0'], { stdio: 'ignore' });
  // Every teardown path stops the node by killing Anvil, so the broadcast directory goes with it.
  anvil.once('exit', () => rmSync(broadcastDir, { recursive: true, force: true }));
  const client = createPublicClient({ chain: foundry, transport: http(rpc) });
  for (let i = 0; i < 100; i++) {
    try {
      await client.getChainId();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const wallet = createWalletClient({ chain: foundry, transport: http(rpc) });
  const [deployer, alice, bob, trader, mallory] = (await wallet.getAddresses()).map((a) => getAddress(a)) as [
    Address, Address, Address, Address, Address,
  ];
  return { rpc, anvil, client, wallet, accounts: { deployer, alice, bob, trader, mallory }, receipts: [], broadcastDir };
}

function forgeScript(node: Node, script: string, env: Record<string, string>): void {
  execFileSync('forge', ['script', script, '--rpc-url', node.rpc, '--broadcast', '--unlocked', '--sender', node.accounts.deployer, '--slow'], {
    cwd: ROOT,
    stdio: 'pipe',
    env: { ...process.env, ...env, FOUNDRY_BROADCAST: node.broadcastDir },
  });
}

/** run-latest.json of a script this node ran (chain 31337), from the node's own broadcast directory. */
export function broadcastFile(node: Node, scriptFile: string): string {
  return join(node.broadcastDir, scriptFile, '31337', 'run-latest.json');
}

export type Stack = { deployment: Deployment; weth: Address; usdc: Address; descriptor: Address };

/** P3-02 setup: official PoolManager/StateView/WETH/MockUSDC/Permit2/Descriptor/PosM/Router, pool, LP approvals. */
export function deployStack(node: Node): Stack {
  const a = node.accounts;
  forgeScript(node, 'script/local/P302LocalLp.s.sol:P302LocalLp', {
    P302_DEPLOYER: a.deployer,
    P302_ALICE: a.alice,
    P302_BOB: a.bob,
    P302_TRADER: a.trader,
    P302_MALLORY: a.mallory,
  });
  const bc = JSON.parse(readFileSync(broadcastFile(node, 'P302LocalLp.s.sol'), 'utf8')) as {
    transactions: { contractAddress: string | null }[];
  };
  const c = bc.transactions.slice(0, 9).map((t) => getAddress(t.contractAddress as string));
  const [manager, stateView, weth, usdc, permit2, descriptor, positionManager, , universalRouter] = c as [
    Address, Address, Address, Address, Address, Address, Address, Address, Address,
  ];
  return {
    deployment: defineDeployment({ chainId: 31337, poolManager: manager, positionManager, permit2, universalRouter, stateView }),
    weth,
    usdc,
    descriptor,
  };
}

/** WP-2 add-on: official V4Quoter + MockUSDC-B on the other side of WETH + initialized second pool. */
export function deployQuoterAddOn(node: Node, s: Stack): { quoter: Address; usdcB: Address } {
  const a = node.accounts;
  forgeScript(node, 'script/local/WP2LocalQuoter.s.sol:WP2LocalQuoter', {
    WP2_DEPLOYER: a.deployer,
    WP2_MANAGER: s.deployment.poolManager,
    WP2_WETH: s.weth,
    WP2_USDC_A: s.usdc,
    WP2_ALICE: a.alice,
    WP2_BOB: a.bob,
    WP2_TRADER: a.trader,
  });
  const bc = JSON.parse(readFileSync(broadcastFile(node, 'WP2LocalQuoter.s.sol'), 'utf8')) as {
    returns: Record<string, { value: string }>;
  };
  return { quoter: getAddress(bc.returns['quoter']?.value as string), usdcB: getAddress(bc.returns['usdcB']?.value as string) };
}

/** Wallet role: SDK simulation must pass, then eth_sendTransaction from the plan's signer. */
export async function execute(node: Node, plan: TransactionPlan, label: string) {
  const sim = await simulatePlan(node.client, plan, { estimateGas: true });
  assert.ok(sim.ok, `${label}: simulation failed ${sim.ok ? '' : `${sim.code} ${sim.revert?.name}`}`);
  const hash = await node.wallet.sendTransaction({ account: plan.from, to: plan.to, data: plan.data, value: plan.value, chain: foundry });
  const r = await node.client.waitForTransactionReceipt({ hash });
  node.receipts.push({ label, hash, block: r.blockNumber, status: r.status, gasUsed: r.gasUsed });
  assert.equal(r.status, 'success', label);
  assert.equal(getAddress(r.to as string), plan.to, `${label}: receipt target`);
  return r;
}

/** Raw wallet action that is not an SDK plan (e.g. an NFT transfer). */
export async function walletCall(node: Node, label: string, send: () => Promise<Hex>) {
  const hash = await send();
  const r = await node.client.waitForTransactionReceipt({ hash });
  node.receipts.push({ label, hash, block: r.blockNumber, status: r.status, gasUsed: r.gasUsed });
  assert.equal(r.status, 'success', label);
  return r;
}

export function receiptsSummary(node: Node) {
  const ok = node.receipts.filter((r) => r.status === 'success').length;
  return {
    mined: node.receipts.length,
    success: ok,
    reverted: node.receipts.length - ok,
    receipts: node.receipts.map((r) => ({ ...r, block: r.block.toString(), gasUsed: r.gasUsed.toString() })),
  };
}
