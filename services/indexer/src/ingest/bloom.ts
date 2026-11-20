/**
 * Ethereum header logsBloom (2048 bits, 3 probes per item, yellow paper M3:2048). A bloom can have false
 * positives but never false negatives, so "no" is a proof that the block has no log from that address/topic.
 */
import { keccak256, type Hex } from 'viem';

const BLOOM_HEX = /^0x[0-9a-fA-F]{512}$/;

export function bloomMayContain(logsBloom: string, item: Hex): boolean {
  if (!BLOOM_HEX.test(logsBloom)) throw new Error('logsBloom must be 256 bytes of hex');
  const bloom = Buffer.from(logsBloom.slice(2), 'hex');
  const h = Buffer.from(keccak256(item).slice(2), 'hex');
  for (const i of [0, 2, 4]) {
    const bit = (((h[i] as number) << 8) | (h[i + 1] as number)) & 2047;
    if (((bloom[255 - (bit >> 3)] as number) & (1 << (bit & 7))) === 0) return false;
  }
  return true;
}
