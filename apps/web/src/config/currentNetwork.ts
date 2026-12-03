import { resolveNetwork } from './network.ts';

/** The network this build is for, read once from VITE_LIQSENTRY_NETWORK (fixed at build time; the local devstack when unset). */
export const NETWORK = resolveNetwork(import.meta.env);
/** true for the hosted Sepolia build (free API server that sleeps, see features/activity/model.ts) */
export const HOSTED = NETWORK.name === 'sepolia';
