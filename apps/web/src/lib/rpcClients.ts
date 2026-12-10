import { createPublicClient, http, type Chain, type PublicClient } from 'viem';
import type { RuntimeConfig } from '../config/runtime.ts';
import { withTransientRetry } from './rpcRetry.ts';

/**
 * The app's read clients (P7-6c-1). `client` (cfg.rpcUrl) serves every read: deployment check, quotes, balances, receipts, positions.
 * `logsClient` (cfg.logsRpcUrl) serves ONLY the LP inventory scan (PositionEventIndex.sync: eth_getLogs over history); when both URLs are
 * the same it is the same client.
 * P7-6c-15 G4: both retry the transient "block not found" class only (lib/rpcRetry.ts).
 */
export function createRpcClients(cfg: RuntimeConfig, chain: Chain): { client: PublicClient; logsClient: PublicClient } {
  const client = createPublicClient({ chain, transport: withTransientRetry(http(cfg.rpcUrl)) }) as PublicClient;
  const logsClient = cfg.logsRpcUrl === cfg.rpcUrl ? client : (createPublicClient({ chain, transport: withTransientRetry(http(cfg.logsRpcUrl)) }) as PublicClient);
  return { client, logsClient };
}
