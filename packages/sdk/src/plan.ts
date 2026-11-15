import type { Address, Hex } from 'viem';

export type PlanKind =
  | 'swapExactInputSingle'
  | 'swapExactOutputSingle'
  | 'mintPosition'
  | 'increaseLiquidity'
  | 'decreaseLiquidity'
  | 'collectFees'
  | 'burnPosition'
  | 'erc20Approve'
  | 'permit2Approve'
  | 'nftApprove'
  | 'nftSetApprovalForAll';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

/**
 * An unsigned transaction proposal. The SDK never signs or broadcasts: the wallet/frontend shows
 * `summary` + `warnings`, the user confirms, and the wallet sends {from,to,data,value}.
 */
export type TransactionPlan = {
  readonly kind: PlanKind;
  readonly chainId: number;
  /** Expected signer; simulation runs with this account. */
  readonly from: Address;
  readonly to: Address;
  readonly data: Hex;
  /** Always 0n: native ETH is out of SDK scope. */
  readonly value: bigint;
  readonly summary: string;
  readonly risk: RiskLevel;
  /** Facts the user must see before signing (recipient overrides, broad approvals, subscribers...). */
  readonly warnings: readonly string[];
};
