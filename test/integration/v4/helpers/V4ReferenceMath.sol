// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";

/// @dev P3-01R single reviewed reference for LP principal and swap-fee arithmetic, shared by the
/// P3 fixture, the stateful handler and the fee-oracle tests (previously duplicated).
///
/// Principal: exact rational amounts for liquidity L between sqrt prices pa < pb (Q64.96),
/// rounded up (deposits) or down (withdrawals). Nested division is exact for integers:
/// ceil(ceil(x/b)/a) == ceil(x/(a*b)) and floor(floor(x/b)/a) == floor(x/(a*b)), and avoids the
/// a*b product that overflowed for full-range positions (P301-T2).
///
/// Fees: re-derived from the PINNED v4-core SwapMath.computeSwapStep / Pool.swap definitions
/// (core 59d3ecf5), evaluated on inputs the test controls or observes independently (swap
/// input/output, ghost active liquidity, observed start/end price). They never read fee growth
/// or owed fees, which are the outputs under test. Valid for ONE swap step only:
///   - exact input that does not reach the step target: fee = x - floor(x * (1e6 - f) / 1e6);
///   - a step that reaches its target (price limit) and exact output:
///     fee = ceil(amountIn * f / (1e6 - f)), amountIn = rounded-up principal between prices;
///   - global fee growth += floor(fee * 2^128 / L) when L > 0, otherwise unchanged;
///   - owed = floor(sum(growth deltas while in range) * L_position / 2^128).
library V4ReferenceMath {
    uint256 internal constant Q96 = 1 << 96;
    uint256 internal constant Q128 = 1 << 128;
    uint256 internal constant PIPS = 1e6;

    function amount0(uint256 l, uint256 pa, uint256 pb, bool roundUp)
        internal
        pure
        returns (uint256)
    {
        if (pa >= pb) return 0;
        uint256 n = l << 96;
        if (!roundUp) return FullMath.mulDiv(n, pb - pa, pb) / pa;
        uint256 q = FullMath.mulDivRoundingUp(n, pb - pa, pb);
        return q / pa + (q % pa == 0 ? 0 : 1);
    }

    function amount1(uint256 l, uint256 pa, uint256 pb, bool roundUp)
        internal
        pure
        returns (uint256)
    {
        if (pa >= pb) return 0;
        return
            roundUp ? FullMath.mulDivRoundingUp(l, pb - pa, Q96) : FullMath.mulDiv(l, pb - pa, Q96);
    }

    /// Position principal at current sqrt price p for range [sa, sb] (clamped).
    function principal(uint256 l, uint256 p, uint256 sa, uint256 sb, bool roundUp)
        internal
        pure
        returns (uint256 a0, uint256 a1)
    {
        uint256 c = p < sa ? sa : p > sb ? sb : p;
        a0 = amount0(l, c, sb, roundUp);
        a1 = amount1(l, sa, c, roundUp);
    }

    /// Input principal a single step needs to move the price from p0 to p1 with liquidity l.
    function stepInput(uint256 l, uint256 p0, uint256 p1) internal pure returns (uint256) {
        return p1 < p0 ? amount0(l, p1, p0, true) : amount1(l, p0, p1, true);
    }

    function exactInFee(uint256 x, uint256 feePips) internal pure returns (uint256) {
        return x - FullMath.mulDiv(x, PIPS - feePips, PIPS);
    }

    function targetFee(uint256 amountIn, uint256 feePips) internal pure returns (uint256) {
        return FullMath.mulDivRoundingUp(amountIn, feePips, PIPS - feePips);
    }

    function growthDelta(uint256 fee, uint256 l) internal pure returns (uint256) {
        return l == 0 ? 0 : FullMath.mulDiv(fee, Q128, l);
    }

    /// Fee-growth accumulators wrap modulo 2^256 by design (unchecked in core).
    function owed(uint256 cumGrowth, uint256 l) internal pure returns (uint256) {
        return FullMath.mulDiv(cumGrowth, l, Q128);
    }
}
