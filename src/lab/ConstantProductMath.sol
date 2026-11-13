// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Pure laboratory math, not a pool, custody contract, or Uniswap v4 quote engine.
contract ConstantProductMath {
    uint256 public constant MAX_RESERVE = type(uint112).max;
    uint256 public constant BPS = 10_000;

    error ZeroReserve();
    error ReserveOutOfRange();
    error ZeroAmount();
    error InputOutOfRange();
    error InvalidFee();
    error ZeroOutput();
    error SlippageExceeded();

    function constantProduct(uint256 reserveIn, uint256 reserveOut)
        external
        pure
        returns (uint256)
    {
        validateReserves(reserveIn, reserveOut);
        return reserveIn * reserveOut;
    }

    /// @notice Raw output units, rounded down once; a valid dust quote may return zero.
    /// @dev Scaled input and denominator <2^126, numerator <2^238 in this domain.
    function amountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut, uint256 feeBps)
        public
        pure
        returns (uint256)
    {
        validateReserves(reserveIn, reserveOut);
        if (amountIn == 0) revert ZeroAmount();
        // Also bounds the post-swap input reserve. Subtraction is safe after reserve validation.
        if (amountIn > MAX_RESERVE - reserveIn) revert InputOutOfRange();
        if (feeBps >= BPS) revert InvalidFee();
        uint256 scaledInput = amountIn * (BPS - feeBps);
        return scaledInput * reserveOut / (reserveIn * BPS + scaledInput);
    }

    /// @notice Pure reserve transition: gross input, including fees, stays in the input reserve.
    /// @dev Rejects dust execution; no storage writes or token transfers. k does not decrease
    /// across this transition, not across hypothetical liquidity removal or unrelated operations.
    function transition(
        uint256 amountIn,
        uint256 reserveIn,
        uint256 reserveOut,
        uint256 feeBps,
        uint256 minOut
    ) external pure returns (uint256 newReserveIn, uint256 newReserveOut, uint256 output) {
        output = amountOut(amountIn, reserveIn, reserveOut, feeBps);
        if (output == 0) revert ZeroOutput();
        if (output < minOut) revert SlippageExceeded();
        return (reserveIn + amountIn, reserveOut - output, output);
    }

    function validateReserves(uint256 reserveIn, uint256 reserveOut) private pure {
        if (reserveIn == 0 || reserveOut == 0) revert ZeroReserve();
        if (reserveIn > MAX_RESERVE || reserveOut > MAX_RESERVE) revert ReserveOutOfRange();
    }
}
