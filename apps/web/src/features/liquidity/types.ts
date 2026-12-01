import type { TransactionPlan } from '../../../../../packages/sdk/src/index.ts';

/** `riskAck`: the confirmed HIGH risk (R-10), passed through to the executor. */
export type Plans = { approvals: readonly TransactionPlan[]; main: TransactionPlan; riskAck?: string | undefined };

/** Runs one LP operation: the plan is built inside `build` at click time, never from display state. */
/** Resolves true only when the transaction was confirmed (rejected / failed / thrown = false). */
/** `build` may resolve `undefined` = nothing to send (the form tells the user why); no transaction starts and no error is shown. */
export type Act = (label: string, build: () => Promise<Plans | undefined>) => Promise<boolean>;
