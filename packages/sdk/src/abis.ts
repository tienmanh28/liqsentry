/**
 * Minimal ABI fragments of the official contracts the SDK touches. Each fragment is checked
 * against the compiled pinned artifacts in test/abi.test.ts (selector equality), so a pin change
 * that alters a signature fails the SDK tests instead of producing wrong calldata.
 */
import { parseAbi } from 'viem';

export const poolKeyComponents = [
  { name: 'currency0', type: 'address' },
  { name: 'currency1', type: 'address' },
  { name: 'fee', type: 'uint24' },
  { name: 'tickSpacing', type: 'int24' },
  { name: 'hooks', type: 'address' },
] as const;

export const universalRouterAbi = parseAbi([
  'function execute(bytes commands, bytes[] inputs, uint256 deadline) payable',
]);

export const positionManagerAbi = parseAbi([
  'function modifyLiquidities(bytes unlockData, uint256 deadline) payable',
  'function ownerOf(uint256 id) view returns (address)',
  'function getApproved(uint256 id) view returns (address)',
  'function isApprovedForAll(address owner, address operator) view returns (bool)',
  'function approve(address spender, uint256 id)',
  'function setApprovalForAll(address operator, bool approved)',
  'function getPositionLiquidity(uint256 tokenId) view returns (uint128)',
  'function positionInfo(uint256 tokenId) view returns (uint256)',
  'function subscriber(uint256 tokenId) view returns (address)',
  'function nextTokenId() view returns (uint256)',
  'function getPoolAndPositionInfo(uint256 tokenId) view returns ((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) poolKey, uint256 info)',
]);

export const permit2Abi = parseAbi([
  'function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)',
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
]);

export const erc20Abi = parseAbi([
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function decimals() view returns (uint8)',
]);

export const stateViewAbi = parseAbi([
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)',
  'function getLiquidity(bytes32 poolId) view returns (uint128)',
  'function getPositionInfo(bytes32 poolId, address owner, int24 tickLower, int24 tickUpper, bytes32 salt) view returns (uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128)',
  'function getFeeGrowthInside(bytes32 poolId, int24 tickLower, int24 tickUpper) view returns (uint256 feeGrowthInside0X128, uint256 feeGrowthInside1X128)',
]);

/** solmate ERC721 events emitted by the PositionManager (it is NOT ERC721Enumerable). */
export const positionManagerEventsAbi = parseAbi([
  'event Transfer(address indexed from, address indexed to, uint256 indexed id)',
  'event Approval(address indexed owner, address indexed spender, uint256 indexed id)',
  'event ApprovalForAll(address indexed owner, address indexed operator, bool approved)',
]);

/**
 * Official v4-periphery V4Quoter (single-hop only). The quote functions are NOT view: they
 * simulate the swap inside PoolManager.unlock, revert internally with QuoteSwap(amount), catch it
 * and return normally. Call them with eth_call only; never send them as transactions.
 */
export const v4QuoterAbi = parseAbi([
  'struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }',
  'struct QuoteExactSingleParams { PoolKey poolKey; bool zeroForOne; uint128 exactAmount; bytes hookData; }',
  'function quoteExactInputSingle(QuoteExactSingleParams params) returns (uint256 amountOut, uint256 gasEstimate)',
  'function quoteExactOutputSingle(QuoteExactSingleParams params) returns (uint256 amountIn, uint256 gasEstimate)',
  'function poolManager() view returns (address)',
  'error QuoteSwap(uint256 amount)',
  'error NotEnoughLiquidity(bytes32 poolId)',
  'error UnexpectedRevertBytes(bytes revertData)',
  'error UnexpectedCallSuccess()',
  'error NotSelf()',
]);

/**
 * Revert errors the SDK can classify. Anything not listed stays UNKNOWN with raw data preserved.
 * CustomRevert.WrappedError wraps reverts from external calls (token transfers, subscribers).
 */
export const knownErrorsAbi = parseAbi([
  'error Error(string)',
  'error Panic(uint256)',
  'error WrappedError(address target, bytes4 selector, bytes reason, bytes details)',
  // PositionManager / BaseActionsRouter / DeltaResolver / SlippageCheck / ReentrancyLock
  'error NotApproved(address caller)',
  'error DeadlinePassed(uint256 deadline)',
  'error PoolManagerMustBeLocked()',
  'error MinimumAmountInsufficient(uint128 minimumAmount, uint128 amountReceived)',
  'error MaximumAmountExceeded(uint128 maximumAmount, uint128 amountRequested)',
  'error InputLengthMismatch()',
  'error UnsupportedAction(uint256 action)',
  'error DeltaNotPositive(address currency)',
  'error DeltaNotNegative(address currency)',
  'error ContractLocked()',
  'error SliceOutOfBounds()',
  // V4Router / UniversalRouter
  'error V4TooLittleReceived(uint256 minAmountOutReceived, uint256 amountReceived)',
  'error V4TooMuchRequested(uint256 maxAmountInRequested, uint256 amountRequested)',
  'error TransactionDeadlinePassed()',
  'error ExecutionFailed(uint256 commandIndex, bytes message)',
  // Permit2
  'error InsufficientAllowance(uint256 amount)',
  'error AllowanceExpired(uint256 deadline)',
  // PoolManager / Pool
  'error PoolNotInitialized()',
  'error CurrencyNotSettled()',
  'error ManagerLocked()',
  'error CannotUpdateEmptyPosition()',
  'error TicksMisordered(int24 tickLower, int24 tickUpper)',
  'error TickLowerOutOfBounds(int24 tickLower)',
  'error TickUpperOutOfBounds(int24 tickUpper)',
  'error TickMisaligned(int24 tick, int24 tickSpacing)',
  'error PriceLimitAlreadyExceeded(uint160 sqrtPriceCurrentX96, uint160 sqrtPriceLimitX96)',
]);
