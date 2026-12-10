// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {MockAggregatorV3} from "./helpers/MockAggregatorV3.sol";
import {
    ChainlinkOracleAdapter as Adapter
} from "../../src/tradeguard/oracle/ChainlinkOracleAdapter.sol";
import {IAggregatorV3Minimal} from "../../src/tradeguard/interfaces/IAggregatorV3Minimal.sol";

interface CLHookVm {
    function etch(address target, bytes calldata code) external;
}

/// P7-3a (p7-15): the UNCHANGED LiqSentryHook driven end to end (UniversalRouter -> PoolManager ->
/// hook -> adapter -> feed) by ChainlinkOracleAdapter. The fixture's hooks are bound (immutable) to
/// the mock adapter's address, so the Chainlink adapter's runtime code (immutables included) is
/// etched there; base/quote are the same tokens, so the hook's orientation check still holds.
contract ChainlinkOracleAdapterHookTest is TradeGuardFixture {
    CLHookVm private constant clvm =
        CLHookVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function _install(bool w0) private returns (MockAggregatorV3 f) {
        f = new MockAggregatorV3(8);
        Adapter ad = new Adapter(address(f), 8, MAX_AGE, address(weth), address(w0 ? above : below));
        clvm.etch(address(oracleFor(w0)), address(ad).code);
    }

    function test_hook_withChainlinkAdapter_fresh_stale_broken_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            bool w0 = i == 0;
            Market memory m = hooked(w0);
            MockAggregatorV3 f = _install(w0);

            // fresh, 8-decimal answer at the pool price (floored to 1e-8 USD): swap executes
            uint256 p = poolP18(m);
            f.setRound(int256(p / 1e10), block.timestamp);
            eq(routerSwap(m, true, true, 0.01 ether).fee, 1000, "fresh feed: 10 bps tier");

            // age == maxAge + 1: the adapter's StaleOraclePrice reaches the trader via the hook
            uint256 stale = block.timestamp - MAX_AGE - 1;
            f.setRound(int256(poolP18(m) / 1e10), stale);
            expectSwapRevert(
                m,
                true,
                true,
                0.01 ether,
                abi.encodeWithSelector(
                    Adapter.StaleOraclePrice.selector, stale, block.timestamp, MAX_AGE
                ),
                "stale feed blocks the swap"
            );

            // feed read reverts: typed OracleReadFailed, no fallback price
            f.setRoundRevert();
            expectSwapRevert(
                m,
                false,
                true,
                10e6,
                abi.encodeWithSelector(
                    Adapter.OracleReadFailed.selector, IAggregatorV3Minimal.latestRoundData.selector
                ),
                "reverting feed blocks the swap"
            );

            // answer <= 0
            f.setRound(0, block.timestamp);
            expectSwapRevert(
                m,
                true,
                true,
                0.01 ether,
                abi.encodeWithSelector(Adapter.BadOraclePrice.selector, int256(0)),
                "zero answer blocks the swap"
            );
        }
    }
}
