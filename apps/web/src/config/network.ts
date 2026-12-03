/**
 * Which network this BUILD of the web app is for (P7-5). The default is the local devstack (Anvil 31337, `/deployment.local.json`, written by
 * scripts/devstack.ts); `VITE_LIQSENTRY_NETWORK=sepolia` is the hosted build for the real Sepolia deployment (`/deployment.sepolia.json`, written at
 * build time by vite.config.ts from deployments/sepolia.json + the build environment). Any other value is a configuration error, never a silent
 * default: a hosted site that quietly fell back to the local file would show a broken page, and one that guessed a chain could talk to the wrong one.
 */
export const LOCAL_CHAIN_ID = 31337;
export const SEPOLIA_CHAIN_ID = 11155111;

export type NetworkName = 'local' | 'sepolia';
export type Network = { readonly name: NetworkName; readonly chainId: number; readonly runtimeFile: string; readonly chainName: string };

const NETWORKS: Readonly<Record<NetworkName, Network>> = {
  local: { name: 'local', chainId: LOCAL_CHAIN_ID, runtimeFile: '/deployment.local.json', chainName: 'Anvil (local)' },
  sepolia: { name: 'sepolia', chainId: SEPOLIA_CHAIN_ID, runtimeFile: '/deployment.sepolia.json', chainName: 'Sepolia' },
};

export function resolveNetwork(env: { VITE_LIQSENTRY_NETWORK?: string | undefined }): Network {
  const v = env.VITE_LIQSENTRY_NETWORK;
  if (v === undefined || v === '') return NETWORKS.local;
  if (v === 'local' || v === 'sepolia') return NETWORKS[v];
  throw new Error('VITE_LIQSENTRY_NETWORK must be local or sepolia');
}
