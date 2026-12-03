// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {DeviationMath} from "../../src/tradeguard/libraries/DeviationMath.sol";

interface IRepinDecimals {
    function decimals() external view returns (uint8);
}

/// @title RepinCore: P7-3b part B (H1b) shared logic of the LiqSentry pool re-pin.
/// @dev TESTNET DEMO UTILITY, not production code. Self-review by the model family that wrote it,
///      NOT an independent review.
///
/// WHAT IT DOES. It pulls the pool price to the price derived from the REAL oracle and to nothing
/// else: there is no target-price input anywhere. The target is `targetSqrtPrice(oracle18, ...)`,
/// computed from `adapter.latestPrice18(hook.maxAge)`. A stale, invalid or reverting oracle makes
/// `read` revert (fail-closed): the script never guesses a price.
///
/// MECHANISM. An exact-input swap in the IMPROVING direction (toward the oracle) with
/// `sqrtPriceLimitX96 = target`. The hook's beforeSwap only checks the PRE-swap state, and an
/// improving swap is allowed at any deviation (a worsening one is blocked by design), so the swap
/// stops exactly at the target (no overshoot). UniversalRouter / V4Router expose no price limit, so
/// the demo uses v4-core's `PoolSwapTest` (it is a test helper, not an audited router).
///
/// COST (A-02). The tokens spent grow with the liquidity of OTHER providers between the pool price
/// and the target; an empty pool costs ~0. This is an operational measure, not a block: see
/// docs/deploy/RUNBOOK-R2-L3.md (written in H2) for the limits.
library RepinCore {
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;

    uint256 internal constant Q192 = uint256(1) << 192;
    uint256 internal constant DEFAULT_THRESHOLD_BPS = 20;
    uint256 internal constant SATURATED = type(uint256).max;

    error OracleUnavailable(bytes reason);
    error PoolNotInitialized();
    error WiringMismatch(string what);
    error TargetOutOfRange(uint256 sqrtPriceX96);
    error NothingToPull();
    error TargetNotReached(uint160 poolSqrtPriceX96, uint160 targetSqrtPriceX96);

    struct Plan {
        bool pull; // false = no-op (already within the threshold)
        bool zeroForOne; // direction of the pulling swap: target < pool
        bool wethIs0;
        uint8 wethDecimals;
        uint8 quoteDecimals;
        uint256 scale;
        uint256 maxAge;
        uint256 oracle18;
        uint256 updatedAt;
        uint160 poolSqrt;
        int24 poolTick;
        uint128 liquidity;
        PriceMath.Domain domain;
        uint256 poolP18; // exact only when domain == Inside, else 0
        uint256 deviationBps; // SATURATED when the pool price is outside the bounded domain
        uint160 target;
        int24 targetTick;
        uint256 thresholdBps;
        PoolKey key;
    }

    /// @notice floor(sqrt(n)); returns 0 for 0.
    function isqrt(uint256 n) internal pure returns (uint256 x) {
        x = n;
        uint256 y = n / 2 + 1;
        while (y < x) {
            x = y;
            y = (x + n / x) / 2;
        }
    }

    /// @notice Oracle canonical price (quote per WETH * 1e18) -> pool sqrtPriceX96 (floor).
    /// @dev WETH = currency0: S^2 = P18 * 2^192 / scale;  WETH = currency1: S^2 = 2^192 * scale / P18.
    ///      The result must lie in (MIN_SQRT_PRICE, 2^128 - 1]: strictly inside the v4 swap-limit
    ///      range and inside the hook's S domain; otherwise it reverts (never clamps).
    function targetSqrtPrice(uint256 p18, bool wethIs0, uint256 scale)
        internal
        pure
        returns (uint160)
    {
        if (p18 == 0 || p18 > PriceMath.P_MAX) revert TargetOutOfRange(p18);
        uint256 r = wethIs0 ? FullMath.mulDiv(p18, Q192, scale) : FullMath.mulDiv(Q192, scale, p18);
        uint256 s = isqrt(r);
        if (s <= TickMath.MIN_SQRT_PRICE || s > PriceMath.MAX_SQRT_PRICE_IN_DOMAIN) {
            revert TargetOutOfRange(s);
        }
        return uint160(s);
    }

    /// @notice Read-only plan from the live chain state. No transaction, no signer.
    /// @param adapterExpected the adapter address from the deploy manifest; must equal hook.oracle().
    function read(LiqSentryHook hook, address adapterExpected, uint256 thresholdBps)
        internal
        view
        returns (Plan memory p)
    {
        IPoolManager pm = hook.poolManager();
        IPriceOracle oracle = hook.oracle();
        if (address(oracle) != adapterExpected) {
            revert WiringMismatch("hook.oracle != manifest adapter");
        }
        p.key = hook.supportedKey();
        p.wethIs0 = hook.wethIsCurrency0();
        p.wethDecimals = IRepinDecimals(hook.weth()).decimals();
        p.quoteDecimals = IRepinDecimals(hook.quoteToken()).decimals();
        p.scale = PriceMath.scaleFor(p.wethDecimals, p.quoteDecimals);
        if (p.scale != hook.priceScale()) {
            revert WiringMismatch("hook.priceScale != 10^(18+wDec-qDec)");
        }
        p.maxAge = hook.maxAge();
        p.thresholdBps = thresholdBps;

        // Fail-closed: the same call the hook makes, with the hook's own maxAge.
        try oracle.latestPrice18(p.maxAge) returns (uint256 o18, uint256 updatedAt) {
            p.oracle18 = o18;
            p.updatedAt = updatedAt;
        } catch (bytes memory reason) {
            revert OracleUnavailable(reason);
        }

        PoolId id = p.key.toId();
        (p.poolSqrt, p.poolTick,,) = pm.getSlot0(id);
        if (p.poolSqrt == 0) revert PoolNotInitialized();
        p.liquidity = pm.getLiquidity(id);

        (p.domain, p.poolP18) = PriceMath.canonicalPrice18Saturating(p.poolSqrt, p.wethIs0, p.scale);
        if (p.domain == PriceMath.Domain.Inside) {
            p.deviationBps = DeviationMath.deviationBps(p.poolP18, p.oracle18);
        } else {
            p.poolP18 = 0;
            p.deviationBps = SATURATED;
        }

        p.target = targetSqrtPrice(p.oracle18, p.wethIs0, p.scale);
        p.targetTick = TickMath.getTickAtSqrtPrice(p.target);
        p.zeroForOne = p.target < p.poolSqrt;
        p.pull =
        !(p.poolSqrt == p.target || (p.deviationBps != SATURATED && p.deviationBps <= thresholdBps));
    }

    /// @notice The token the pulling swap spends (the input currency).
    function inputToken(Plan memory p) internal pure returns (address) {
        return Currency.unwrap(p.zeroForOne ? p.key.currency0 : p.key.currency1);
    }

    /// @notice The ONLY swap this module builds: exact-in, limit = the oracle-derived target.
    function swapParams(Plan memory p, uint256 maxIn) internal pure returns (SwapParams memory) {
        return SwapParams({
            zeroForOne: p.zeroForOne,
            amountSpecified: -SafeCast.toInt256(maxIn),
            sqrtPriceLimitX96: p.target
        });
    }

    /// @notice Sends the pulling swap through `t` (the caller must hold and have approved maxIn).
    function pull(PoolSwapTest t, Plan memory p, uint256 maxIn) internal returns (BalanceDelta) {
        if (!p.pull) revert NothingToPull();
        return t.swap(
            p.key,
            swapParams(p, maxIn),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        );
    }

    /// @notice After the swap: the pool must sit at the target or within the threshold of the oracle.
    function postCheck(LiqSentryHook hook, Plan memory p)
        internal
        view
        returns (uint160 sqrtAfter, uint256 devAfter)
    {
        (sqrtAfter,,,) = hook.poolManager().getSlot0(p.key.toId());
        (PriceMath.Domain d, uint256 p18) =
            PriceMath.canonicalPrice18Saturating(sqrtAfter, p.wethIs0, p.scale);
        devAfter =
            d == PriceMath.Domain.Inside ? DeviationMath.deviationBps(p18, p.oracle18) : SATURATED;
        if (!(sqrtAfter == p.target || (devAfter != SATURATED && devAfter <= p.thresholdBps))) {
            revert TargetNotReached(sqrtAfter, p.target);
        }
    }
}
