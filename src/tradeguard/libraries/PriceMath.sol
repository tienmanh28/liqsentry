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
///      A spot outside this domain is never clamped into it: canonicalPrice18 (strict) reverts,
///      canonicalPrice18Saturating (used by the hook since the TH-025 fix, p4-09) reports the side.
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

    /// @notice Where the canonical spot price lies relative to the bounded domain.
    ///         Below: P18 would be 0 (P < 1e-18) or S beyond the cap with WETH = currency1.
    ///         Above: P18 > P_MAX, or S beyond the cap with WETH = currency0.
    enum Domain {
        Below,
        Inside,
        Above
    }

    /// @notice Canonical P18 from the pool spot price, SATURATING (never reverts) — TH-025 fix,
    ///         Owner decision 17/11/2026 option A.
    /// @param sqrtPriceX96 sqrt(raw currency1 / raw currency0) * 2^96 (TickMath.sol:52-55).
    /// @param wethIsCurrency0 true if WETH sorts below the quote token (WETH = currency0).
    /// @param scale scaleFor(wethDecimals, quoteDecimals).
    /// @return d Inside, or the side of the domain the canonical price lies on.
    /// @return p18 exact P18 when Inside; sentinel 0 (Below) or type(uint256).max (Above) otherwise.
    /// @dev Let R = S^2. raw1/raw0 = R / 2^192.
    ///      WETH = currency0: human quote per WETH = (R/2^192) * 10^(dW-dQ)
    ///                        => P18 = floor(R * scale / 2^192)          (P rises with S)
    ///      WETH = currency1: raw1/raw0 is WETH per quote, so invert first (exactly, as a ratio)
    ///                        => P18 = floor(2^192 * scale / R)          (P falls with S)
    ///      Floor is the only rounding; it is < 1e-18 quote units per WETH.
    ///      The side of an out-of-range S follows from the monotonic direction above, so it is
    ///      exact without squaring S (S is range-checked BEFORE squaring: no overflow).
    function canonicalPrice18Saturating(uint160 sqrtPriceX96, bool wethIsCurrency0, uint256 scale)
        internal
        pure
        returns (Domain d, uint256 p18)
    {
        if (sqrtPriceX96 < TickMath.MIN_SQRT_PRICE) {
            return wethIsCurrency0 ? (Domain.Below, 0) : (Domain.Above, type(uint256).max);
        }
        if (sqrtPriceX96 > MAX_SQRT_PRICE_IN_DOMAIN) {
            return wethIsCurrency0 ? (Domain.Above, type(uint256).max) : (Domain.Below, 0);
        }
        uint256 r = uint256(sqrtPriceX96) * uint256(sqrtPriceX96);
        // Quotients fit uint256: R*1e36/2^192 < 2^184 and 2^192*1e36/R <= 2^192*1e36/2^64 < 2^248.
        p18 = wethIsCurrency0 ? FullMath.mulDiv(r, scale, Q192) : FullMath.mulDiv(Q192, scale, r);
        if (p18 == 0) return (Domain.Below, 0);
        if (p18 > P_MAX) return (Domain.Above, type(uint256).max);
        d = Domain.Inside;
    }

    /// @notice Strict form: canonical P18 or revert PriceDomainUnsupported (bounded domain,
    ///         ARC-D02). Not used by the hook since the TH-025 fix; kept for callers that need an
    ///         exact in-domain price.
    function canonicalPrice18(uint160 sqrtPriceX96, bool wethIsCurrency0, uint256 scale)
        internal
        pure
        returns (uint256 p18)
    {
        Domain d;
        (d, p18) = canonicalPrice18Saturating(sqrtPriceX96, wethIsCurrency0, scale);
        if (d != Domain.Inside) revert PriceDomainUnsupported(sqrtPriceX96);
    }

    /// @notice Exact bounds of the canonical prices that are OUTSIDE the domain, for one pool
    ///         orientation. Used to decide whether an out-of-domain spot is certainly above or
    ///         below a reference price O18 (TH-025 saturation).
    /// @return aboveFloor18 every Above spot with S >= MIN_SQRT_PRICE has P*1e18 >= aboveFloor18
    ///         (attained).
    ///         WETH = c0: the smallest Above S is 2^128, P*1e18 = 2^256*scale/2^192 = 2^64*scale;
    ///         (P18 > P_MAX cannot happen inside the S cap for c0: max is < 2^64*1e36 < P_MAX).
    ///         WETH = c1: Above via P18 > P_MAX, so P*1e18 >= P_MAX + 1. The other c1 Above
    ///         branch (S < MIN_SQRT_PRICE) only gives P*1e18 >= ~2^128*scale, which is >= P_MAX + 1
    ///         only when scale >= 2^64 (true for 18/6, scale 1e30; false e.g. for 18/18). That branch
    ///         is unreachable in v4: initialize and swap keep slot0 S >= MIN_SQRT_PRICE.
    /// @return belowScale every Below spot has P*1e18 * 2^64 <= belowScale (WETH = c1: the largest
    ///         Below S beyond the cap is 2^128, P*1e18 = 2^192*scale/2^256 = scale/2^64; spots with
    ///         P18 == 0 have P*1e18 < 1, which the same test covers). WETH = c0: Below means
    ///         P18 == 0, i.e. P*1e18 < 1; belowScale = 0 makes any O18 >= 1 certain.
    function outsideBounds(bool wethIsCurrency0, uint256 scale)
        internal
        pure
        returns (uint256 aboveFloor18, uint256 belowScale)
    {
        // scale <= 1e36 < 2^120, so 2^64 * scale < 2^184.
        return wethIsCurrency0 ? (scale << 64, 0) : (P_MAX + 1, scale);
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
