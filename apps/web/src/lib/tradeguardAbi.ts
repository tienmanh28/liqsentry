import { parseAbi } from 'viem';

/**
 * LiqSentryHook / MockPriceOracleAdapter ABI fragments the app reads (P5 Phase 2). Written from
 * src/tradeguard/LiqSentryHook.sol and src/tradeguard/oracle/MockPriceOracleAdapter.sol; the SDK
 * deliberately has no hook ABI (Owner decision A, 19/11/2026: hook knowledge lives in apps/web).
 */
export const tradeGuardHookAbi = parseAbi([
  'function poolManager() view returns (address)',
  'function oracle() view returns (address)',
  'function weth() view returns (address)',
  'function quoteToken() view returns (address)',
  'function maxAge() view returns (uint256)',
  'function maxDeviationBps() view returns (uint256)',
  'function supportedKey() view returns ((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) key)',
]);

export const priceOracleAbi = parseAbi([
  'function baseToken() view returns (address)',
  'function quoteToken() view returns (address)',
  'function latestPrice18(uint256 maxAge) view returns (uint256 price18, uint256 updatedAt)',
]);

/** IHooks.beforeSwap, called with eth_call from = PoolManager to read the hook's pre-swap fee (display only). */
export const hookBeforeSwapAbi = parseAbi([
  'function beforeSwap(address sender, (address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) key, (bool zeroForOne, int256 amountSpecified, uint160 sqrtPriceLimitX96) params, bytes hookData) view returns (bytes4, int256, uint24)',
]);
