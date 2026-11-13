// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductMath} from "./ConstantProductMath.sol";

interface LabToken {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice Test-only custody lab with nontransferable internal LP shares. Never use real assets.
/// @dev Only standard, honest balance-reporting tokens are supported. Never use real assets.
contract ConstantProductPool {
    address public immutable token0;
    address public immutable token1;
    address public immutable bootstrapAuthority;
    uint256 public immutable feeBps;
    ConstantProductMath public immutable math;
    uint256 public reserve0;
    uint256 public reserve1;
    bool public bootstrapped;
    bool private entered;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    uint256 private constant MAX = type(uint112).max;

    struct LiquidityContext {
        uint256 before0;
        uint256 before1;
        uint256 recipient0;
        uint256 recipient1;
    }

    struct SwapContext {
        address outputToken;
        uint256 beforeIn;
        uint256 beforeOut;
        uint256 recipientBefore;
        uint256 nextIn;
        uint256 nextOut;
    }

    error InvalidPair();
    error InvalidFee();
    error Unauthorized();
    error AlreadyBootstrapped();
    error NotBootstrapped();
    error InvalidToken();
    error InvalidRecipient();
    error Expired();
    error Reentrancy();
    error TransferFailed();
    error BalanceMismatch();
    error InvalidAmount();
    error LiquidityOutOfRange();
    error ZeroShares();
    error ZeroWithdrawal();
    error InsufficientShares();
    error LiquiditySlippage();

    event LiquidityAdded(
        address indexed payer,
        address indexed recipient,
        uint256 amount0,
        uint256 amount1,
        uint256 shares
    );
    event LiquidityRemoved(
        address indexed owner,
        address indexed recipient,
        uint256 amount0,
        uint256 amount1,
        uint256 shares
    );

    event Bootstrap(address indexed provider, uint256 amount0, uint256 amount1);
    event Swap(
        address indexed payer,
        address indexed tokenIn,
        address indexed recipient,
        uint256 amountIn,
        uint256 amountOut
    );

    modifier nonReentrant() {
        if (entered) revert Reentrancy();
        entered = true;
        _;
        entered = false;
    }

    constructor(address first, address second, uint256 fee) {
        if (first == second || first.code.length == 0 || second.code.length == 0) {
            revert InvalidPair();
        }
        if (fee >= 10_000) revert InvalidFee();
        token0 = first;
        token1 = second;
        bootstrapAuthority = msg.sender;
        feeBps = fee;
        math = new ConstantProductMath();
    }

    function bootstrap(uint256 amount0, uint256 amount1) external nonReentrant {
        if (msg.sender != bootstrapAuthority) revert Unauthorized();
        if (bootstrapped) revert AlreadyBootstrapped();
        math.constantProduct(amount0, amount1); // Reuse P1-01 domain/zero validation.
        uint256 before0 = balance(token0, address(this));
        uint256 before1 = balance(token1, address(this));
        pullExact(token0, amount0);
        pullExact(token1, amount1);
        if (
            balance(token0, address(this)) != before0 + amount0
                || balance(token1, address(this)) != before1 + amount1
        ) {
            revert BalanceMismatch();
        }
        // Bootstrap follows successful transfers; lock protects all external interactions.
        reserve0 = amount0;
        reserve1 = amount1;
        bootstrapped = true;
        uint256 shares = sqrt(amount0 * amount1);
        totalSupply = shares;
        balanceOf[msg.sender] = shares;
        emit Bootstrap(msg.sender, amount0, amount1);
        emit LiquidityAdded(msg.sender, msg.sender, amount0, amount1, shares);
    }

    /// @notice Budgets are maxima; only ceil(shares * reserve / supply) is pulled.
    /// @dev Rounding favors existing LPs by less than one raw unit per token. No refunds.
    function addLiquidity(
        uint256 max0,
        uint256 max1,
        uint256 minShares,
        address recipient,
        uint256 deadline
    ) external nonReentrant returns (uint256 amount0, uint256 amount1, uint256 shares) {
        validateLiquidity(recipient, deadline);
        if (max0 == 0 || max1 == 0) revert InvalidAmount();
        if (max0 > MAX || max1 > MAX) revert LiquidityOutOfRange();
        uint256 supply = totalSupply;
        if (supply == 0) {
            // A fully redeemed pool may be reseeded. Old donations remain excluded.
            amount0 = max0;
            amount1 = max1;
            shares = sqrt(max0 * max1);
        } else {
            uint256 s0 = max0 * supply / reserve0;
            uint256 s1 = max1 * supply / reserve1;
            shares = s0 < s1 ? s0 : s1;
        }
        if (shares == 0) revert ZeroShares();
        if (shares < minShares) revert LiquiditySlippage();
        if (shares > MAX - supply) revert LiquidityOutOfRange();
        if (supply != 0) {
            amount0 = ceilDiv(shares * reserve0, supply);
            amount1 = ceilDiv(shares * reserve1, supply);
        }
        if (amount0 > MAX - reserve0 || amount1 > MAX - reserve1) {
            revert LiquidityOutOfRange();
        }
        LiquidityContext memory c = snapshot();
        reserve0 += amount0;
        reserve1 += amount1;
        totalSupply = supply + shares;
        balanceOf[recipient] += shares;
        pullExact(token0, amount0);
        pullExact(token1, amount1);
        if (
            balance(token0, address(this)) != c.before0 + amount0
                || balance(token1, address(this)) != c.before1 + amount1
        ) revert BalanceMismatch();
        emit LiquidityAdded(msg.sender, recipient, amount0, amount1, shares);
    }

    /// @notice Redeem only caller-owned shares. Each output must be positive; minima protect rounding.
    function removeLiquidity(
        uint256 shares,
        uint256 min0,
        uint256 min1,
        address recipient,
        uint256 deadline
    ) external nonReentrant returns (uint256 amount0, uint256 amount1) {
        validateLiquidity(recipient, deadline);
        if (shares == 0) revert InvalidAmount();
        if (shares > balanceOf[msg.sender]) revert InsufficientShares();
        amount0 = shares * reserve0 / totalSupply;
        amount1 = shares * reserve1 / totalSupply;
        if (amount0 == 0 || amount1 == 0) revert ZeroWithdrawal();
        if (amount0 < min0 || amount1 < min1) revert LiquiditySlippage();
        LiquidityContext memory c = snapshot();
        c.recipient0 = balance(token0, recipient);
        c.recipient1 = balance(token1, recipient);
        balanceOf[msg.sender] -= shares;
        totalSupply -= shares;
        reserve0 -= amount0;
        reserve1 -= amount1;
        safeCall(token0, abi.encodeCall(LabToken.transfer, (recipient, amount0)));
        safeCall(token1, abi.encodeCall(LabToken.transfer, (recipient, amount1)));
        if (
            balance(token0, address(this)) != c.before0 - amount0
                || balance(token1, address(this)) != c.before1 - amount1
                || balance(token0, recipient) != c.recipient0 + amount0
                || balance(token1, recipient) != c.recipient1 + amount1
        ) revert BalanceMismatch();
        emit LiquidityRemoved(msg.sender, recipient, amount0, amount1, shares);
    }

    function validateLiquidity(address recipient, uint256 deadline) private view {
        if (!bootstrapped) revert NotBootstrapped();
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        if (block.timestamp > deadline) revert Expired();
    }

    function snapshot() private view returns (LiquidityContext memory c) {
        c.before0 = balance(token0, address(this));
        c.before1 = balance(token1, address(this));
        if (c.before0 < reserve0 || c.before1 < reserve1) revert BalanceMismatch();
    }

    function ceilDiv(uint256 n, uint256 d) private pure returns (uint256) {
        return n / d + (n % d == 0 ? 0 : 1);
    }

    /// @dev Binary search: sqrt(n) <= uint112.max; mid*mid is therefore below 2^224.
    function sqrt(uint256 n) private pure returns (uint256 low) {
        uint256 high = MAX;
        while (low < high) {
            uint256 mid = low + (high - low + 1) / 2;
            if (mid * mid <= n) low = mid;
            else high = mid - 1;
        }
    }

    function swapExactInput(
        address input,
        uint256 grossIn,
        uint256 minOut,
        address recipient,
        uint256 deadline
    ) external nonReentrant returns (uint256 output) {
        if (!bootstrapped) revert NotBootstrapped();
        if (input != token0 && input != token1) revert InvalidToken();
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        if (block.timestamp > deadline) revert Expired();
        bool zeroForOne = input == token0;
        SwapContext memory c;
        c.outputToken = zeroForOne ? token1 : token0;
        (c.nextIn, c.nextOut, output) = math.transition(
            grossIn,
            zeroForOne ? reserve0 : reserve1,
            zeroForOne ? reserve1 : reserve0,
            feeBps,
            minOut
        );
        c.beforeIn = balance(input, address(this));
        c.beforeOut = balance(c.outputToken, address(this));
        if (
            c.beforeIn < (zeroForOne ? reserve0 : reserve1)
                || c.beforeOut < (zeroForOne ? reserve1 : reserve0)
        ) {
            revert BalanceMismatch();
        }
        c.recipientBefore = balance(c.outputToken, recipient);
        // CEI for swaps; every later failure rolls these effects back with token changes.
        reserve0 = zeroForOne ? c.nextIn : c.nextOut;
        reserve1 = zeroForOne ? c.nextOut : c.nextIn;
        pullExact(input, grossIn);
        safeCall(c.outputToken, abi.encodeCall(LabToken.transfer, (recipient, output)));
        if (
            balance(input, address(this)) != c.beforeIn + grossIn
                || balance(c.outputToken, address(this)) != c.beforeOut - output
                || balance(c.outputToken, recipient) != c.recipientBefore + output
        ) revert BalanceMismatch();
        emit Swap(msg.sender, input, recipient, grossIn, output);
    }

    /// @notice Donations stay surplus; deficits fail closed, never silently resynchronize reserves.
    function surplus() external view returns (uint256 surplus0, uint256 surplus1) {
        uint256 actual0 = balance(token0, address(this));
        uint256 actual1 = balance(token1, address(this));
        if (actual0 < reserve0 || actual1 < reserve1) revert BalanceMismatch();
        return (actual0 - reserve0, actual1 - reserve1);
    }

    function pullExact(address token, uint256 amount) private {
        uint256 poolBefore = balance(token, address(this));
        uint256 payerBefore = balance(token, msg.sender);
        safeCall(token, abi.encodeCall(LabToken.transferFrom, (msg.sender, address(this), amount)));
        uint256 poolAfter = balance(token, address(this));
        uint256 payerAfter = balance(token, msg.sender);
        if (
            poolAfter < poolBefore || poolAfter - poolBefore != amount || payerAfter > payerBefore
                || payerBefore - payerAfter != amount
        ) {
            revert BalanceMismatch();
        }
    }

    function balance(address token, address owner) private view returns (uint256) {
        return LabToken(token).balanceOf(owner);
    }

    function safeCall(address token, bytes memory data) private {
        (bool success, bytes memory result) = token.call(data);
        if (
            !success
                || (result.length != 0
                    && (result.length != 32 || abi.decode(result, (uint256)) != 1))
        ) {
            revert TransferFailed();
        }
    }
}
