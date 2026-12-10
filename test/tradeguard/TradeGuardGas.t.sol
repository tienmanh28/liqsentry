// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// Gas probe for LiqSentryHook.beforeSwap (p4-13 before/after). Each scenario is its own test with
/// the same access state: the oracle and the pool slot were already touched by the setup calls
/// (setOracle18 / poolP18), so the reads are WARM — this is not a first-swap-of-tx cold number.
/// Measured as gasleft() around a direct call pranked as the PoolManager; the number includes the
/// CALL overhead and is only meant for before/after comparison of the same scenario.
contract TradeGuardGasTest is TradeGuardFixture {
    event log_named_uint(string key, uint256 value);

    /// Pool placed `bps` away from the oracle (above or below), then one beforeSwap call.
    function _probe(bool wethIs0, uint256 bps, bool poolAbove, bool sellWeth, string memory name)
        private
        returns (uint256 used, uint24 fee)
    {
        Market memory m = hooked(wethIs0);
        uint256 p = poolP18(m);
        setOracle18(wethIs0, poolAbove ? p * 10_000 / (10_000 + bps) : p * 10_000 / (10_000 - bps));
        LiqSentryHook h = hookFor(wethIs0);
        bool zfo = wethIs0 ? sellWeth : !sellWeth;
        SwapParams memory sp = SwapParams({
            zeroForOne: zfo,
            amountSpecified: -1e16,
            sqrtPriceLimitX96: zfo ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
        });
        vm.prank(address(manager));
        uint256 g = gasleft();
        (,, fee) = h.beforeSwap(address(0), m.key, sp, "");
        used = g - gasleft();
        emit log_named_uint(name, used);
    }

    // zero deviation (within, not improving)
    function test_gas_w0_dev0_sell() public {
        _probe(true, 0, true, true, "gas.w0.dev0.sell");
    }

    function test_gas_w1_dev0_sell() public {
        _probe(false, 0, true, true, "gas.w1.dev0.sell");
    }

    // 100 bps above, sell WETH = improving inside M
    function test_gas_w0_dev100_improving() public {
        _probe(true, 100, true, true, "gas.w0.dev100.improving");
    }

    function test_gas_w1_dev100_improving() public {
        _probe(false, 100, true, true, "gas.w1.dev100.improving");
    }

    // 100 bps above, buy WETH = worsening inside M (allowed)
    function test_gas_w0_dev100_worsening() public {
        _probe(true, 100, true, false, "gas.w0.dev100.worsening");
    }

    function test_gas_w1_dev100_worsening() public {
        _probe(false, 100, true, false, "gas.w1.dev100.worsening");
    }

    // 300 bps above, sell WETH = improving outside M
    function test_gas_w0_dev300_improving() public {
        _probe(true, 300, true, true, "gas.w0.dev300.improving");
    }

    function test_gas_w1_dev300_improving() public {
        _probe(false, 300, true, true, "gas.w1.dev300.improving");
    }
}
