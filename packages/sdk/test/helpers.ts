import assert from 'node:assert/strict';
import { LiqSentryError, defineDeployment, type LiqSentryErrorCode } from '../src/index.ts';

export const A = '0x1111111111111111111111111111111111111111';
export const B = '0x2222222222222222222222222222222222222222';
export const C = '0x3333333333333333333333333333333333333333';

export function throwsCode(fn: () => unknown, code: LiqSentryErrorCode): void {
  assert.throws(fn, (e: unknown) => e instanceof LiqSentryError && e.code === code);
}

export const deployment = defineDeployment({
  chainId: 31337,
  poolManager: '0x00000000000000000000000000000000000000a1',
  positionManager: '0x00000000000000000000000000000000000000a2',
  permit2: '0x00000000000000000000000000000000000000a3',
  universalRouter: '0x00000000000000000000000000000000000000a4',
  stateView: '0x00000000000000000000000000000000000000a5',
});
