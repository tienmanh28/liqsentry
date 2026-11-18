import type { TransactionPlan } from '../../../../../packages/sdk/src/index.ts';

export type Plans = { approvals: readonly TransactionPlan[]; main: TransactionPlan };

/** Runs one LP operation: the plan is built inside `build` at click time, never from display state. */
/** Resolves true only when the transaction was confirmed (rejected / failed / thrown = false). */
export type Act = (label: string, build: () => Promise<Plans>) => Promise<boolean>;
