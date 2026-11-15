import { zeroAddress, type Address } from 'viem';
import type { Deployment } from './config.ts';
import { knownOperators, type IndexClient, type PositionEventIndex } from './indexer.ts';
import type { TransactionPlan } from './plan.ts';
import { quoteAge, type QuoteResult } from './quoter.ts';
import type { PositionView } from './read.ts';

export type RiskFlagCode =
  | 'OUT_OF_RANGE'
  | 'BROAD_OPERATOR_APPROVAL'
  | 'TOKEN_APPROVAL_ACTIVE'
  | 'POSITION_CONTEXT_STALE'
  | 'QUOTE_STALE'
  | 'RECIPIENT_REQUIRES_CONFIRMATION'
  | 'UNKNOWN_OPERATOR_HISTORY'
  | 'INCOMPLETE_INDEXING'
  | 'FEE_ESTIMATE_ONLY'
  | 'SUBSCRIBER_PRESENT'
  | 'NFT_RETURNED_TO_PREVIOUS_OWNER';

/**
 * A UI-ready fact with its evidence. Flags describe capabilities and data limits; none of them is
 * proof that an exploit happened, and there is deliberately no aggregate "health score".
 */
export type RiskFlag = {
  readonly code: RiskFlagCode;
  readonly severity: 'INFO' | 'WARNING' | 'HIGH';
  /** Why the flag fired. */
  readonly condition: string;
  /** Where the evidence comes from. */
  readonly source: string;
  readonly blockNumber: bigint;
  /** exact = contract read at blockNumber; derived = computed from exact reads; partial = depends on index coverage. */
  readonly confidence: 'exact' | 'derived' | 'partial';
  readonly action: string;
};

export type PositionRisk = {
  readonly tokenId: bigint;
  readonly blockNumber: bigint;
  readonly flags: readonly RiskFlag[];
  /** Known operators confirmed active at blockNumber (subset of all possible operators). */
  readonly activeKnownOperators: readonly Address[];
};

/**
 * Risk flags for one position. Position facts come from `position` (contract reads at its block);
 * operator and ownership history come from the event index and are re-checked on-chain.
 */
export async function assessPositionRisk(p: {
  client: IndexClient;
  deployment: Deployment;
  position: PositionView;
  /** Without an index, operator/history flags degrade to UNKNOWN_OPERATOR_HISTORY. */
  index?: PositionEventIndex | undefined;
  currentBlock: bigint;
  /** Context older than this many blocks is flagged stale. */
  maxContextAgeBlocks?: bigint | undefined;
}): Promise<PositionRisk> {
  const pos = p.position;
  const b = pos.blockNumber;
  const flags: RiskFlag[] = [];
  const read = `PositionManager/StateView reads at block ${b}`;

  if (pos.rangeStatus === 'BELOW_RANGE' || pos.rangeStatus === 'ABOVE_RANGE') {
    flags.push({
      code: 'OUT_OF_RANGE',
      severity: 'INFO',
      condition: `${pos.rangeStatus}: stored tick ${pos.pool.tick} outside [${pos.tickLower}, ${pos.tickUpper})`,
      source: read,
      blockNumber: b,
      confidence: 'exact',
      action: 'the position earns no fees while out of range; it is not a loss by itself — consider re-ranging',
    });
  }
  if (pos.approved !== zeroAddress) {
    flags.push({
      code: 'TOKEN_APPROVAL_ACTIVE',
      severity: 'HIGH',
      condition: `getApproved(#${pos.tokenId}) = ${pos.approved}`,
      source: read,
      blockNumber: b,
      confidence: 'exact',
      action: `${pos.approved} can withdraw this position to ANY recipient; revoke with approve(0) if not intended`,
    });
  }
  if (pos.hasSubscriber) {
    flags.push({
      code: 'SUBSCRIBER_PRESENT',
      severity: 'WARNING',
      condition: `subscriber ${pos.subscriber}`,
      source: read,
      blockNumber: b,
      confidence: 'exact',
      action: 'a reverting subscriber can block increase/decrease/collect/burn; the owner can unsubscribe',
    });
  }
  if (pos.liquidity > 0n) {
    flags.push({
      code: 'FEE_ESTIMATE_ONLY',
      severity: 'INFO',
      condition: 'uncollected fees are derived from fee growth at this block',
      source: 'StateView getPositionInfo + getFeeGrowthInside',
      blockNumber: b,
      confidence: 'derived',
      action: 'the amount actually paid depends on the state when the collect is mined',
    });
  }
  const maxAge = p.maxContextAgeBlocks ?? 2n;
  if (p.currentBlock - b > maxAge) {
    flags.push({
      code: 'POSITION_CONTEXT_STALE',
      severity: 'WARNING',
      condition: `read at block ${b}, head is ${p.currentBlock}`,
      source: 'block numbers',
      blockNumber: p.currentBlock,
      confidence: 'exact',
      action: 're-read the position before building or signing a transaction',
    });
  }

  let active: readonly Address[] = [];
  if (p.index === undefined) {
    flags.push({
      code: 'UNKNOWN_OPERATOR_HISTORY',
      severity: 'WARNING',
      condition: 'no event index supplied: ApprovalForAll operators cannot be enumerated by a single read',
      source: 'none',
      blockNumber: b,
      confidence: 'partial',
      action: 'sync a PositionEventIndex from the PositionManager deployment block',
    });
  } else {
    const ops = await knownOperators(p.client, p.deployment, p.index, pos.owner, b);
    active = ops.activeKnownOperators;
    for (const op of ops.activeKnownOperators) {
      flags.push({
        code: 'BROAD_OPERATOR_APPROVAL',
        severity: 'HIGH',
        condition: `isApprovedForAll(${pos.owner}, ${op}) = true`,
        source: 'ApprovalForAll history (candidates) confirmed by isApprovedForAll',
        blockNumber: b,
        confidence: 'exact',
        action: `${op} controls every LP NFT of ${pos.owner}, including NFTs that come back later; revoke with setApprovalForAll(false)`,
      });
    }
    if (!ops.historyComplete) {
      flags.push({
        code: 'INCOMPLETE_INDEXING',
        severity: 'WARNING',
        condition: `index covers blocks ${p.index.coverage().fromBlock}..${p.index.coverage().toBlock ?? 'none'}, fromDeployment=${p.index.fromDeployment}`,
        source: 'PositionEventIndex coverage',
        blockNumber: b,
        confidence: 'partial',
        action: 'operators granted outside the scanned range would be missing; extend the scan',
      });
      flags.push({
        code: 'UNKNOWN_OPERATOR_HISTORY',
        severity: 'WARNING',
        condition: 'operator list is only as complete as the indexed history',
        source: 'PositionEventIndex coverage',
        blockNumber: b,
        confidence: 'partial',
        action: 'treat "no operator found" as unknown, not as none',
      });
    }
    const previous = p.index.previousOwners(pos.tokenId).filter((o) => o === pos.owner);
    if (previous.length > 0) {
      flags.push({
        code: 'NFT_RETURNED_TO_PREVIOUS_OWNER',
        severity: 'WARNING',
        condition: `${pos.owner} owned #${pos.tokenId} before, transferred it away and owns it again`,
        source: 'Transfer history (index) + ownerOf',
        blockNumber: b,
        confidence: 'partial',
        action:
          'any UNUSED permit this owner signed earlier is valid again until its deadline, and standing ApprovalForAll grants apply again; revoke outstanding permit nonces (revokeNonce) — unused signatures cannot be detected on-chain',
      });
    }
  }
  return { tokenId: pos.tokenId, blockNumber: b, flags, activeKnownOperators: active };
}

export function quoteRiskFlags(
  q: QuoteResult,
  head: { readonly number: bigint; readonly timestamp: bigint },
  limits: { readonly maxBlocks: bigint; readonly maxSeconds: bigint },
): RiskFlag[] {
  const age = quoteAge(q, head, limits);
  if (!age.stale) return [];
  return [
    {
      code: 'QUOTE_STALE',
      severity: 'WARNING',
      condition: `quote from block ${q.blockNumber} is ${age.blocks} blocks / ${age.seconds}s old`,
      source: `V4Quoter eth_call at block ${q.blockNumber}`,
      blockNumber: head.number,
      confidence: 'exact',
      action: 're-quote before building the swap; the old minimum/maximum may no longer protect the user',
    },
  ];
}

/** Surfaces a plan that pays someone other than the safe default (already acknowledged in WP-1). */
export function planRiskFlags(plan: TransactionPlan, blockNumber: bigint): RiskFlag[] {
  const redirected = plan.warnings.filter((w) => w.startsWith('value goes to') || w.startsWith('recipient is a contract'));
  if (redirected.length === 0) return [];
  return [
    {
      code: 'RECIPIENT_REQUIRES_CONFIRMATION',
      severity: 'HIGH',
      condition: redirected.join('; '),
      source: 'SDK recipient policy (application-level)',
      blockNumber,
      confidence: 'exact',
      action: 'show the recipient to the user and require an explicit confirmation before signing',
    },
  ];
}
