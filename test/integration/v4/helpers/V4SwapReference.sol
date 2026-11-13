// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";

/// @dev Test-only independent reference for ONE in-range swap step of a static-fee, no-hook,
/// zero-protocol-fee v4 pool. It re-derives closed-form results from the concentrated-liquidity
/// formulas with explicit rounding directions; it never calls SwapMath/SqrtPriceMath and is never
/// a quote engine. FullMath is used only as trusted 512-bit integer arithmetic.
/// Callers MUST prove the single-step precondition (no initialized tick/word boundary reached).
library V4SwapReference {
    uint256 internal constant Q96 = uint256(1) << 96;
    uint256 internal constant Q128 = uint256(1) << 128;
    uint256 internal constant PIPS = 1_000_000;

    error ReferenceDomain();

    struct Step {
        uint256 consumed; // total input pulled from the trader, fee included
        uint256 fee; // LP fee portion of consumed input (protocol fee is zero in these fixtures)
        uint256 amountOut; // output credited to the trader, rounded down
        uint160 sqrtAfter; // resulting sqrtPriceX96
        uint256 feeGrowthDelta; // floor(fee * 2^128 / L) for the input currency
    }

    /// Exact input that does NOT reach the step target: all input is consumed.
    function exactInput(
        uint160 sqrtP,
        uint128 liquidity,
        uint256 amountIn,
        bool zeroForOne,
        uint24 fee
    ) internal pure returns (Step memory s) {
        if (liquidity == 0 || sqrtP == 0 || sqrtP > type(uint128).max) {
            revert ReferenceDomain();
        }
        uint256 lessFee = (amountIn * (PIPS - fee)) / PIPS;
        s.consumed = amountIn;
        s.fee = amountIn - lessFee;
        uint256 l96 = uint256(liquidity) << 96;
        uint256 next;
        if (zeroForOne) {
            // token0 in: sqrtQ = ceil(L*Q96*sqrtP / (L*Q96 + in*sqrtP)); price rounds UP (pool-favouring).
            next = FullMath.mulDivRoundingUp(l96, sqrtP, l96 + lessFee * sqrtP);
            s.amountOut = FullMath.mulDiv(liquidity, sqrtP - next, Q96);
        } else {
            // token1 in: sqrtQ = sqrtP + floor(in*Q96/L); price rounds DOWN (pool-favouring).
            next = uint256(sqrtP) + (lessFee * Q96) / liquidity;
            if (next > type(uint128).max) revert ReferenceDomain();
            s.amountOut = FullMath.mulDiv(l96, next - sqrtP, next * sqrtP);
        }
        s.sqrtAfter = SafeCast.toUint160(next);
        s.feeGrowthDelta = (s.fee * Q128) / liquidity;
    }

    /// Exact input bounded by a price limit inside the same step; mirrors the SwapMath branch
    /// selection (reach target vs exhaust input) from first principles.
    function exactInputWithLimit(
        uint160 sqrtP,
        uint128 liquidity,
        uint256 amountIn,
        bool zeroForOne,
        uint24 fee,
        uint160 limit
    ) internal pure returns (Step memory s, bool partialFill) {
        if (zeroForOne ? limit >= sqrtP : limit <= sqrtP) revert ReferenceDomain();
        if (limit > type(uint128).max) revert ReferenceDomain();
        uint256 lessFee = (amountIn * (PIPS - fee)) / PIPS;
        uint256 l96 = uint256(liquidity) << 96;
        uint256 toLimit = zeroForOne
            ? FullMath.mulDivRoundingUp(l96, uint256(sqrtP) - limit, uint256(sqrtP) * limit)
            : FullMath.mulDivRoundingUp(liquidity, uint256(limit) - sqrtP, Q96);
        if (lessFee < toLimit) {
            return (exactInput(sqrtP, liquidity, amountIn, zeroForOne, fee), false);
        }
        partialFill = true;
        s.fee = FullMath.mulDivRoundingUp(toLimit, fee, PIPS - fee);
        s.consumed = toLimit + s.fee;
        s.sqrtAfter = limit;
        s.amountOut = zeroForOne
            ? FullMath.mulDiv(liquidity, uint256(sqrtP) - limit, Q96)
            : FullMath.mulDiv(l96, uint256(limit) - sqrtP, uint256(limit) * sqrtP);
        s.feeGrowthDelta = (s.fee * Q128) / liquidity;
    }

    /// Exact OUTPUT that does not reach the step target: output is delivered exactly, the input is
    /// rounded UP and the fee is ceil(amountIn * fee / (1e6 - fee)). Added in P2-02.
    function exactOutput(
        uint160 sqrtP,
        uint128 liquidity,
        uint256 amountOut,
        bool zeroForOne,
        uint24 fee
    ) internal pure returns (Step memory s) {
        if (liquidity == 0 || sqrtP == 0 || sqrtP > type(uint128).max) {
            revert ReferenceDomain();
        }
        uint256 l96 = uint256(liquidity) << 96;
        uint256 next;
        uint256 amountIn;
        if (zeroForOne) {
            // token1 out: sqrt falls by ceil(out*Q96/L); token0 in rounds UP.
            uint256 drop = FullMath.mulDivRoundingUp(amountOut, Q96, liquidity);
            if (drop >= sqrtP) revert ReferenceDomain();
            next = uint256(sqrtP) - drop;
            amountIn = FullMath.mulDivRoundingUp(l96, uint256(sqrtP) - next, uint256(sqrtP) * next);
        } else {
            // token0 out: sqrtQ = ceil(L*Q96*sqrtP / (L*Q96 - out*sqrtP)); token1 in rounds UP.
            if (amountOut * sqrtP >= l96) revert ReferenceDomain();
            next = FullMath.mulDivRoundingUp(l96, sqrtP, l96 - amountOut * sqrtP);
            amountIn = FullMath.mulDivRoundingUp(liquidity, next - sqrtP, Q96);
        }
        s.fee = FullMath.mulDivRoundingUp(amountIn, fee, PIPS - fee);
        s.consumed = amountIn + s.fee;
        s.amountOut = amountOut;
        s.sqrtAfter = SafeCast.toUint160(next);
        s.feeGrowthDelta = (s.fee * Q128) / liquidity;
    }

    /// Token amounts owed for adding `liquidity` to an in-range position [sa, sb] at price sp.
    /// Both round UP against the depositor; ceil(ceil(x/b)/a) == ceil(x/(a*b)).
    function depositInRange(uint160 sp, uint160 sa, uint160 sb, uint128 liquidity)
        internal
        pure
        returns (uint256 amount0, uint256 amount1)
    {
        if (!(sa < sp && sp < sb) || sb > type(uint128).max) revert ReferenceDomain();
        amount0 = FullMath.mulDivRoundingUp(uint256(liquidity) << 96, sb - sp, uint256(sb) * sp);
        amount1 = FullMath.mulDivRoundingUp(liquidity, sp - sa, Q96);
    }

    /// Fees owed to a position whose liquidity was constant while fee growth increased by `growth`.
    function feesOwed(uint256 growth, uint128 liquidity) internal pure returns (uint256) {
        return FullMath.mulDiv(growth, liquidity, Q128);
    }
}
