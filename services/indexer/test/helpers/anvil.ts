/**
 * Bare local Anvil for indexer spikes: OWN process on a free loopback port, chain 31337,
 * node-unlocked dev accounts (no key is read or stored). Only the node started here is stopped.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { createPublicClient, http, type Address, type Hex, type PublicClient } from 'viem';
import { foundry } from 'viem/chains';
import type { Header } from '../../src/sync/chain-link.ts';

export type BareNode = { rpc: string; proc: ChildProcess; client: PublicClient; accounts: Address[]; stop: () => void };

export async function freePort(from: number): Promise<number> {
  for (let p = from; p < from + 200; p++) {
    const ok = await new Promise<boolean>((res) => {
      const s = createServer();
      s.once('error', () => res(false));
      s.listen(p, '127.0.0.1', () => s.close(() => res(true)));
    });
    if (ok) return p;
  }
  throw new Error('no free loopback port');
}

export async function startBareAnvil(fromPort: number): Promise<BareNode> {
  const port = await freePort(fromPort);
  const rpc = `http://127.0.0.1:${port}`;
  const proc = spawn('anvil', ['--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--silent', '--max-persisted-states', '0'], { stdio: 'ignore' });
  const client = createPublicClient({ chain: foundry, transport: http(rpc) });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await client.getChainId()) === 31337) break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const accounts = (await client.request({ method: 'eth_accounts' } as never)) as Address[];
  return { rpc, proc, client, accounts, stop: () => proc.kill() };
}

/** Untyped JSON-RPC call (anvil_ / evm_ methods are not in viem's public schema). */
export async function rpc<T>(node: BareNode, method: string, params: unknown[] = []): Promise<T> {
  return (await node.client.request({ method, params } as never)) as T;
}

export async function headerAt(node: BareNode, n: bigint): Promise<Header | undefined> {
  const b = await rpc<{ number: Hex; hash: Hex; parentHash: Hex } | null>(node, 'eth_getBlockByNumber', [`0x${n.toString(16)}`, false]);
  return b === null ? undefined : { number: BigInt(b.number), hash: b.hash, parentHash: b.parentHash };
}

export async function headNumber(node: BareNode): Promise<bigint> {
  return BigInt(await rpc<Hex>(node, 'eth_blockNumber'));
}

/** One mined block containing a plain value transfer (automine), so its content is unique. */
export async function mineTransfer(node: BareNode, value: bigint, to: Address): Promise<Hex> {
  const from = node.accounts[0] as Address;
  const hash = await rpc<Hex>(node, 'eth_sendTransaction', [{ from, to, value: `0x${value.toString(16)}` }]);
  const r = await node.client.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error('transfer reverted');
  return hash;
}
