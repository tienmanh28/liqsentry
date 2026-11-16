/**
 * Protocol constants copied from the PINNED sources (v4-periphery 545a5d2a, v4-core 59d3ecf5,
 * universal-router 802fe4c1). test/abi.test.ts re-reads these files to detect drift.
 */

/** v4-periphery src/libraries/Actions.sol (only the actions this SDK emits). */
export const Actions = {
  INCREASE_LIQUIDITY: 0x00,
  DECREASE_LIQUIDITY: 0x01,
  MINT_POSITION: 0x02,
  BURN_POSITION: 0x03,
  SWAP_EXACT_IN_SINGLE: 0x06,
  SWAP_EXACT_OUT_SINGLE: 0x08,
  SETTLE: 0x0b,
  SETTLE_ALL: 0x0c,
  SETTLE_PAIR: 0x0d,
  TAKE: 0x0e,
  TAKE_ALL: 0x0f,
  TAKE_PAIR: 0x11,
  CLOSE_CURRENCY: 0x12,
} as const;

/**
 * Deprecated in the pinned PositionManager ("vulnerable to sandwich attacks, do not use");
 * the SDK never emits them.
 */
export const DEPRECATED_ACTIONS = {
  INCREASE_LIQUIDITY_FROM_DELTAS: 0x04,
  MINT_POSITION_FROM_DELTAS: 0x05,
} as const;

/** universal-router contracts/libraries/Commands.sol */
export const Commands = { V4_SWAP: 0x10 } as const;

/**
 * v4-periphery src/libraries/ActionConstants.sol. MSG_SENDER / ADDRESS_THIS are re-mapped by the
 * routers, so they must never be accepted as a user-supplied recipient.
 */
export const ActionConstants = {
  OPEN_DELTA: 0n,
  MSG_SENDER: '0x0000000000000000000000000000000000000001',
  ADDRESS_THIS: '0x0000000000000000000000000000000000000002',
} as const;

/** v4-core TickMath / LPFeeLibrary bounds. */
export const MIN_TICK = -887272;
export const MAX_TICK = 887272;
export const MIN_TICK_SPACING = 1;
export const MAX_TICK_SPACING = 32767;
export const MAX_LP_FEE = 1_000_000;
export const DYNAMIC_FEE_FLAG = 0x800000;
/** v4-core Hooks.sol: permissions live in the low 14 bits of the hook address. */
export const ALL_HOOK_MASK = 0x3fffn;
/** LiqSentry TradeGuard (P4) permission profile: beforeSwap only (Hooks.BEFORE_SWAP_FLAG = 1 << 7). */
export const TRADEGUARD_HOOK_FLAGS = 0x0080n;

export const MAX_UINT48 = (1n << 48n) - 1n;
export const MAX_UINT128 = (1n << 128n) - 1n;
export const MAX_UINT160 = (1n << 160n) - 1n;
export const MAX_UINT256 = (1n << 256n) - 1n;

export const BPS = 10_000n;
/** SDK policy bounds (PROPOSED, not an approved production policy). */
export const MAX_SLIPPAGE_BPS = 1_000n; // 10 %
export const MAX_DEADLINE_SECONDS = 3_600n;
export const MAX_PERMIT2_EXPIRATION_SECONDS = 30n * 24n * 3_600n;
