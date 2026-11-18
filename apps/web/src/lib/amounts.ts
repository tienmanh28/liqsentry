import { LiqSentryError } from '../../../../packages/sdk/src/index.ts';
import { parseTokenAmount } from '../app/swap.ts';

/** Parses a token amount typed by the user; throws the SDK INVALID_INPUT error on a bad value. */
export function parseOrThrow(text: string, decimals: number): bigint {
  const a = parseTokenAmount(text, decimals);
  if (!a.ok) throw new LiqSentryError('INVALID_INPUT', a.error);
  return a.value;
}
