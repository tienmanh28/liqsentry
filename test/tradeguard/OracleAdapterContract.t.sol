// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {OracleAdapterContract} from "./helpers/OracleAdapterContract.sol";
import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {
    MockPriceOracleAdapter as Oracle
} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";

interface OracleContractVm {
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
    function clearMockedCalls() external;
}

/// I-02: MockPriceOracleAdapter (8 decimals, Chainlink-shaped) against the adapter freshness
/// contract. A P7 adapter adds its own concrete suite the same way.
contract MockPriceOracleAdapterContractTest is OracleAdapterContract {
    address private constant UPDATER = address(0xBEEF);
    Oracle private o;

    function setUp() public override {
        super.setUp();
        o = new Oracle(address(0xE7), address(0x05DC), 8, UPDATER);
    }

    function _adapter() internal view override returns (IPriceOracle) {
        return o;
    }

    function _writeRound(uint256 updatedAt) internal override {
        tgvm.prank(UPDATER);
        o.setRound(3000e8, 8, updatedAt);
    }

    function _expectedPrice18() internal pure override returns (uint256) {
        return 3000e18;
    }
}

/// I-02 trust boundary, pinned: the hook does NOT re-check freshness. An adapter that returns a
/// stale `updatedAt` WITHOUT reverting is obeyed (the swap executes at the normal tier). This is
/// why every adapter must pass OracleAdapterContract. If the hook ever starts checking
/// `updatedAt` itself (I-02 option "check in the hook", an Owner decision), this test flips and
/// must be updated together with that change.
contract TradeGuardOracleTrustBoundaryTest is TradeGuardFixture {
    OracleContractVm private constant ovm =
        OracleContractVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function test_I02_hookObeysAdapter_staleUpdatedAtIsNotRechecked() public {
        for (uint256 i; i < 2; ++i) {
            bool w0 = i == 0;
            Market memory m = hooked(w0);
            uint256 p = poolP18(m);
            uint256 stale = block.timestamp - 10 * MAX_AGE; // far beyond maxAge
            // the real adapter refuses such a round ...
            setRound(w0, int256(p), ORACLE_DECIMALS, stale);
            expectSwapRevert(
                m,
                true,
                true,
                0.01 ether,
                abi.encodeWithSelector(
                    Oracle.StaleOraclePrice.selector, stale, block.timestamp, MAX_AGE
                ),
                "real adapter: stale round blocks the swap"
            );
            // ... a lax adapter returning the same stale updatedAt is NOT second-guessed
            ovm.mockCall(
                address(oracleFor(w0)),
                abi.encodeCall(IPriceOracle.latestPrice18, (MAX_AGE)),
                abi.encode(p, stale)
            );
            eq(routerSwap(m, true, true, 0.01 ether).fee, 1000, "lax adapter obeyed: 10 bps");
            ovm.clearMockedCalls();
        }
    }
}
