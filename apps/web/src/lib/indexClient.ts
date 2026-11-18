import type { PublicClient } from 'viem';
import type { IndexClient } from '../../../../packages/sdk/src/index.ts';

/**
 * The app's PublicClient is the SDK's IndexClient (ReadClient + getLogs/getBlockNumber); only viem's
 * chain generics differ. This is the single place that narrows it, with a runtime check of the
 * methods the SDK needs beyond ReadClient.
 */
export function asIndexClient(client: PublicClient): IndexClient {
  if (typeof client.getLogs !== 'function' || typeof client.getBlockNumber !== 'function') {
    throw new Error('public client lacks getLogs/getBlockNumber');
  }
  return client as unknown as IndexClient;
}
