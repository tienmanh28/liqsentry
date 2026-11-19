import { getAddress, type Address } from 'viem';
import { checksum, protocolAddresses, type Deployment, type ReadClient } from './config.ts';
import { ActionConstants } from './constants.ts';
import { fail } from './errors.ts';

/** Result of an on-chain recipient lookup (preflightRecipient). */
export type RecipientCheck = {
  readonly address: Address;
  readonly isContract: boolean;
};

export async function preflightRecipient(client: ReadClient, address: string): Promise<RecipientCheck> {
  const a = checksum(address, 'recipient');
  const code = await client.getCode({ address: a });
  return { address: a, isContract: code !== undefined && code !== '0x' };
}

export type RecipientPolicy = {
  /** The safe default: the caller (swaps, mint) or the NFT owner (decrease/collect/burn). */
  readonly defaultRecipient: Address;
  readonly requested?: string | undefined;
  /** The user explicitly confirmed paying someone other than the default. */
  readonly acknowledgeForeignRecipient?: boolean | undefined;
  /** Required for a foreign recipient: proves whether it has code. */
  readonly recipientCheck?: RecipientCheck | undefined;
  /** A contract recipient may be unable to use or recover assets/NFTs (P301-F3). */
  readonly acknowledgeContractRecipient?: boolean | undefined;
  readonly deployment: Deployment;
  /** Extra addresses that must never receive funds (e.g. the pool's token contracts). */
  readonly forbidden?: readonly Address[] | undefined;
};

/**
 * Recipient rules (PROPOSED policy P301-P2 / SDK-B2). Off-chain only: the contracts accept any
 * recipient an authorized caller encodes, so this is not an EVM-level protection.
 */
export function resolveRecipient(p: RecipientPolicy): { recipient: Address; warnings: string[] } {
  const warnings: string[] = [];
  if (p.requested === undefined) return { recipient: p.defaultRecipient, warnings };
  const r = checksum(p.requested, 'recipient');
  if (r === getAddress(ActionConstants.MSG_SENDER) || r === getAddress(ActionConstants.ADDRESS_THIS)) {
    fail('UNSAFE_RECIPIENT', 'router sentinel addresses (0x..01 / 0x..02) are re-mapped on-chain', { r });
  }
  const forbidden = [...protocolAddresses(p.deployment), ...(p.forbidden ?? [])];
  if (forbidden.includes(r)) {
    fail('UNSAFE_RECIPIENT', 'recipient is a protocol or token contract; funds would be stuck', { r });
  }
  if (r === p.defaultRecipient) return { recipient: r, warnings };
  if (p.acknowledgeForeignRecipient !== true) {
    fail('UNSAFE_RECIPIENT', 'recipient differs from the default; explicit acknowledgement required', {
      recipient: r,
      defaultRecipient: p.defaultRecipient,
    });
  }
  if (p.recipientCheck === undefined || p.recipientCheck.address !== r) {
    fail('MISSING_REQUIRED_DATA', 'foreign recipient needs a fresh preflightRecipient() result', { r });
  }
  if (p.recipientCheck.isContract) {
    if (p.acknowledgeContractRecipient !== true) {
      fail('UNSAFE_RECIPIENT', 'recipient is a contract; its ability to use or return assets is unproven', {
        r,
      });
    }
    warnings.push('recipient is a contract: manageability/recoverability cannot be proven by preflight');
  }
  warnings.push(`value goes to ${r}, not to ${p.defaultRecipient}`);
  return { recipient: r, warnings };
}
