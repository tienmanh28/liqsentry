import { LiqSentryError } from '../../../../packages/sdk/src/index.ts';

/** SDK error as "CODE: message"; anything else gets `fallback`. */
export function sdkErrorText(e: unknown, fallback: string): string {
  return e instanceof LiqSentryError ? `${e.code}: ${e.message}` : fallback;
}

/** SDK error as "CODE: message"; other Errors show their message; unknown values get `fallback`. */
export function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && !(e instanceof LiqSentryError) ? e.message : sdkErrorText(e, fallback);
}
