/**
 * P6 G6 Security Lab: the ONLY place in lab/ that sends a transaction (test/unit/no-signing.test.ts enforces that).
 * It refuses, before any RPC call, a node that is not on loopback over plain http, and refuses a chain id other than
 * 31337. The accounts are the node-unlocked dev accounts of the Anvil that the Lab itself started: no key is read,
 * stored or passed here.
 */
import type { Address, Hex } from 'viem';

export const LAB_CHAIN_ID = 31337;
export const DEFAULT_GAS = 1_500_000n; // fixed, so a reverting swap is still MINED (no gas estimation that would throw)
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export type SendClient = { getChainId(): Promise<number>; waitForTransactionReceipt(a: { hash: Hex }): Promise<{ status: 'success' | 'reverted'; blockNumber: bigint; transactionHash: Hex; gasUsed: bigint }> };
export type SendWallet = { sendTransaction(a: { account: Address; to: Address; data: Hex; value?: bigint; gas?: bigint }): Promise<Hex> };
export type SendDeps = { rpc: string; client: SendClient; wallet: SendWallet };
export type Tx = { from: Address; to: Address; data: Hex; value?: bigint; gas?: bigint };
export type Sent = { status: 'success' | 'reverted'; block: number; hash: Hex; gasUsed: bigint };

function assertLoopback(rpc: string): void {
  let u: URL;
  try {
    u = new URL(rpc);
  } catch {
    throw new Error('Lab refuses to send: rpc url is not a valid url');
  }
  if (u.protocol !== 'http:' || !LOOPBACK.has(u.hostname)) throw new Error(`Lab refuses to send: ${u.hostname} is not a loopback node over http`);
}

export async function sendFrom(deps: SendDeps, tx: Tx): Promise<Sent> {
  assertLoopback(deps.rpc);
  const id = await deps.client.getChainId();
  if (id !== LAB_CHAIN_ID) throw new Error(`Lab refuses to send: chain id ${id}, only ${LAB_CHAIN_ID} (Anvil) is allowed`);
  const hash = await deps.wallet.sendTransaction({
    account: tx.from, to: tx.to, data: tx.data, gas: tx.gas ?? DEFAULT_GAS, ...(tx.value === undefined ? {} : { value: tx.value }),
  });
  const r = await deps.client.waitForTransactionReceipt({ hash });
  return { status: r.status, block: Number(r.blockNumber), hash: r.transactionHash, gasUsed: r.gasUsed };
}
