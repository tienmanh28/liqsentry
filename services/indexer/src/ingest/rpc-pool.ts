/**
 * The nodes one worker may read from, ONE AT A TIME (P7-E1). A pass gets a single node from its first call to its last and the pool
 * moves on only BETWEEN passes, so nothing inside a pass ever mixes the answers of two nodes. Every pass starts with verifyChain
 * (chain id, hash of the deployment block, contract code) and checks headers, logs and receipts against each other and against the stored
 * tip, so a node the pool moved to is held to exactly the same checks as the first one: a switch loosens nothing.
 *
 * When to move on: the pass ended DEGRADED (rate limit, outage, missing or contradictory answers, a node behind) or BLOCKED_CONFIG (for
 * example a node that pruned the deployment block). Not when our own database moved under us (cas_lost), not on LOCK_HELD and not on
 * RESYNC_REQUIRED: another node changes nothing there. The pool stays on the node it moved to until that one fails too.
 */
import type { RpcClient } from './rpc.ts';
import type { RunResult } from './worker.ts';

export type RpcSwitch = { from: number; to: number };

export class RpcPool {
  private readonly clients: readonly RpcClient[];
  private at = 0;

  constructor(clients: readonly RpcClient[]) {
    if (clients.length === 0) throw new Error('RpcPool: at least one client expected');
    this.clients = clients;
  }

  get size(): number {
    return this.clients.length;
  }

  get current(): RpcClient {
    return this.clients[this.at] as RpcClient;
  }

  /** Call with the result of each pass; the switch it caused, or undefined. Positions only: a url is never logged. */
  after(r: Pick<RunResult, 'status' | 'errorClass'>): RpcSwitch | undefined {
    const nodeIsSuspect = (r.status === 'DEGRADED' && r.errorClass !== 'cas_lost') || r.status === 'BLOCKED_CONFIG';
    if (!nodeIsSuspect || this.clients.length < 2) return undefined;
    const from = this.at;
    this.at = (from + 1) % this.clients.length;
    return { from, to: this.at };
  }
}
