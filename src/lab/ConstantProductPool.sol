// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductMath} from "./ConstantProductMath.sol";

interface LabToken {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice Test-only custody lab. Bootstrap funds have NO LP shares or redemption path.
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
        emit Bootstrap(msg.sender, amount0, amount1);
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
            !success || (result.length != 0 && (result.length != 32 || !abi.decode(result, (bool))))
        ) {
            revert TransferFailed();
        }
    }
}
