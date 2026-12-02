// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {
    ChainlinkOracleAdapter as Adapter
} from "../../src/tradeguard/oracle/ChainlinkOracleAdapter.sol";
import {IAggregatorV3Minimal} from "../../src/tradeguard/interfaces/IAggregatorV3Minimal.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {OracleAdapterContract} from "./helpers/OracleAdapterContract.sol";
import {MockAggregatorV3} from "./helpers/MockAggregatorV3.sol";
import {TGAssert} from "./helpers/TGAssert.sol";

interface CLVm {
    function etch(address target, bytes calldata code) external;
}

/// P7-3a (p7-15), case a: ChainlinkOracleAdapter against the shared freshness contract of pp7-05
/// (I-02 / LIM-11), exactly like MockPriceOracleAdapterContractTest.
/// The adapter's own immutable maxAge is a CEILING on the caller's maxAge (effective =
/// min(caller, adapter); stricter only). The suite varies the caller's maxAge in [1, 30 days], so
/// this instance is built with a 30-day ceiling: inside that range the caller's maxAge decides,
/// which is what the suite pins. The ceiling itself is tested in ChainlinkOracleAdapterTest.
contract ChainlinkOracleAdapterContractTest is OracleAdapterContract {
    uint256 private constant ADAPTER_MAX_AGE = 30 days;
    MockAggregatorV3 private feed;
    Adapter private a;

    function setUp() public override {
        super.setUp();
        feed = new MockAggregatorV3(8);
        a = new Adapter(address(feed), 8, ADAPTER_MAX_AGE, address(0xE7), address(0x05DC));
    }

    function _adapter() internal view override returns (IPriceOracle) {
        return a;
    }

    function _writeRound(uint256 updatedAt) internal override {
        feed.setRound(300000000000, updatedAt);
    }

    function _expectedPrice18() internal pure override returns (uint256) {
        return 3000e18;
    }
}

/// P7-3a (p7-15), cases b..g: every reject branch has a NEGATIVE test with the exact typed error
/// and a POSITIVE test at the nearest valid input; the check order of Master Spec §8.2.2 is pinned
/// by inputs that violate two checks at once.
contract ChainlinkOracleAdapterTest is TGAssert {
    CLVm private constant clvm = CLVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 private constant T = 100_000;
    uint256 private constant MAX_AGE = 3600;
    uint256 private constant P_MAX = type(uint192).max;
    address private constant WETH = address(0xE7);
    address private constant USDC = address(0x05DC);
    bytes4 private constant LRD = IAggregatorV3Minimal.latestRoundData.selector;
    bytes4 private constant DEC = IAggregatorV3Minimal.decimals.selector;

    MockAggregatorV3 private feed;
    Adapter private a;

    function setUp() public {
        tgvm.warp(T);
        feed = new MockAggregatorV3(8);
        a = _deploy(feed, 8, MAX_AGE);
    }

    // ------------------------------------------------------------ helpers

    function _deploy(MockAggregatorV3 f, uint8 d, uint256 m) private returns (Adapter) {
        return new Adapter(address(f), d, m, WETH, USDC);
    }

    function _read() private view returns (uint256 p, uint256 u) {
        return a.latestPrice18(MAX_AGE);
    }

    function _expectOn(Adapter x, uint256 callerMaxAge, bytes memory err, string memory what)
        private
    {
        tgExpectRevert(address(x), abi.encodeCall(x.latestPrice18, (callerMaxAge)), err, what);
    }

    function _expect(bytes memory err, string memory what) private {
        _expectOn(a, MAX_AGE, err, what);
    }

    function _expectDeploy(
        address f,
        uint8 d,
        uint256 m,
        address b,
        address q,
        bytes memory err,
        string memory what
    ) private {
        try new Adapter(f, d, m, b, q) returns (Adapter) {
            revert TGNoRevert(what);
        } catch (bytes memory reason) {
            if (keccak256(reason) != keccak256(err)) revert TGWrongRevert(what, reason, err);
        }
    }

    function _readFailed() private pure returns (bytes memory) {
        return abi.encodeWithSelector(Adapter.OracleReadFailed.selector, LRD);
    }

    function _decFailed() private pure returns (bytes memory) {
        return abi.encodeWithSelector(Adapter.OracleReadFailed.selector, DEC);
    }

    function _stale(uint256 u, uint256 m) private view returns (bytes memory) {
        return abi.encodeWithSelector(Adapter.StaleOraclePrice.selector, u, block.timestamp, m);
    }

    // ============================================================ b) normalisation

    function test_normalize_8decimals_3000() public {
        feed.setRound(300000000000, T - 10);
        (uint256 p, uint256 u) = _read();
        tgEq(p, 3000e18, "3000.00000000 @8 -> 3000e18");
        tgEq(u, T - 10, "returns the source updatedAt");
    }

    function test_normalize_18decimals() public {
        MockAggregatorV3 f = new MockAggregatorV3(18);
        Adapter x = _deploy(f, 18, MAX_AGE);
        f.setRound(3000e18, T);
        (uint256 p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, 3000e18, "@18 is already O18");
        f.setRound(1, T);
        (p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, 1, "smallest positive answer @18 -> 1");
    }

    function test_normalize_6decimals() public {
        MockAggregatorV3 f = new MockAggregatorV3(6);
        Adapter x = _deploy(f, 6, MAX_AGE);
        f.setRound(3000e6, T);
        (uint256 p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, 3000e18, "3000.000000 @6 -> 3000e18");
        f.setRound(1, T);
        (p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, 1e12, "1 @6 -> 1e12");
    }

    function test_normalize_0decimals() public {
        MockAggregatorV3 f = new MockAggregatorV3(0);
        Adapter x = _deploy(f, 0, MAX_AGE);
        f.setRound(3000, T);
        (uint256 p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, 3000e18, "3000 @0 -> 3000e18");
    }

    function test_constructor_decimalsAbove18_rejected() public {
        MockAggregatorV3 f19 = new MockAggregatorV3(19);
        _expectDeploy(
            address(f19),
            19,
            MAX_AGE,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.DecimalsUnsupported.selector, uint8(19)),
            "expectedDecimals 19"
        );
        _expectDeploy(
            address(f19),
            255,
            MAX_AGE,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.DecimalsUnsupported.selector, uint8(255)),
            "expectedDecimals 255"
        );
        _expectDeploy(
            address(f19),
            8,
            MAX_AGE,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.OracleDecimalsMismatch.selector, uint8(19), uint8(8)),
            "feed reports 19, config 8"
        );
    }

    // ============================================================ c) constructor

    function test_constructor_valid_setsImmutables() public view {
        tgEq(uint160(a.feed()), uint160(address(feed)), "feed");
        tgEq(a.expectedDecimals(), 8, "expectedDecimals");
        tgEq(a.maxAge(), MAX_AGE, "maxAge");
        tgEq(uint160(a.baseToken()), uint160(WETH), "base = WETH");
        tgEq(uint160(a.quoteToken()), uint160(USDC), "quote = MockUSDC");
    }

    function test_constructor_zeroFeed_rejected() public {
        _expectDeploy(
            address(0),
            8,
            MAX_AGE,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.InvalidOracleConfig.selector),
            "feed = 0"
        );
    }

    function test_constructor_feedWithoutCode_rejected() public {
        address eoa = address(0xC0DE);
        _expectDeploy(
            eoa,
            8,
            MAX_AGE,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.FeedHasNoCode.selector, eoa),
            "feed has no code"
        );
    }

    function test_constructor_zeroMaxAge_rejected() public {
        _expectDeploy(
            address(feed),
            8,
            0,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.InvalidMaxAge.selector),
            "maxAge = 0"
        );
    }

    function test_constructor_decimalsMismatch_rejected() public {
        MockAggregatorV3 f18 = new MockAggregatorV3(18);
        _expectDeploy(
            address(f18),
            8,
            MAX_AGE,
            WETH,
            USDC,
            abi.encodeWithSelector(Adapter.OracleDecimalsMismatch.selector, uint8(18), uint8(8)),
            "feed 18 vs expected 8"
        );
    }

    function test_constructor_decimalsRevert_rejected() public {
        MockAggregatorV3 f = new MockAggregatorV3(8);
        f.setDecimalsRevert();
        _expectDeploy(address(f), 8, MAX_AGE, WETH, USDC, _decFailed(), "decimals() reverts");
    }

    function test_constructor_decimalsMalformed_rejected() public {
        MockAggregatorV3 f = new MockAggregatorV3(8);
        f.setDecimalsRaw("");
        _expectDeploy(address(f), 8, MAX_AGE, WETH, USDC, _decFailed(), "decimals() empty");
        f.setDecimalsRaw(new bytes(31));
        _expectDeploy(address(f), 8, MAX_AGE, WETH, USDC, _decFailed(), "decimals() 31 bytes");
        f.setDecimalsRaw(abi.encode(uint256(8), uint256(0)));
        _expectDeploy(address(f), 8, MAX_AGE, WETH, USDC, _decFailed(), "decimals() 64 bytes");
        f.setDecimalsRaw(abi.encode(uint256(256 + 8)));
        _expectDeploy(address(f), 8, MAX_AGE, WETH, USDC, _decFailed(), "decimals() > uint8");
        f.setDecimalsRaw(abi.encode(uint256(8)));
        Adapter x = _deploy(f, 8, MAX_AGE);
        tgEq(x.expectedDecimals(), 8, "control: well-formed raw 32-byte uint8 accepted");
    }

    /// p7-16 (kills mutant M34): decimals() REVERTS with exactly one well-formed word (8). Size and
    /// value look valid; only the call's success flag says the read failed.
    function test_constructor_decimalsRevertsWithWellFormedWord_rejected() public {
        MockAggregatorV3 f = new MockAggregatorV3(8);
        f.setDecimalsRevertRaw(abi.encode(uint256(8)));
        _expectDeploy(
            address(f), 8, MAX_AGE, WETH, USDC, _decFailed(), "decimals() reverts with 32-byte 8"
        );
    }

    function test_constructor_badTokens_rejected() public {
        bytes memory e = abi.encodeWithSelector(Adapter.InvalidOracleConfig.selector);
        _expectDeploy(address(feed), 8, MAX_AGE, address(0), USDC, e, "base = 0");
        _expectDeploy(address(feed), 8, MAX_AGE, WETH, address(0), e, "quote = 0");
        _expectDeploy(address(feed), 8, MAX_AGE, WETH, WETH, e, "base == quote");
    }

    // ============================================================ d) checks, in §8.2.2 order

    function test_badPrice_zero_negative_min_rejected() public {
        feed.setRound(0, T);
        _expect(abi.encodeWithSelector(Adapter.BadOraclePrice.selector, int256(0)), "zero");
        feed.setRound(-1, T);
        _expect(abi.encodeWithSelector(Adapter.BadOraclePrice.selector, int256(-1)), "-1");
        feed.setRound(type(int256).min, T);
        _expect(
            abi.encodeWithSelector(Adapter.BadOraclePrice.selector, type(int256).min), "int256.min"
        );
        feed.setRound(1, T);
        (uint256 p,) = _read();
        tgEq(p, 1e10, "control: answer 1 @8 -> 1e10");
    }

    function test_noTimestamp_rejected() public {
        feed.setRound(300000000000, 0);
        _expect(abi.encodeWithSelector(Adapter.NoOracleTimestamp.selector), "updatedAt = 0");
        _expectOn(
            a,
            type(uint256).max,
            abi.encodeWithSelector(Adapter.NoOracleTimestamp.selector),
            "updatedAt = 0 even with caller maxAge = 2^256-1"
        );
    }

    function test_future_rejected_beforeSubtraction() public {
        feed.setRound(300000000000, T + 1);
        _expect(abi.encodeWithSelector(Adapter.FutureOracleTimestamp.selector, T + 1, T), "now + 1");
        feed.setRound(300000000000, type(uint256).max);
        _expect(
            abi.encodeWithSelector(Adapter.FutureOracleTimestamp.selector, type(uint256).max, T),
            "2^256-1: a typed error, not an underflow panic"
        );
        feed.setRound(300000000000, T);
        (, uint256 u) = _read();
        tgEq(u, T, "control: updatedAt == now accepted");
    }

    function test_age_equalsMaxAge_accepted_onePast_stale() public {
        feed.setRound(300000000000, T - MAX_AGE);
        (uint256 p, uint256 u) = _read();
        tgEq(p, 3000e18, "age == maxAge: price");
        tgEq(u, T - MAX_AGE, "age == maxAge: updatedAt");
        feed.setRound(300000000000, T - MAX_AGE - 1);
        _expect(_stale(T - MAX_AGE - 1, MAX_AGE), "age == maxAge + 1");
    }

    function test_adapterMaxAge_isACeiling_onALaxerCaller() public {
        feed.setRound(300000000000, T - MAX_AGE - 1);
        _expectOn(a, 2 * MAX_AGE, _stale(T - MAX_AGE - 1, MAX_AGE), "caller 7200, adapter 3600");
        _expectOn(
            a, type(uint256).max, _stale(T - MAX_AGE - 1, MAX_AGE), "caller 2^256-1, adapter 3600"
        );
        feed.setRound(300000000000, T - MAX_AGE);
        (, uint256 u) = a.latestPrice18(2 * MAX_AGE);
        tgEq(u, T - MAX_AGE, "age == adapter maxAge with a laxer caller: accepted");
    }

    function test_callerMaxAge_stricterCallerWins() public {
        feed.setRound(300000000000, T - 601);
        _expectOn(a, 600, _stale(T - 601, 600), "caller 600 < adapter 3600");
        feed.setRound(300000000000, T - 600);
        (, uint256 u) = a.latestPrice18(600);
        tgEq(u, T - 600, "age == caller maxAge accepted");
    }

    function test_callerMaxAgeZero_rejected() public {
        feed.setRound(300000000000, T);
        _expectOn(a, 0, abi.encodeWithSelector(Adapter.InvalidMaxAge.selector), "caller maxAge 0");
    }

    function test_latestRoundData_revert_failsClosedTyped() public {
        feed.setRoundRevert();
        _expect(_readFailed(), "latestRoundData reverts");
    }

    /// p7-16 (kills mutant M14): latestRoundData() REVERTS with exactly 160 bytes of a fresh,
    /// positive, in-range round. Only the call's success flag tells it from a good read.
    function test_latestRoundData_revertsWithWellFormedRound_failsClosedTyped() public {
        feed.setRoundRevertRaw(abi.encode(uint256(5), int256(300000000000), T, T, uint256(5)));
        _expect(_readFailed(), "latestRoundData reverts with a well-formed 160-byte round");
        feed.setRoundRaw(abi.encode(uint256(5), int256(300000000000), T, T, uint256(5)));
        (uint256 p,) = _read();
        tgEq(p, 3000e18, "control: the same 160 bytes RETURNED are accepted");
    }

    function test_latestRoundData_malformedLength_failsClosedTyped() public {
        uint256[6] memory lens = [uint256(0), 32, 128, 159, 161, 192];
        for (uint256 i; i < lens.length; ++i) {
            bytes memory raw = new bytes(lens[i]);
            if (lens[i] >= 64) raw[63] = 0x01; // a positive answer where one would be
            feed.setRoundRaw(raw);
            _expect(_readFailed(), string.concat("returndata length ", _u(lens[i])));
        }
    }

    function test_latestRoundData_uint80FieldsOutOfRange_failsClosedTyped() public {
        feed.setRoundRaw(abi.encode(uint256(1) << 80, int256(300000000000), T, T, uint256(1)));
        _expect(_readFailed(), "roundId > uint80");
        feed.setRoundRaw(abi.encode(uint256(1), int256(300000000000), T, T, uint256(1) << 80));
        _expect(_readFailed(), "answeredInRound > uint80");
        feed.setRoundRaw(abi.encode(type(uint80).max, int256(300000000000), T, T, type(uint80).max));
        (uint256 p,) = _read();
        tgEq(p, 3000e18, "control: uint80.max ids accepted");
    }

    function test_latestRoundData_rawExact160_accepted() public {
        feed.setRoundRaw(abi.encode(uint256(5), int256(300000000000), T, T, uint256(5)));
        (uint256 p, uint256 u) = _read();
        tgEq(p, 3000e18, "raw 160-byte round: price");
        tgEq(u, T, "raw 160-byte round: updatedAt");
    }

    function test_feedCodeRemoved_failsClosedTyped() public {
        feed.setRound(300000000000, T);
        clvm.etch(address(feed), "");
        _expect(_readFailed(), "feed without code: empty returndata");
    }

    /// answeredInRound is deprecated upstream and NOT a validity condition (Spec §6.8.3, §8.2.2).
    /// If someone adds `answeredInRound >= roundId` this test turns red on purpose.
    function test_answeredInRound_isNotAValidityCondition() public {
        feed.setRoundFull(10, 300000000000, T, T, 3);
        (uint256 p,) = _read();
        tgEq(p, 3000e18, "answeredInRound < roundId still accepted");
        feed.setRoundFull(10, 300000000000, T, T, 0);
        (p,) = _read();
        tgEq(p, 3000e18, "answeredInRound = 0 still accepted");
    }

    function test_startedAt_isNotAValidityCondition() public {
        feed.setRoundFull(1, 300000000000, 0, T, 1);
        (uint256 p,) = _read();
        tgEq(p, 3000e18, "startedAt 0");
        feed.setRoundFull(1, 300000000000, T + 1000, T, 1);
        (p,) = _read();
        tgEq(p, 3000e18, "startedAt in the future (not used)");
    }

    function test_decimalsChangedAfterDeploy_rejectedOnRead() public {
        feed.setRound(300000000000, T);
        feed.setDecimals(18);
        _expect(
            abi.encodeWithSelector(Adapter.OracleDecimalsMismatch.selector, uint8(18), uint8(8)),
            "decimals 18 on read"
        );
        feed.setDecimalsRevert();
        _expect(_decFailed(), "decimals() reverts on read");
        feed.setDecimalsRaw(abi.encode(uint256(300)));
        _expect(_decFailed(), "decimals() > uint8 on read");
        feed.setDecimalsRevertRaw(abi.encode(uint256(8))); // p7-16, kills M34 on the read path
        _expect(_decFailed(), "decimals() reverts with a well-formed 32-byte 8 on read");
        feed.setDecimals(8);
        (uint256 p,) = _read();
        tgEq(p, 3000e18, "control: decimals back to 8");
    }

    /// Two violated checks at once: the earlier one in §8.2.2 order must be the reported error.
    function test_checkOrder_pinned() public {
        feed.setRound(0, 0);
        _expect(abi.encodeWithSelector(Adapter.BadOraclePrice.selector, int256(0)), "A<=0 & u=0");
        feed.setRound(-1, T + 5);
        _expect(abi.encodeWithSelector(Adapter.BadOraclePrice.selector, int256(-1)), "A<0 & future");
        feed.setRound(300000000000, 0);
        _expect(
            abi.encodeWithSelector(Adapter.NoOracleTimestamp.selector), "u=0 is not reported stale"
        );
        feed.setRound(300000000000, T + 5);
        feed.setDecimals(18);
        _expect(
            abi.encodeWithSelector(Adapter.FutureOracleTimestamp.selector, T + 5, T),
            "future & decimals drift"
        );
        feed.setRound(300000000000, T - MAX_AGE - 1);
        _expect(_stale(T - MAX_AGE - 1, MAX_AGE), "stale & decimals drift");
        feed.setRound(type(int256).max, T);
        _expect(
            abi.encodeWithSelector(Adapter.OracleDecimalsMismatch.selector, uint8(18), uint8(8)),
            "decimals drift & overflow"
        );
        feed.setDecimalsRevert();
        feed.setRoundRaw(new bytes(159));
        _expect(_readFailed(), "malformed round & decimals revert: round read first");
        _expectOn(
            a,
            0,
            abi.encodeWithSelector(Adapter.InvalidMaxAge.selector),
            "caller maxAge 0 before any feed read"
        );
    }

    // ============================================================ e) overflow

    function test_overflow_typed_8decimals() public {
        uint256 maxOk = P_MAX / 1e10;
        feed.setRound(int256(maxOk), T);
        (uint256 p,) = _read();
        tgEq(p, maxOk * 1e10, "largest answer @8 that fits P_MAX");
        feed.setRound(int256(maxOk + 1), T);
        _expect(
            abi.encodeWithSelector(
                Adapter.OraclePriceOverflow.selector, int256(maxOk + 1), uint8(8)
            ),
            "one past the bound"
        );
        feed.setRound(type(int256).max, T);
        _expect(
            abi.encodeWithSelector(
                Adapter.OraclePriceOverflow.selector, type(int256).max, uint8(8)
            ),
            "int256.max @8: typed, no wrap, no panic"
        );
    }

    function test_overflow_typed_0decimals_wouldOverflowUint256() public {
        MockAggregatorV3 f = new MockAggregatorV3(0);
        Adapter x = _deploy(f, 0, MAX_AGE);
        // int256.max * 1e18 > 2^256: the raw multiplication would overflow uint256 itself.
        f.setRound(type(int256).max, T);
        _expectOn(
            x,
            MAX_AGE,
            abi.encodeWithSelector(
                Adapter.OraclePriceOverflow.selector, type(int256).max, uint8(0)
            ),
            "int256.max @0"
        );
        uint256 maxOk = P_MAX / 1e18;
        f.setRound(int256(maxOk), T);
        (uint256 p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, maxOk * 1e18, "largest answer @0");
        f.setRound(int256(maxOk + 1), T);
        _expectOn(
            x,
            MAX_AGE,
            abi.encodeWithSelector(
                Adapter.OraclePriceOverflow.selector, int256(maxOk + 1), uint8(0)
            ),
            "one past the bound @0"
        );
    }

    function test_overflow_typed_18decimals() public {
        MockAggregatorV3 f = new MockAggregatorV3(18);
        Adapter x = _deploy(f, 18, MAX_AGE);
        f.setRound(int256(P_MAX), T);
        (uint256 p,) = x.latestPrice18(MAX_AGE);
        tgEq(p, P_MAX, "P_MAX @18");
        f.setRound(int256(P_MAX + 1), T);
        _expectOn(
            x,
            MAX_AGE,
            abi.encodeWithSelector(Adapter.OraclePriceOverflow.selector, int256(P_MAX + 1), 18),
            "P_MAX + 1 @18"
        );
    }

    // ============================================================ f) immutability, no admin

    /// The complete external surface, read from the dispatcher in the deployed runtime code.
    function test_selectorSet_isExactlyTheReadOnlySurface() public view {
        bytes4[] memory got = _dispatcherSelectors(address(a).code);
        bytes4[6] memory want = [
            IPriceOracle.latestPrice18.selector,
            IPriceOracle.baseToken.selector,
            IPriceOracle.quoteToken.selector,
            a.feed.selector,
            a.maxAge.selector,
            a.expectedDecimals.selector
        ];
        tgEq(got.length, want.length, "dispatcher has exactly 6 selectors");
        for (uint256 i; i < want.length; ++i) {
            bool found;
            for (uint256 j; j < got.length; ++j) {
                if (got[j] == want[i]) found = true;
            }
            tgCheck(found, "expected read-only selector present in the dispatcher");
        }
    }

    function test_runtimeCode_hasNoStateWriteOrValueCallOpcodes() public view {
        bytes memory code = address(a).code;
        (bool[256] memory seen) = _opcodes(code);
        tgCheck(!seen[0x55], "no SSTORE");
        tgCheck(!seen[0x5d], "no TSTORE");
        tgCheck(!seen[0xf0] && !seen[0xf5], "no CREATE / CREATE2");
        tgCheck(!seen[0xf1] && !seen[0xf2], "no CALL / CALLCODE");
        tgCheck(!seen[0xf4], "no DELEGATECALL (no proxy, no upgrade)");
        tgCheck(!seen[0xff], "no SELFDESTRUCT");
        for (uint256 op = 0xa0; op <= 0xa4; ++op) {
            tgCheck(!seen[op], "no LOG (no events)");
        }
        tgCheck(seen[0xfa], "positive control: STATICCALL present");
        // positive control for the scanner itself: the mock feed has setters, so SSTORE is found
        (bool[256] memory feedOps) = _opcodes(address(feed).code);
        tgCheck(feedOps[0x55], "scanner control: SSTORE found in the mock feed");
        // PUSH1 1 PUSH1 0 SSTORE; and the same 0x55 hidden in a PUSH immediate must NOT count
        tgCheck(_opcodesRaw(hex"6001600055")[0x55], "scanner control: raw SSTORE");
        tgCheck(!_opcodesRaw(hex"6155005000")[0x55], "scanner control: PUSH2 0x5500 skipped");
    }

    function test_adminSelectors_absent_noFallback() public {
        string[13] memory sigs = [
            "owner()",
            "setFeed(address)",
            "setMaxAge(uint256)",
            "setExpectedDecimals(uint8)",
            "transferOwnership(address)",
            "renounceOwnership()",
            "upgradeTo(address)",
            "upgradeToAndCall(address,bytes)",
            "initialize()",
            "setRound(int256,uint8,uint256)",
            "setUpdater(address)",
            "pause()",
            "setPrice(uint256)"
        ];
        for (uint256 i; i < sigs.length; ++i) {
            (bool ok, bytes memory r) =
                address(a).call(abi.encodeWithSelector(bytes4(keccak256(bytes(sigs[i]))), 1));
            tgCheck(!ok && r.length == 0, string.concat("absent: ", sigs[i]));
        }
        tgvm.deal(address(this), 1 ether);
        (bool sent,) = address(a).call{value: 1}("");
        tgCheck(!sent, "no receive(): plain ETH transfer reverts");
    }

    // ============================================================ g) fuzz

    /// Exact model of the adapter: every input either yields the model's price or the model's
    /// exact typed error; a success is never 0, never above P_MAX.
    function testFuzz_readMatchesModel(
        int256 ans,
        uint8 dSeed,
        uint256 u,
        uint256 callerMaxAge,
        uint256 adapterMaxAge,
        uint64 nowSeed
    ) public {
        uint8 d = dSeed % 19;
        adapterMaxAge = 1 + adapterMaxAge % (30 days);
        if (callerMaxAge % 8 == 0) callerMaxAge = 0;
        else if (callerMaxAge % 8 != 1) callerMaxAge = 1 + callerMaxAge % (60 days);
        uint256 nowTs = 100 days + nowSeed % 1e10;
        tgvm.warp(nowTs);
        if (u % 4 != 0) u = nowTs - u % (2 * adapterMaxAge + 2) + 1;
        uint256 bound = P_MAX / 10 ** (18 - uint256(d));
        if (ans > 0 && uint256(ans) % 3 != 0) ans = int256(1 + uint256(ans) % (bound + 2));

        MockAggregatorV3 f = new MockAggregatorV3(d);
        Adapter x = _deploy(f, d, adapterMaxAge);
        f.setRound(ans, u);

        (bool wantOk, bytes memory wantErr, uint256 wantP) =
            _model(ans, d, u, nowTs, callerMaxAge, adapterMaxAge, bound);
        (bool ok, bytes memory r) =
            address(x).staticcall(abi.encodeCall(x.latestPrice18, (callerMaxAge)));
        tgEqBool(ok, wantOk, "accepted <=> model accepts");
        if (ok) {
            (uint256 p, uint256 gotU) = abi.decode(r, (uint256, uint256));
            tgEq(p, wantP, "price == answer * 10^(18-d)");
            tgEq(gotU, u, "updatedAt passed through");
            tgCheck(p >= 1 && p <= P_MAX, "price in [1, 2^192-1]");
        } else {
            tgCheck(keccak256(r) == keccak256(wantErr), "exact typed error of the model");
        }
    }

    /// Arbitrary 5-word returndata (ids masked or not): price in range or a typed revert only.
    function testFuzz_rawRound_isPriceOrTypedRevert(
        uint256 w0,
        uint256 w1,
        uint256 w2,
        uint256 w3,
        uint256 w4,
        uint8 shape
    ) public {
        if (shape % 2 == 0) w0 = uint80(w0);
        if (shape % 3 != 0) w4 = uint80(w4);
        if (shape % 5 != 0) w3 = T - w3 % (2 * MAX_AGE);
        bytes memory raw = abi.encode(w0, w1, w2, w3, w4);
        if (shape % 7 == 0) raw = abi.encodePacked(raw, bytes1(0x00));
        feed.setRoundRaw(raw);
        (bool ok, bytes memory r) =
            address(a).staticcall(abi.encodeCall(a.latestPrice18, (MAX_AGE)));
        if (ok) {
            (uint256 p,) = abi.decode(r, (uint256, uint256));
            tgCheck(p >= 1 && p <= P_MAX, "price in [1, 2^192-1]");
            tgEq(p, w1 * 1e10, "price == answer * 1e10");
        } else {
            tgCheck(r.length >= 4, "typed error, never an empty revert");
            bytes4 s = bytes4(r);
            tgCheck(
                s == Adapter.OracleReadFailed.selector || s == Adapter.BadOraclePrice.selector
                    || s == Adapter.NoOracleTimestamp.selector
                    || s == Adapter.FutureOracleTimestamp.selector
                    || s == Adapter.StaleOraclePrice.selector
                    || s == Adapter.OraclePriceOverflow.selector,
                "one of the adapter's typed errors"
            );
        }
    }

    function testFuzz_decimalsDrift_rejectedOnRead(uint8 d2) public {
        feed.setRound(300000000000, T);
        feed.setDecimals(d2);
        if (d2 == 8) {
            (uint256 p,) = _read();
            tgEq(p, 3000e18, "same decimals: accepted");
        } else {
            _expect(
                abi.encodeWithSelector(Adapter.OracleDecimalsMismatch.selector, d2, uint8(8)),
                "decimals drift rejected"
            );
        }
    }

    // ------------------------------------------------------------ model and scanners

    function _model(
        int256 ans,
        uint8 d,
        uint256 u,
        uint256 nowTs,
        uint256 callerMaxAge,
        uint256 adapterMaxAge,
        uint256 bound
    ) private pure returns (bool, bytes memory, uint256) {
        if (callerMaxAge == 0) {
            return (false, abi.encodeWithSelector(Adapter.InvalidMaxAge.selector), 0);
        }
        if (ans <= 0) {
            return (false, abi.encodeWithSelector(Adapter.BadOraclePrice.selector, ans), 0);
        }
        if (u == 0) return (false, abi.encodeWithSelector(Adapter.NoOracleTimestamp.selector), 0);
        if (u > nowTs) {
            return
                (false, abi.encodeWithSelector(Adapter.FutureOracleTimestamp.selector, u, nowTs), 0);
        }
        uint256 eff = callerMaxAge < adapterMaxAge ? callerMaxAge : adapterMaxAge;
        if (nowTs - u > eff) {
            return
                (false, abi.encodeWithSelector(Adapter.StaleOraclePrice.selector, u, nowTs, eff), 0);
        }
        if (uint256(ans) > bound) {
            return (false, abi.encodeWithSelector(Adapter.OraclePriceOverflow.selector, ans, d), 0);
        }
        return (true, "", uint256(ans) * 10 ** (18 - uint256(d)));
    }

    /// Runtime code without the trailing CBOR metadata (its length is the last 2 bytes).
    function _stripMetadata(bytes memory code) private pure returns (bytes memory out) {
        uint256 n = code.length;
        if (n < 2) return code;
        uint256 meta = (uint256(uint8(code[n - 2])) << 8) | uint8(code[n - 1]);
        if (meta + 2 > n) return code;
        out = new bytes(n - meta - 2);
        for (uint256 i; i < out.length; ++i) {
            out[i] = code[i];
        }
    }

    function _opcodes(bytes memory code) private pure returns (bool[256] memory) {
        return _opcodesRaw(_stripMetadata(code));
    }

    /// Opcodes actually executed-as-instructions (PUSH immediates are skipped).
    function _opcodesRaw(bytes memory code) private pure returns (bool[256] memory seen) {
        for (uint256 i; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            seen[op] = true;
            if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
        }
    }

    /// Dispatcher selectors: PUSH4 immediates compared by EQ/GT/LT against the calldata selector
    /// (directly, or after one DUPn). Error selectors are PUSH4 followed by a shift, not compared.
    function _dispatcherSelectors(bytes memory runtime) private pure returns (bytes4[] memory s) {
        bytes memory code = _stripMetadata(runtime);
        bytes4[] memory tmp = new bytes4[](64);
        uint256 n;
        for (uint256 i; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            if (op == 0x63 && i + 5 < code.length) {
                bytes4 v = bytes4(
                    (uint32(uint8(code[i + 1])) << 24) | (uint32(uint8(code[i + 2])) << 16)
                        | (uint32(uint8(code[i + 3])) << 8) | uint32(uint8(code[i + 4]))
                );
                uint8 next = uint8(code[i + 5]);
                if (next >= 0x80 && next <= 0x8f && i + 6 < code.length) {
                    next = uint8(code[i + 6]);
                }
                if (next == 0x14 || next == 0x11 || next == 0x10) {
                    bool dup;
                    for (uint256 k; k < n; ++k) {
                        if (tmp[k] == v) dup = true;
                    }
                    if (!dup) tmp[n++] = v;
                }
            }
            if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
        }
        s = new bytes4[](n);
        for (uint256 k; k < n; ++k) {
            s[k] = tmp[k];
        }
    }

    function _u(uint256 v) private pure returns (string memory str) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) {
            ++len;
        }
        bytes memory b = new bytes(len);
        for (; v != 0; v /= 10) {
            b[--len] = bytes1(uint8(48 + v % 10));
        }
        return string(b);
    }
}
