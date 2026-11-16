// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// @title PriceMath — canonical WETH price in 18-decimal fixed point (Master Spec §6.8.1/§8.2.1)
/// @notice Canonical price P = units of the quote token (MockUSDC) for ONE whole WETH.
///         P18 = floor(P * 1e18). Every value is an integer; there is no floating point anywhere.
/// @dev Bounded domain (ARC-D02, PROPOSED): MIN_SQRT_PRICE <= sqrtPriceX96 <= 2^128-1 and
///      1 <= P18 <= P_MAX = 2^192-1. Inside it S*S fits in uint256 EXACTLY, so the square is taken
///      before any rounding; FullMath.mulDiv keeps the 512-bit intermediate of the scaling step.
///      Pools outside this domain are rejected (liveness risk TH-025), never clamped.
library PriceMath {
    /// @dev Q192 = 2^192 = (2^96)^2, the fixed-point scale of sqrtPriceX96 squared.
    uint256 internal constant Q192 = 1 << 192;
    uint256 internal constant MAX_SQRT_PRICE_IN_DOMAIN = type(uint128).max;
    uint256 internal constant P_MAX = type(uint192).max;
    uint8 internal constant MAX_DECIMALS = 18;

    error PriceDomainUnsupported(uint160 sqrtPriceX96);
    error OracleAnswerOutOfDomain(uint256 answer, uint8 decimals);
    error DecimalsUnsupported(uint8 decimals);

    /// @notice 10^(18 + wethDecimals - quoteDecimals): the exponent folds the 1e18 output scale
    ///         and the decimal difference into ONE multiplication, so nothing is floored early.
    function scaleFor(uint8 wethDecimals, uint8 quoteDecimals) internal pure returns (uint256) {
        if (wethDecimals > MAX_DECIMALS) revert DecimalsUnsupported(wethDecimals);
        if (quoteDecimals > MAX_DECIMALS) revert DecimalsUnsupported(quoteDecimals);
        // 18 + w - q is in [0, 36] because both decimals are <= 18.
        return 10 ** (uint256(MAX_DECIMALS) + wethDecimals - quoteDecimals);
    }

    /// @notice Canonical P18 from the pool spot price.
    /// @param sqrtPriceX96 sqrt(raw currency1 / raw currency0) * 2^96 (TickMath.sol:52-55).
    /// @param wethIsCurrency0 true if WETH sorts below the quote token (WETH = currency0).
    /// @param scale scaleFor(wethDecimals, quoteDecimals).
    /// @dev Let R = S^2. raw1/raw0 = R / 2^192.
    ///      WETH = currency0: human quote per WETH = (R/2^192) * 10^(dW-dQ)
    ///                        => P18 = floor(R * scale / 2^192)
    ///      WETH = currency1: raw1/raw0 is WETH per quote, so invert first (exactly, as a ratio)
    ///                        => P18 = floor(2^192 * scale / R)
    ///      Floor is the only rounding; it is < 1e-18 quote units per WETH.
    function canonicalPrice18(uint160 sqrtPriceX96, bool wethIsCurrency0, uint256 scale)
        internal
        pure
        returns (uint256 p18)
    {
        // Range-check BEFORE squaring: S <= 2^128-1 => S*S < 2^256 (no overflow ever happens).
        if (sqrtPriceX96 < TickMath.MIN_SQRT_PRICE || sqrtPriceX96 > MAX_SQRT_PRICE_IN_DOMAIN) {
            revert PriceDomainUnsupported(sqrtPriceX96);
        }
        uint256 r = uint256(sqrtPriceX96) * uint256(sqrtPriceX96);
        // Quotients fit uint256: R*1e36/2^192 < 2^184 and 2^192*1e36/R <= 2^192*1e36/2^64 < 2^248.
        p18 = wethIsCurrency0 ? FullMath.mulDiv(r, scale, Q192) : FullMath.mulDiv(Q192, scale, r);
        if (p18 == 0 || p18 > P_MAX) revert PriceDomainUnsupported(sqrtPriceX96);
    }

    /// @notice Oracle answer with `decimals` fractional digits -> O18 (exact, no rounding).
    /// @dev Caller has already rejected answer <= 0 (signed feeds) and decimals mismatch.
    ///      O18 = answer * 10^(18-decimals); the bound is checked BEFORE the multiplication.
    function normalizeOracle(uint256 answer, uint8 decimals) internal pure returns (uint256) {
        if (decimals > MAX_DECIMALS) revert DecimalsUnsupported(decimals);
        uint256 factor = 10 ** (uint256(MAX_DECIMALS) - decimals);
        if (answer == 0 || answer > P_MAX / factor) {
            revert OracleAnswerOutOfDomain(answer, decimals);
        }
        return answer * factor;
    }
}
