// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {
    MockPriceOracleAdapter as Oracle
} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";
import {TGAssert} from "./helpers/TGAssert.sol";

/// P4-02 — every reject branch of the oracle adapter has a NEGATIVE test (exact typed error) and
/// a POSITIVE test at the nearest valid input. No branch may return a default/zero price.
contract MockPriceOracleAdapterTest is TGAssert {
    uint256 private constant T = 100_000;
    uint256 private constant MAX_AGE = 3600;
    uint256 private constant P_MAX = type(uint192).max;
    address private constant WETH = address(0xE7);
    address private constant USDC = address(0x05DC);
    address private updater = address(0xBEEF);
    Oracle private o;

    function setUp() public {
        tgvm.warp(T);
        o = new Oracle(WETH, USDC, 8, updater);
    }

    function _set(int256 a, uint8 d, uint256 u) private {
        tgvm.prank(updater);
        o.setRound(a, d, u);
    }

    function _read() private view returns (uint256 p, uint256 u) {
        return o.latestPrice18(MAX_AGE);
    }

    function _expect(bytes memory err, string memory what) private {
        tgExpectRevert(address(o), abi.encodeCall(o.latestPrice18, (MAX_AGE)), err, what);
    }

    // ------------------------------------------------------------ positive baseline

    function test_valid_normalizesExactly_andReportsUpdatedAt() public {
        _set(300000000000, 8, T - 10);
        (uint256 p, uint256 u) = _read();
        tgEq(p, 3000e18, "3000.00000000 @8 -> 3000e18");
        tgEq(u, T - 10, "updatedAt");
        tgEq(uint160(o.baseToken()), uint160(WETH), "base = WETH");
        tgEq(uint160(o.quoteToken()), uint160(USDC), "quote = MockUSDC");
    }

    function test_freshAdapter_hasNoDefaultPrice() public {
        // Never written: must revert, not return 0 or anything else.
        _expect(abi.encodeWithSelector(Oracle.BadOraclePrice.selector, int256(0)), "no round yet");
    }

    // ------------------------------------------------------------ BAD_PRICE (<= 0)

    function test_badPrice_zero_negative_min_rejected() public {
        _set(0, 8, T);
        _expect(abi.encodeWithSelector(Oracle.BadOraclePrice.selector, int256(0)), "zero");
        _set(-1, 8, T);
        _expect(abi.encodeWithSelector(Oracle.BadOraclePrice.selector, int256(-1)), "negative");
        _set(type(int256).min, 8, T);
        _expect(
            abi.encodeWithSelector(Oracle.BadOraclePrice.selector, type(int256).min), "int256.min"
        );
    }

    function test_badPrice_positive_smallestAnswerAccepted() public {
        _set(1, 8, T);
        (uint256 p,) = _read();
        tgEq(p, 1e10, "1 unit @8 decimals");
    }

    // ------------------------------------------------------------ NO_TIMESTAMP

    function test_noTimestamp_rejected() public {
        _set(300000000000, 8, 0);
        _expect(abi.encodeWithSelector(Oracle.NoOracleTimestamp.selector), "updatedAt == 0");
    }

    function test_noTimestamp_positive_timestampOneAccepted() public {
        tgvm.warp(1000);
        _set(300000000000, 8, 1);
        (, uint256 u) = o.latestPrice18(1000);
        tgEq(u, 1, "updatedAt = 1 with maxAge 999+");
    }

    // ------------------------------------------------------------ FUTURE_TIMESTAMP

    function test_futureTimestamp_rejected_beforeSubtraction() public {
        _set(300000000000, 8, T + 1);
        _expect(abi.encodeWithSelector(Oracle.FutureOracleTimestamp.selector, T + 1, T), "now + 1");
        _set(300000000000, 8, type(uint256).max);
        _expect(
            abi.encodeWithSelector(Oracle.FutureOracleTimestamp.selector, type(uint256).max, T),
            "uint max timestamp: typed error, no underflow panic"
        );
    }

    function test_futureTimestamp_positive_sameBlockAccepted() public {
        _set(300000000000, 8, T);
        (, uint256 u) = _read();
        tgEq(u, T, "updatedAt == now is fresh");
    }

    // ------------------------------------------------------------ STALE_PRICE (vm.warp)

    function test_stale_onePastMaxAge_rejected() public {
        _set(300000000000, 8, T - MAX_AGE - 1);
        _expect(
            abi.encodeWithSelector(Oracle.StaleOraclePrice.selector, T - MAX_AGE - 1, T, MAX_AGE),
            "age = maxAge + 1"
        );
    }

    function test_stale_becomesStaleAfterWarp() public {
        _set(300000000000, 8, T);
        _read(); // fresh now
        tgvm.warp(T + MAX_AGE); // age == maxAge: still fresh
        _read();
        tgvm.warp(T + MAX_AGE + 1);
        _expect(
            abi.encodeWithSelector(Oracle.StaleOraclePrice.selector, T, T + MAX_AGE + 1, MAX_AGE),
            "warped past maxAge"
        );
    }

    function test_stale_positive_ageEqualsMaxAgeAccepted() public {
        _set(300000000000, 8, T - MAX_AGE);
        (uint256 p,) = _read();
        tgEq(p, 3000e18, "age == maxAge accepted");
    }

    function test_maxAgeZero_rejected() public {
        _set(300000000000, 8, T);
        tgExpectRevert(
            address(o),
            abi.encodeCall(o.latestPrice18, (0)),
            abi.encodeWithSelector(Oracle.InvalidMaxAge.selector),
            "maxAge 0 is a config bug"
        );
    }

    // ------------------------------------------------------------ DECIMALS mismatch

    function test_decimalsMismatch_rejected_bothWays() public {
        _set(3000e18, 18, T);
        _expect(
            abi.encodeWithSelector(Oracle.OracleDecimalsMismatch.selector, uint8(18), uint8(8)),
            "feed says 18, config 8"
        );
        _set(3000, 0, T);
        _expect(
            abi.encodeWithSelector(Oracle.OracleDecimalsMismatch.selector, uint8(0), uint8(8)),
            "feed says 0, config 8"
        );
    }

    /// Without the check, 3000e18 read as 8 decimals would become 3e31 (1e10x too high):
    /// the guard would see every pool as 'far below' oracle. The error prevents that inversion.
    function test_decimalsMismatch_positive_matchingDecimalsAccepted() public {
        Oracle o18 = new Oracle(WETH, USDC, 18, updater);
        tgvm.prank(updater);
        o18.setRound(3000e18, 18, T);
        (uint256 p,) = o18.latestPrice18(MAX_AGE);
        tgEq(p, 3000e18, "18-decimal feed");
    }

    // ------------------------------------------------------------ OVERFLOW bound

    function test_overflow_onePastBound_rejected_atBoundAccepted() public {
        uint256 bound8 = P_MAX / 1e10;
        _set(int256(bound8), 8, T);
        (uint256 p,) = _read();
        tgEq(p, bound8 * 1e10, "largest accepted @8");
        _set(int256(bound8 + 1), 8, T);
        _expect(
            abi.encodeWithSelector(Oracle.OraclePriceOverflow.selector, int256(bound8 + 1), 8),
            "bound + 1"
        );
        _set(type(int256).max, 8, T);
        _expect(
            abi.encodeWithSelector(Oracle.OraclePriceOverflow.selector, type(int256).max, 8),
            "int256.max"
        );
    }

    // ------------------------------------------------------------ order of checks

    function test_order_badPriceReportedBeforeTimestampProblems() public {
        _set(-5, 8, T + 99);
        _expect(abi.encodeWithSelector(Oracle.BadOraclePrice.selector, int256(-5)), "price first");
        _set(1, 18, 0);
        _expect(abi.encodeWithSelector(Oracle.NoOracleTimestamp.selector), "timestamp before dec");
    }

    // ------------------------------------------------------------ config / authority

    function test_config_invalidConstructorArgs_rejected() public {
        bytes memory err = abi.encodeWithSelector(Oracle.InvalidOracleConfig.selector);
        _deployExpect(address(0), USDC, 8, updater, err, "zero base");
        _deployExpect(WETH, address(0), 8, updater, err, "zero quote");
        _deployExpect(WETH, WETH, 8, updater, err, "base == quote");
        _deployExpect(WETH, USDC, 19, updater, err, "decimals 19");
        _deployExpect(WETH, USDC, 8, address(0), err, "zero updater");
    }

    function _deployExpect(
        address b,
        address q,
        uint8 d,
        address u,
        bytes memory err,
        string memory what
    ) private {
        try new Oracle(b, q, d, u) returns (Oracle) {
            revert TGNoRevert(what);
        } catch (bytes memory reason) {
            if (keccak256(reason) != keccak256(err)) revert TGWrongRevert(what, reason, err);
        }
    }

    function test_setRound_onlyUpdater() public {
        address mallory = address(0xBAD);
        tgvm.prank(mallory);
        tgExpectRevert(
            address(o),
            abi.encodeCall(o.setRound, (1, 8, T)),
            abi.encodeWithSelector(Oracle.NotUpdater.selector, mallory),
            "stranger cannot write"
        );
    }

    // ------------------------------------------------------------ fuzz

    /// Valid region: the read MUST succeed with the exact value (proves the positive path is live).
    function testFuzz_read_validRoundAlwaysAccepted(uint256 a, uint8 d, uint256 age) public {
        d = uint8(d % 19);
        uint256 f = 10 ** (18 - uint256(d));
        a = 1 + a % (P_MAX / f);
        age = age % (MAX_AGE + 1);
        Oracle x = new Oracle(WETH, USDC, d, updater);
        tgvm.prank(updater);
        x.setRound(int256(a), d, T - age);
        (uint256 p, uint256 ts) = x.latestPrice18(MAX_AGE);
        tgEq(p, a * f, "exact O18");
        tgEq(ts, T - age, "updatedAt");
    }

    /// Any round either yields the exact normalization or one of the typed errors. Never 0.
    /// `mode` biases inputs toward the valid region so both outcomes are exercised every run.
    function testFuzz_read_exactOrTypedReject(int256 a, uint8 d, uint256 u, uint256 age, uint8 mode)
        public
    {
        d = uint8(d % 20);
        age = age % (MAX_AGE * 3);
        if (mode & 1 != 0) a = int256(1 + uint256(a) % 1e30); // positive, mostly in bound
        if (mode & 2 != 0) u = T - (u % (2 * MAX_AGE)); // past timestamps, fresh or stale
        uint8 expected = mode & 4 != 0 ? d % 19 : uint8(uint256(d) * 7 % 19);
        Oracle x = new Oracle(WETH, USDC, expected, updater);
        tgvm.prank(updater);
        x.setRound(a, d, u);
        tgvm.warp(T + age);
        try x.latestPrice18(MAX_AGE) returns (uint256 p, uint256 ts) {
            tgCheck(a > 0 && u != 0 && u <= block.timestamp, "valid round");
            tgCheck(block.timestamp - u <= MAX_AGE, "fresh");
            tgEq(d, x.expectedDecimals(), "decimals matched");
            tgEq(p, uint256(a) * 10 ** (18 - uint256(d)), "exact O18");
            tgCheck(p >= 1 && p <= P_MAX, "in domain");
            tgEq(ts, u, "timestamp passthrough");
        } catch (bytes memory reason) {
            bytes4 s = bytes4(reason);
            tgCheck(
                s == Oracle.BadOraclePrice.selector || s == Oracle.NoOracleTimestamp.selector
                    || s == Oracle.FutureOracleTimestamp.selector
                    || s == Oracle.StaleOraclePrice.selector
                    || s == Oracle.OracleDecimalsMismatch.selector
                    || s == Oracle.OraclePriceOverflow.selector,
                "typed error only"
            );
        }
    }
}
