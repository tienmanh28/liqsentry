import type { Address, Hex, PublicClient } from 'viem';
import { assertChain, simulatePlan, type ReadClient, type TransactionPlan } from '../../../../packages/sdk/src/index.ts';
import { classifyWalletError, walletErrorInfo } from '../wallet/eip1193.ts';
import type { DeploymentCheck } from '../config/runtime.ts';
import { idle, txReducer, type TxEvent, type TxSnapshot } from './txMachine.ts';
import { riskGate } from '../lib/planRisk.ts';

export type ExecClient = ReadClient & Pick<PublicClient, 'waitForTransactionReceipt'>;

export type ExecutorDeps = {
  readonly client: ExecClient;
  /** Sends exactly {from,to,data,value} through the user's wallet (eth_sendTransaction). */
  readonly send: (plan: TransactionPlan) => Promise<Hex>;
  readonly walletChainId: () => Promise<number>;
  readonly walletAccount: () => Address | undefined;
  readonly expectedChainId: number;
  readonly receiptTimeoutMs: number;
  /**
   * Deployment identity (chain, code, links, deployment block hash) read NOW. Required: the 15 s page poll can be
   * stale after a node restart, so every operation re-checks right before anything is simulated or sent (B-I4).
   */
  readonly checkDeployment: () => Promise<DeploymentCheck>;
};

export type ActivityEntry = {
  readonly id: number;
  readonly operation: string;
  readonly kind: TransactionPlan['kind'];
  readonly summary: string;
  readonly state: TxSnapshot['state'];
  readonly hash: Hex | undefined;
  readonly blockNumber: bigint | undefined;
  readonly gasUsed: bigint | undefined;
  readonly failure: string | undefined;
  readonly at: number;
};

let nextId = 1;

/**
 * Runs one user operation: validation (wallet account + wallet chain + RPC chain + fresh deployment identity), optional
 * approval transactions, simulation of the main plan AS its signer, wallet prompt, receipt.
 * Never resends; never treats a hash or a passing simulation as success.
 */
export async function executeOperation(
  deps: ExecutorDeps,
  operation: string,
  steps: { readonly approvals: readonly TransactionPlan[]; readonly main: TransactionPlan; readonly riskAck?: string | undefined },
  emit: (s: TxSnapshot) => void,
  record: (e: ActivityEntry) => void,
): Promise<TxSnapshot> {
  let s: TxSnapshot = idle;
  const go = (e: TxEvent) => {
    s = txReducer(s, e);
    emit(s);
  };
  go({ type: 'START', label: operation });

  // --- validation
  const fail = (code: string, message: string, kind: 'VALIDATION' | 'RPC' | 'SIMULATION_REVERTED' = 'VALIDATION', revertData?: Hex, walletCode?: number) => {
    go({ type: 'FAIL', kind, code, message, ...(revertData === undefined ? {} : { revertData }), ...(walletCode === undefined ? {} : { walletCode }) });
    return s;
  };
  // R-10 backstop: a HIGH-risk operation needs the user's confirmation of exactly this risk (the pages ask for it).
  if (!riskGate(steps, steps.riskAck).ok) return fail('RISK_NOT_CONFIRMED', 'HIGH-risk transaction not confirmed by the user (nothing was sent)');
  const account = deps.walletAccount();
  if (account === undefined) return fail('NO_WALLET', 'connect a wallet first');
  for (const p of [...steps.approvals, steps.main]) {
    if (p.from !== account) return fail('ACCOUNT_CHANGED', `plan signer ${p.from} is not the connected account ${account}; rebuild it`);
    if (p.chainId !== deps.expectedChainId) return fail('WRONG_CHAIN', 'plan built for another chain');
  }
  try {
    const walletChain = await deps.walletChainId();
    if (walletChain !== deps.expectedChainId) return fail('WRONG_CHAIN', `wallet is on chain ${walletChain}, expected ${deps.expectedChainId}`);
    assertChain(deps.expectedChainId, await deps.client.getChainId());
  } catch (e) {
    return fail('WRONG_CHAIN', e instanceof Error ? e.message : 'chain check failed');
  }

  // --- deployment identity, read fresh (not the page's 15 s poll): a restarted node must not receive a send
  const DEPLOYMENT_CODE = { STALE_DEPLOYMENT: 'STALE_DEPLOYMENT', WRONG_CHAIN: 'WRONG_CHAIN', INVALID: 'DEPLOYMENT_INVALID', UNREACHABLE: 'DEPLOYMENT_UNREACHABLE' } as const;
  let deployment: DeploymentCheck;
  try {
    deployment = await deps.checkDeployment();
  } catch (e) {
    deployment = { ok: false, reason: 'UNREACHABLE', detail: e instanceof Error ? (e.message.split('\n')[0] ?? 'check failed') : 'check failed' };
  }
  if (!deployment.ok) {
    return fail(DEPLOYMENT_CODE[deployment.reason], `deployment check failed before sending: ${deployment.detail} (nothing was sent)`, deployment.reason === 'UNREACHABLE' ? 'RPC' : 'VALIDATION');
  }

  // --- one transaction (approval or main): simulate -> wallet -> receipt
  const runOne = async (plan: TransactionPlan, op: string, isMain: boolean): Promise<'ok' | 'stop'> => {
    const sim = await simulatePlan(deps.client, plan);
    if (!sim.ok) {
      const name = sim.revert?.inner?.name ?? sim.revert?.name;
      fail(sim.code, `simulation reverted${name === undefined ? '' : `: ${name}`} (nothing was sent)`, 'SIMULATION_REVERTED', sim.revert?.data);
      return 'stop';
    }
    if (isMain) go({ type: 'PROMPT_WALLET' });
    let hash: Hex;
    try {
      hash = await deps.send(plan);
    } catch (e) {
      if (classifyWalletError(e) === 'USER_REJECTED') {
        if (s.state === 'NEEDS_APPROVAL' || s.state === 'AWAITING_WALLET') go({ type: 'REJECTED' });
        return 'stop';
      }
      // The wallet's own code and message travel with the failure; the UI translates them (lib/errors.ts).
      const w = walletErrorInfo(e);
      const fallback = e instanceof Error ? (e.message.split('\n')[0] ?? 'wallet error') : 'wallet error';
      fail('RPC', (w.message ?? fallback).split('\n')[0] ?? fallback, 'RPC', undefined, w.code);
      return 'stop';
    }
    const entry = (state: TxSnapshot['state'], extra: Partial<ActivityEntry> = {}): ActivityEntry => ({
      id: nextId++,
      operation: op,
      kind: plan.kind,
      summary: plan.summary,
      state,
      hash,
      blockNumber: undefined,
      gasUsed: undefined,
      failure: undefined,
      at: Date.now(),
      ...extra,
    });
    if (isMain) {
      go({ type: 'SENT', hash });
      go({ type: 'CONFIRMING' });
    }
    try {
      const r = await deps.client.waitForTransactionReceipt({ hash, timeout: deps.receiptTimeoutMs });
      const ok = r.status === 'success';
      record(entry(ok ? 'CONFIRMED' : 'FAILED', { blockNumber: r.blockNumber, gasUsed: r.gasUsed, ...(ok ? {} : { failure: 'mined reverted (status 0)' }) }));
      if (isMain) go({ type: 'MINED', success: ok, blockNumber: r.blockNumber, gasUsed: r.gasUsed });
      else if (!ok) {
        fail('MINED_REVERTED', `${plan.kind} was mined but reverted`, 'RPC');
        return 'stop';
      }
      return ok ? 'ok' : 'stop';
    } catch {
      record(entry('UNKNOWN', { failure: 'no receipt before timeout: check the hash; do NOT resend blindly' }));
      if (isMain) go({ type: 'TIMEOUT' });
      else fail('UNKNOWN_APPROVAL', 'approval sent but not confirmed in time; re-check before retrying', 'RPC');
      return 'stop';
    }
  };

  if (steps.approvals.length > 0) {
    go({ type: 'NEEDS_APPROVAL' });
    for (const a of steps.approvals) {
      if ((await runOne(a, `${operation}: approval`, false)) === 'stop') return s;
    }
  }
  go({ type: 'SIMULATE' });
  await runOne(steps.main, operation, true);
  return s;
}
