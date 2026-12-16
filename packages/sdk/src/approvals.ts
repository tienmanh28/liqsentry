import { encodeFunctionData, getAddress, type Address } from 'viem';
import { erc20Abi, permit2Abi, positionManagerAbi } from './abis.ts';
import { checksum, type Deployment, type ReadClient } from './config.ts';
import { MAX_PERMIT2_EXPIRATION_SECONDS, MAX_UINT160, MAX_UINT256, MAX_UINT48 } from './constants.ts';
import { fail } from './errors.ts';
import type { RiskLevel, TransactionPlan } from './plan.ts';

/** Two approval layers when Permit2 is used: ERC-20 -> Permit2, then Permit2 -> spender. */
export type Permit2State = {
  readonly token: Address;
  readonly owner: Address;
  readonly spender: Address;
  readonly balance: bigint;
  readonly erc20AllowanceToPermit2: bigint;
  readonly permit2Amount: bigint;
  readonly permit2Expiration: bigint;
  readonly permit2Nonce: bigint;
};

function spenderOf(d: Deployment, spender: string): Address {
  const s = checksum(spender, 'spender');
  if (s !== d.universalRouter && s !== d.positionManager) {
    fail('INVALID_INPUT', 'Permit2 spender must be this deployment UniversalRouter or PositionManager', { s });
  }
  return s;
}

export async function readPermit2State(
  client: ReadClient,
  d: Deployment,
  input: { token: string; owner: string; spender: string },
): Promise<Permit2State> {
  const token = checksum(input.token, 'token');
  const owner = checksum(input.owner, 'owner');
  const spender = spenderOf(d, input.spender);
  const [balance, erc20AllowanceToPermit2, p2] = await Promise.all([
    client.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [owner] }),
    client.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, d.permit2] }),
    client.readContract({ address: d.permit2, abi: permit2Abi, functionName: 'allowance', args: [owner, token, spender] }),
  ]);
  return {
    token,
    owner,
    spender,
    balance,
    erc20AllowanceToPermit2,
    permit2Amount: BigInt(p2[0]),
    permit2Expiration: BigInt(p2[1]),
    permit2Nonce: BigInt(p2[2]),
  };
}

export type ApprovalPlan = {
  readonly state: Permit2State;
  readonly required: bigint;
  /** Empty when both layers already suffice. */
  readonly steps: readonly TransactionPlan[];
  readonly risk: RiskLevel;
  readonly notes: readonly string[];
};

/**
 * Default for `txDeadlineSeconds` in planPermit2Approvals (P7-FIX, audit AUD-03): 300 s, the longest transaction
 * deadline the app in this repository sets (apps/web/src/lib/chainTime.ts: DEFAULT_TTL_SECONDS = 300n, deadline =
 * now + 300 s, for swaps and every LP action). The planner is not given the deadline of the transaction that will
 * spend the allowance, so this number stands in for it. A caller with a longer deadline must pass its own.
 */
export const DEFAULT_TX_DEADLINE_SECONDS = 300n;

/**
 * Minimal approvals for `required` tokens (SDK-B3): exact amounts and a short Permit2 expiration
 * by default. Unlimited amounts only with an explicit opt-in + reason. Never touches allowances
 * that already suffice, never changes the spender. Balance shortfall is reported, not "fixed".
 */
export function planPermit2Approvals(p: {
  deployment: Deployment;
  state: Permit2State;
  required: bigint;
  now: bigint;
  expirationSeconds?: bigint | undefined;
  /**
   * Seconds from `now` to the deadline of the transaction that will spend this allowance (default
   * DEFAULT_TX_DEADLINE_SECONDS). An existing Permit2 allowance is reused only if it is still valid then.
   */
  txDeadlineSeconds?: bigint | undefined;
  unlimited?: { readonly reason: string } | undefined;
}): ApprovalPlan {
  const s = p.state;
  if (p.required <= 0n || p.required > MAX_UINT160) fail('INVALID_INPUT', 'required must be in 1..2^160-1');
  if (s.balance < p.required) {
    fail('INSUFFICIENT_BALANCE', 'owner balance is below the required amount', {
      token: s.token,
      balance: s.balance,
      required: p.required,
    });
  }
  const ttl = p.expirationSeconds ?? 600n;
  if (ttl <= 0n || ttl > MAX_PERMIT2_EXPIRATION_SECONDS) fail('INVALID_INPUT', 'Permit2 expiration out of range');
  const txDeadline = p.txDeadlineSeconds ?? DEFAULT_TX_DEADLINE_SECONDS;
  if (txDeadline <= 0n || txDeadline > MAX_PERMIT2_EXPIRATION_SECONDS) fail('INVALID_INPUT', 'transaction deadline out of range');
  const unlimited = p.unlimited !== undefined;
  if (p.unlimited !== undefined && p.unlimited.reason.trim().length < 8) {
    fail('INVALID_INPUT', 'unlimited approval needs an explicit reason');
  }
  const steps: TransactionPlan[] = [];
  const notes: string[] = [];
  if (s.erc20AllowanceToPermit2 < p.required) {
    const amount = unlimited ? MAX_UINT256 : p.required;
    steps.push({
      kind: 'erc20Approve',
      chainId: p.deployment.chainId,
      from: s.owner,
      to: s.token,
      data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [p.deployment.permit2, amount] }),
      value: 0n,
      summary: `ERC-20 ${s.token}: allow Permit2 to move ${unlimited ? 'UNLIMITED' : amount} (current ${s.erc20AllowanceToPermit2})`,
      risk: unlimited ? 'HIGH' : 'LOW',
      warnings: unlimited ? [`unlimited ERC-20 approval: ${p.unlimited?.reason}`] : [],
    });
  }
  // AUD-03: Permit2 reverts AllowanceExpired once block.timestamp > expiration, and the transaction may be mined
  // up to its own deadline. The planner is not given that deadline, so txDeadline (default 300 s, the web app's)
  // is a proxy for it: an allowance that ends before now + boundary is renewed, not reused. The boundary is capped
  // by ttl, so an allowance this planner has just set (expiration = now + ttl) is never renewed straight away.
  const boundary = txDeadline < ttl ? txDeadline : ttl;
  const expired = s.permit2Expiration <= p.now;
  const endsTooSoon = s.permit2Expiration < p.now + boundary;
  if (s.permit2Amount < p.required || endsTooSoon) {
    const amount = unlimited ? MAX_UINT160 : p.required;
    const expiration = p.now + ttl;
    if (expiration > MAX_UINT48) fail('INVALID_INPUT', 'expiration overflows uint48');
    steps.push({
      kind: 'permit2Approve',
      chainId: p.deployment.chainId,
      from: s.owner,
      to: p.deployment.permit2,
      data: encodeFunctionData({
        abi: permit2Abi,
        functionName: 'approve',
        args: [s.token, s.spender, amount, Number(expiration)],
      }),
      value: 0n,
      summary: `Permit2: allow ${s.spender} to pull ${unlimited ? 'UNLIMITED' : amount} of ${s.token} until ${expiration} (current ${s.permit2Amount}, expires ${s.permit2Expiration}${expired ? ', EXPIRED' : ''})`,
      risk: unlimited ? 'HIGH' : 'LOW',
      warnings: unlimited ? [`unlimited Permit2 allowance: ${p.unlimited?.reason}`] : [],
    });
  } else {
    notes.push(`existing Permit2 allowance ${s.permit2Amount} until ${s.permit2Expiration} suffices`);
  }
  return { state: s, required: p.required, steps, risk: unlimited ? 'HIGH' : 'LOW', notes };
}

/** Revocation helpers (amount 0). */
export function planPermit2Revoke(d: Deployment, owner: string, token: string, spender: string, now: bigint): TransactionPlan {
  const o = checksum(owner, 'owner');
  const t = checksum(token, 'token');
  const s = spenderOf(d, spender);
  return {
    kind: 'permit2Approve',
    chainId: d.chainId,
    from: o,
    to: d.permit2,
    data: encodeFunctionData({ abi: permit2Abi, functionName: 'approve', args: [t, s, 0n, Number(now + 60n)] }),
    value: 0n,
    summary: `Permit2: revoke ${s} for ${t}`,
    risk: 'LOW',
    warnings: [],
  };
}

// ------------------------------------------------------------------ ERC-721 (LP NFT) approvals

/** What can currently move/withdraw a position, as far as on-chain reads can prove. */
export type NftApprovalState = {
  readonly tokenId: bigint;
  readonly owner: Address;
  readonly approved: Address;
  /** Only the candidates passed in are checked; operators cannot be enumerated without events (WP-2). */
  readonly operators: readonly Address[];
  readonly limitations: readonly string[];
};

export async function readNftApprovals(
  client: ReadClient,
  d: Deployment,
  tokenId: bigint,
  operatorCandidates: readonly string[],
): Promise<NftApprovalState> {
  const owner = getAddress(
    await client.readContract({ address: d.positionManager, abi: positionManagerAbi, functionName: 'ownerOf', args: [tokenId] }),
  );
  const approved = getAddress(
    await client.readContract({ address: d.positionManager, abi: positionManagerAbi, functionName: 'getApproved', args: [tokenId] }),
  );
  const operators: Address[] = [];
  for (const c of operatorCandidates) {
    const op = checksum(c, 'operator');
    const isOp = await client.readContract({
      address: d.positionManager,
      abi: positionManagerAbi,
      functionName: 'isApprovedForAll',
      args: [owner, op],
    });
    if (isOp) operators.push(op);
  }
  return {
    tokenId,
    owner,
    approved,
    operators,
    limitations: [
      'ApprovalForAll operators are only checked for the given candidates; a full list needs ApprovalForAll events (WP-2 read model)',
      'an approved address or operator can withdraw the position value to ANY recipient (upstream behaviour)',
    ],
  };
}

/** Single-token approval: the narrowest ERC-721 grant. Still full value control over that NFT. */
export function planNftApprove(d: Deployment, owner: string, tokenId: bigint, spender: string): TransactionPlan {
  const o = checksum(owner, 'owner');
  const s = checksum(spender, 'spender');
  return {
    kind: 'nftApprove',
    chainId: d.chainId,
    from: o,
    to: d.positionManager,
    data: encodeFunctionData({ abi: positionManagerAbi, functionName: 'approve', args: [s, tokenId] }),
    value: 0n,
    summary: `allow ${s} to manage LP NFT #${tokenId}`,
    risk: 'HIGH',
    warnings: [
      `${s} can decrease/collect/burn NFT #${tokenId} and send the tokens to any address`,
      'the grant is cleared automatically when the NFT is transferred; revoke with approve(0) after use',
    ],
  };
}

export function planNftRevoke(d: Deployment, owner: string, tokenId: bigint): TransactionPlan {
  const o = checksum(owner, 'owner');
  return {
    kind: 'nftApprove',
    chainId: d.chainId,
    from: o,
    to: d.positionManager,
    data: encodeFunctionData({
      abi: positionManagerAbi,
      functionName: 'approve',
      args: ['0x0000000000000000000000000000000000000000', tokenId],
    }),
    value: 0n,
    summary: `revoke the single-token approval of LP NFT #${tokenId}`,
    risk: 'LOW',
    warnings: [],
  };
}

/**
 * setApprovalForAll is never part of a normal flow (SDK-B1). Granting requires an explicit
 * opt-in with a reason; revoking (approved=false) is always allowed.
 */
export function planNftOperator(
  d: Deployment,
  owner: string,
  operator: string,
  approved: boolean,
  optIn?: { readonly reason: string },
): TransactionPlan {
  const o = checksum(owner, 'owner');
  const op = checksum(operator, 'operator');
  if (approved && (optIn === undefined || optIn.reason.trim().length < 8)) {
    fail('UNSUPPORTED_OPERATION', 'ApprovalForAll is refused without an explicit opt-in and reason', { op });
  }
  return {
    kind: 'nftSetApprovalForAll',
    chainId: d.chainId,
    from: o,
    to: d.positionManager,
    data: encodeFunctionData({ abi: positionManagerAbi, functionName: 'setApprovalForAll', args: [op, approved] }),
    value: 0n,
    summary: approved ? `make ${op} operator of ALL your LP NFTs` : `remove ${op} as operator of your LP NFTs`,
    risk: approved ? 'HIGH' : 'LOW',
    warnings: approved
      ? [
          `${op} will control every current AND future LP NFT you own, including NFTs that come back to you later`,
          'the grant survives transfers; revoke explicitly when done',
          `reason given: ${optIn?.reason ?? ''}`,
        ]
      : [],
  };
}
