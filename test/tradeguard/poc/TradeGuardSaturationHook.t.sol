// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardTH025Base} from "./TradeGuardTH025Base.sol";
import {LiqSentryHook} from "../../../src/tradeguard/LiqSentryHook.sol";
import {PriceMath} from "../../../src/tradeguard/libraries/PriceMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// P4-09 — TH-025 fix through the live hook (UniversalRouter + PoolManager), the ABOVE side and the
/// side-certainty edge, both token orders. Buying WETH in an empty pool pushes canonical P above
/// the domain (WETH=c0: sqrtP MAX-1; WETH=c1: sqrtP MIN+1).
contract TradeGuardSaturationHookTest is TradeGuardTH025Base {
    uint256 private constant EDGE_C0 = (uint256(1) << 64) * 1e30; // aboveFloor18, WETH = c0
    uint256 private constant EDGE_C1 = 1e30 / (uint256(1) << 64); // floor(scale / 2^64), WETH = c1

    function _pushAbove(Market memory m) private {
        fund(stranger, 0, 1e6);
        swapIn(m, stranger, false, 1); // 1 raw MockUSDC, 0 tokens actually move
        (uint160 sp,,,) = reader.getSlot0(m.id);
        if (m.wethIs0) eq(sp, uint256(TickMath.MAX_SQRT_PRICE) - 1, "sqrtP at MAX-1");
        else eq(sp, uint256(TickMath.MIN_SQRT_PRICE) + 1, "sqrtP at MIN+1");
    }

    function _above(bool w0) private {
        Market memory m = hooked(w0);
        uint256 o = poolP18(m);
        setOracle18(w0, o);
        _pushAbove(m);
        expectSwapRevert(
            m,
            false,
            true,
            1e6,
            abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, P18_ABOVE, o),
            "above: buying WETH (P up) is worsening"
        );
        fund(stranger, 1 ether, 0);
        eq(swapIn(m, stranger, true, 1e15), 1000, "above: selling WETH allowed at 10 bps (F-02)");
    }

    function test_saturated_above_sellAllowed_buyBlocked_wethIs0() public {
        _above(true);
    }

    function test_saturated_above_sellAllowed_buyBlocked_wethIs1() public {
        _above(false);
    }

    /// WETH = c0, spot above the domain: the side is certain only while O18 < 2^64 * 1e30.
    function test_saturated_sideCertaintyEdge_wethIs0() public {
        Market memory m = hooked(true);
        setOracle18(true, poolP18(m));
        _pushAbove(m);
        (uint160 sp,,,) = reader.getSlot0(m.id);
        setOracle18(true, EDGE_C0);
        expectSwapRevert(
            m,
            true,
            true,
            1e15,
            abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, sp),
            "O18 == aboveFloor: side uncertain, fail-closed"
        );
        setOracle18(true, EDGE_C0 - 1);
        fund(stranger, 1 ether, 0);
        eq(swapIn(m, stranger, true, 1e15), 1000, "O18 == aboveFloor - 1: certain, allowed");
    }

    /// WETH = c1, spot below the domain (sell to MAX-1): certain only while O18 > 1e30 / 2^64.
    function test_saturated_sideCertaintyEdge_wethIs1() public {
        Market memory m = hooked(false);
        setOracle18(false, poolP18(m));
        sellWethToLimit(m, stranger, 1);
        (uint160 sp,,,) = reader.getSlot0(m.id);
        eq(sp, uint256(TickMath.MAX_SQRT_PRICE) - 1, "sqrtP at MAX-1");
        setOracle18(false, EDGE_C1);
        expectSwapRevert(
            m,
            false,
            true,
            1e6,
            abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, sp),
            "O18 == floor(scale/2^64): side uncertain, fail-closed"
        );
        setOracle18(false, EDGE_C1 + 1);
        fund(stranger, 0, 1e6);
        eq(swapIn(m, stranger, false, 1e3), 1000, "O18 just above: certain, buy allowed");
    }
}
