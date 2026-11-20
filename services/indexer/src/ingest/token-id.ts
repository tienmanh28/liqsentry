/**
 * A position's tokenId is carried by the `salt` (bytes32) of ModifyLiquidity / ModifyPosition and by the
 * `id` of ERC-721 Transfer (topic3). It is NOT topic1 of ModifyPosition: that topic is the PoolId (G1, measured).
 */
const SALT_RE = /^0x[0-9a-fA-F]{64}$/;
const UINT256_MAX = 2n ** 256n - 1n;

export function tokenIdFromSalt(salt: string): bigint {
  if (!SALT_RE.test(salt)) throw new Error(`salt must be 0x + 64 hex chars (bytes32), got ${salt.length} chars`);
  return BigInt(salt);
}

export function saltFromTokenId(tokenId: bigint): string {
  if (tokenId < 0n || tokenId > UINT256_MAX) throw new Error('tokenId out of uint256 range');
  return `0x${tokenId.toString(16).padStart(64, '0')}`;
}
