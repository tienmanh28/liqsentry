// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {PriceMath} from "./PriceMath.sol";
import {FeePolicy} from "./FeePolicy.sol";

/// @title DeviationMath — pool-vs-oracle deviation and swap direction (Master Spec §6.8.2/§8.2.2)
/// @notice Deviation D = |P18 - O18| * 10_000 / O18 basis points (exact rational).
///
/// Rounding rule: deviationBps() returns ceil(D), i.e. rounds UP.
/// Why up: every policy threshold T (guard M, fee 50/200) is an integer, and for any real x
/// `x <= T  <=>  ceil(x) <= T`. So comparing the ceiled value with `<=` is EXACTLY the
/// cross-product test `delta * 10_000 <= T * O18` from the spec. A floored value would let
/// 50.5 bps look like 50 bps and pick the cheaper fee tier (TH-023); ceil never under-reports.
library DeviationMath {
    uint256 internal constant BPS = 10_000;

    error PriceOutOfDomain(uint256 p18, uint256 o18);

    function _check(uint256 p18, uint256 o18) private pure {
        if (p18 == 0 || o18 == 0 || p18 > PriceMath.P_MAX || o18 > PriceMath.P_MAX) {
            revert PriceOutOfDomain(p18, o18);
        }
    }

    /// @notice ceil(|p18 - o18| * 10_000 / o18). Inputs in [1, 2^192-1] so delta*1e4 < 2^206.
    function deviationBps(uint256 p18, uint256 o18) internal pure returns (uint256) {
        _check(p18, o18);
        uint256 delta = p18 > o18 ? p18 - o18 : o18 - p18;
        uint256 n = delta * BPS;
        return n / o18 + (n % o18 == 0 ? 0 : 1);
    }

    /// @notice Spec form: delta * 10_000 <= maxBps * o18 (equality is within the limit).
    function withinLimit(uint256 p18, uint256 o18, uint256 maxBps) internal pure returns (bool) {
        _check(p18, o18);
        uint256 delta = p18 > o18 ? p18 - o18 : o18 - p18;
        return delta * BPS <= maxBps * o18;
    }

    /// @notice Does this swap push the CANONICAL price (quote per WETH) down?
    /// @dev sqrtPriceX96 is currency1/currency0; zeroForOne=true sells currency0, so
    ///      currency1/currency0 FALLS (Pool.sol:322-338) for exact-in AND exact-out alike.
    ///      WETH = currency0: canonical = c1/c0           -> decreases iff zeroForOne.
    ///      WETH = currency1: canonical = 1/(c1/c0)       -> decreases iff !zeroForOne.
    function decreasesCanonical(bool wethIsCurrency0, bool zeroForOne)
        internal
        pure
        returns (bool)
    {
        return wethIsCurrency0 == zeroForOne;
    }

    /// @notice Initial (marginal) direction moves P toward O. Equality is never "improving".
    /// @dev Describes the FIRST wei of the swap only; it says nothing about the post-swap price
    ///      (overshoot, TH-021/TH-049).
    function isImproving(uint256 p18, uint256 o18, bool decreases) internal pure returns (bool) {
        return decreases ? p18 > o18 : p18 < o18;
    }

    /// @notice Policy A: allowed iff within the limit OR initially improving.
    function swapAllowed(uint256 p18, uint256 o18, uint256 maxBps, bool decreases)
        internal
        pure
        returns (bool)
    {
        return withinLimit(p18, o18, maxBps) || isImproving(p18, o18, decreases);
    }

    /// @notice Outcome of the full TradeGuard price policy for one swap.
    enum Outcome {
        Allow,
        Worsening, // blocked: outside M (or saturated) and the initial direction moves away from O
        SideUncertain // out-of-domain spot, O18 not strictly on the inner side of the domain edge
    }

    /// @notice The hook's price policy in one place (pure, vector-testable).
    /// @param d / p18 from PriceMath.canonicalPrice18Saturating (p18 is a sentinel when outside).
    /// @param aboveFloor18, belowScale from PriceMath.outsideBounds for this orientation.
    /// @return outcome Allow, Worsening or SideUncertain.
    /// @return feePips LP fee for Allow (raw pips, no flag); 0 otherwise.
    /// @dev Inside: policy A guard on exact P18; fee by FeePolicy.feeForSwap (F-02: improving
    ///      pays 10 bps, otherwise the deviation tier). Outside (TH-025 fix, option A): the
    ///      deviation SATURATES — it counts as beyond every threshold (guard M and fee tiers), so
    ///      only the initially-improving direction may trade, at the improving fee. The side is used
    ///      only when it is certain: Above needs O18 < aboveFloor18, Below needs O18*2^64 >
    ///      belowScale; otherwise SideUncertain (fail-closed; unreachable for a sane reference).
    function decide(
        PriceMath.Domain d,
        uint256 p18,
        uint256 o18,
        uint256 maxBps,
        bool decreases,
        uint256 aboveFloor18,
        uint256 belowScale
    ) internal pure returns (Outcome outcome, uint24 feePips) {
        if (d == PriceMath.Domain.Inside) {
            bool improving = isImproving(p18, o18, decreases);
            if (!(improving || withinLimit(p18, o18, maxBps))) return (Outcome.Worsening, 0);
            return (Outcome.Allow, FeePolicy.feeForSwap(deviationBps(p18, o18), improving));
        }
        if (o18 == 0 || o18 > PriceMath.P_MAX) revert PriceOutOfDomain(p18, o18);
        bool poolAbove = d == PriceMath.Domain.Above;
        bool certain = poolAbove ? o18 < aboveFloor18 : (o18 << 64) > belowScale;
        if (!certain) return (Outcome.SideUncertain, 0);
        // pool above O: improving iff P decreases; pool below O: improving iff P increases.
        if (poolAbove != decreases) return (Outcome.Worsening, 0);
        // Saturated deviation is beyond every tier, but the only allowed swap is improving.
        return (Outcome.Allow, FeePolicy.feeForSwap(type(uint256).max, true));
    }
}
