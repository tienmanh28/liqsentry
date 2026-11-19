// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {DeviationMath} from "../../src/tradeguard/libraries/DeviationMath.sol";
import {FeePolicy} from "../../src/tradeguard/libraries/FeePolicy.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {TradeGuardVectors as V} from "./vectors/TradeGuardVectors.sol";
import {TGAssert} from "./helpers/TGAssert.sol";

/// @dev External wrapper so library reverts can be observed as call results.
contract TradeGuardMathHarness {
    function price(uint160 s, bool c0, uint8 dw, uint8 dq) external pure returns (uint256) {
        return PriceMath.canonicalPrice18(s, c0, PriceMath.scaleFor(dw, dq));
    }

    function oracle(uint256 a, uint8 d) external pure returns (uint256) {
        return PriceMath.normalizeOracle(a, d);
    }

    function dev(uint256 p, uint256 o) external pure returns (uint256) {
        return DeviationMath.deviationBps(p, o);
    }

    function within(uint256 p, uint256 o, uint256 m) external pure returns (bool) {
        return DeviationMath.withinLimit(p, o, m);
    }
}

/// P4-01 — pure TradeGuard math. Three independent checks:
///  1. fixed vectors produced by an exact-rational Python reference (reference/…py, --check in CI);
///  2. named boundaries 49/50/51, 199/200/201 bps, +/-1 P18 unit, domain edges, both orders;
///  3. fuzz properties that re-derive each result from its DEFINITION with a 512-bit compare
///     written here (not FullMath), so a wrong scale/orientation in PriceMath cannot hide.
contract TradeGuardMathTest is TGAssert {
    TradeGuardMathHarness private h;
    uint256 private constant O = 3000e18;
    uint256 private constant Q192 = 1 << 192;
    uint256 private constant P_MAX = type(uint192).max;
    uint256 private constant SCALE_18_6 = 1e30;

    function setUp() public {
        h = new TradeGuardMathHarness();
    }

    // ============================================================ independent vectors

    function test_vectors_price_matchPythonFractionsReference() public view {
        V.PriceCase[] memory c = V.priceCases();
        for (uint256 i; i < c.length; ++i) {
            try h.price(
                c[i].sqrtPriceX96, c[i].wethIsCurrency0, c[i].wethDecimals, c[i].quoteDecimals
            ) returns (
                uint256 p
            ) {
                tgCheck(c[i].ok, "reference says domain reject");
                tgEq(p, c[i].p18, "P18 vs reference");
            } catch (bytes memory reason) {
                tgCheck(!c[i].ok, "unexpected revert");
                tgCheck(bytes4(reason) == PriceMath.PriceDomainUnsupported.selector, "domain error");
            }
        }
    }

    function test_vectors_oracle_matchPythonFractionsReference() public view {
        V.OracleCase[] memory c = V.oracleCases();
        for (uint256 i; i < c.length; ++i) {
            try h.oracle(c[i].answer, c[i].decimals) returns (uint256 o) {
                tgCheck(c[i].ok, "reference says reject");
                tgEq(o, c[i].o18, "O18 vs reference");
            } catch {
                tgCheck(!c[i].ok, "unexpected oracle revert");
            }
        }
    }

    function test_vectors_deviationFeeDirection_matchPythonFractionsReference() public pure {
        V.DevCase[] memory c = V.devCases();
        for (uint256 i; i < c.length; ++i) {
            uint256 p = c[i].p18;
            uint256 o = c[i].o18;
            tgEq(DeviationMath.deviationBps(p, o), c[i].ceilBps, "ceil bps");
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(p, o)), c[i].feePips, "fee pips");
            tgEqBool(DeviationMath.withinLimit(p, o, 50), c[i].within50, "within 50");
            tgEqBool(DeviationMath.withinLimit(p, o, 200), c[i].within200, "within 200");
            tgEqBool(DeviationMath.isImproving(p, o, true), c[i].improvingIfDecreases, "dec");
            tgEqBool(DeviationMath.isImproving(p, o, false), c[i].improvingIfIncreases, "inc");
            uint256 dv = DeviationMath.deviationBps(p, o);
            tgEq(
                FeePolicy.feeForSwap(dv, DeviationMath.isImproving(p, o, true)),
                c[i].swapFeeIfDecreases,
                "F-02 swap fee (decreasing)"
            );
            tgEq(
                FeePolicy.feeForSwap(dv, DeviationMath.isImproving(p, o, false)),
                c[i].swapFeeIfIncreases,
                "F-02 swap fee (increasing)"
            );
        }
    }

    // ============================================================ named fee boundaries

    function _p(uint256 tenthsOfBps, bool above) private pure returns (uint256) {
        uint256 d = O * tenthsOfBps / 100_000;
        return above ? O + d : O - d;
    }

    function test_fee_49_50_51_bps_bothSides() public pure {
        for (uint256 s; s < 2; ++s) {
            bool up = s == 0;
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(_p(490, up), O)), 1000, "49");
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(_p(500, up), O)), 1000, "50");
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(_p(510, up), O)), 3000, "51");
        }
    }

    function test_fee_199_200_201_bps_bothSides() public pure {
        for (uint256 s; s < 2; ++s) {
            bool up = s == 0;
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(_p(1990, up), O)), 3000, "199");
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(_p(2000, up), O)), 3000, "200");
            tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(_p(2010, up), O)), 6000, "201");
        }
    }

    /// 50.5 bps must NOT be floored into the 10 bps tier (TH-023).
    function test_fee_fractional_50point5_isMidTier_notFlooredToLow() public pure {
        uint256 p = _p(505, true);
        tgEq(DeviationMath.deviationBps(p, O), 51, "ceil(50.5)");
        tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(p, O)), 3000, "50.5 -> 30 bps");
        tgCheck(!DeviationMath.withinLimit(p, O, 50), "50.5 is outside 50");
    }

    /// One P18 unit (1e-18 MockUSDC/WETH) past a threshold changes the tier.
    function test_fee_onePriceUnitPastThreshold_changesTier() public pure {
        tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(3015e18, O)), 1000, "exactly 50");
        tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(3015e18 + 1, O)), 3000, "50 + 1 unit");
        tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(3060e18, O)), 3000, "exactly 200");
        tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(3060e18 + 1, O)), 6000, "200 + 1 unit");
        tgEq(FeePolicy.feeFor(DeviationMath.deviationBps(2940e18 - 1, O)), 6000, "-200 - 1 unit");
    }

    function test_fee_zeroAndHugeDeviation() public pure {
        tgEq(FeePolicy.feeFor(0), 1000, "zero deviation");
        tgEq(FeePolicy.feeFor(type(uint256).max), 6000, "max deviation");
        tgEq(DeviationMath.deviationBps(P_MAX, 1), (P_MAX - 1) * 10_000, "max ratio exact");
    }

    // ============================================================ guard threshold M

    function test_guard_threshold_equalityIsWithin_plusOneUnitIsOutside() public pure {
        // M = 200 bps fixture: 3060e18 is exactly 200 bps above 3000e18.
        tgCheck(DeviationMath.withinLimit(3060e18, O, 200), "200 == M within");
        tgCheck(!DeviationMath.withinLimit(3060e18 + 1, O, 200), "M + 1 unit outside");
        tgCheck(DeviationMath.withinLimit(2940e18, O, 200), "-200 == M within");
        tgCheck(!DeviationMath.withinLimit(2940e18 - 1, O, 200), "-(M + 1 unit) outside");
    }

    /// Policy A table (§8.2.2) for both token orders x both zeroForOne values.
    function test_direction_table_bothOrders_bothDirections() public pure {
        uint256 high = 3300e18; // 1000 bps above oracle
        uint256 low = 2700e18; // 1000 bps below
        // WETH = currency0: zeroForOne sells WETH => canonical P decreases.
        tgCheck(DeviationMath.decreasesCanonical(true, true), "c0 WETH, zfo=true decreases");
        tgCheck(!DeviationMath.decreasesCanonical(true, false), "c0 WETH, zfo=false increases");
        // WETH = currency1: zeroForOne sells MockUSDC (buys WETH) => canonical P increases.
        tgCheck(!DeviationMath.decreasesCanonical(false, true), "c1 WETH, zfo=true increases");
        tgCheck(DeviationMath.decreasesCanonical(false, false), "c1 WETH, zfo=false decreases");

        for (uint256 i; i < 4; ++i) {
            bool wethIs0 = i < 2;
            bool zfo = i % 2 == 0;
            bool dec = DeviationMath.decreasesCanonical(wethIs0, zfo);
            // pool HIGH: only a decreasing swap (sell WETH) is allowed outside M.
            tgEqBool(DeviationMath.swapAllowed(high, O, 200, dec), dec, "high: sell-WETH only");
            // pool LOW: only an increasing swap (buy WETH) is allowed.
            tgEqBool(DeviationMath.swapAllowed(low, O, 200, dec), !dec, "low: buy-WETH only");
            // within M: both directions.
            tgCheck(DeviationMath.swapAllowed(3010e18, O, 200, dec), "within: allowed");
            tgCheck(DeviationMath.swapAllowed(O, O, 200, dec), "equal: allowed");
        }
        tgCheck(!DeviationMath.isImproving(O, O, true), "equality is not improving (dec)");
        tgCheck(!DeviationMath.isImproving(O, O, false), "equality is not improving (inc)");
    }

    // ============================================================ domain / reverts

    function test_price_domainEdges_bothOrders() public {
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.price, (TickMath.MIN_SQRT_PRICE, true, 18, 6)),
            abi.encodeWithSelector(
                PriceMath.PriceDomainUnsupported.selector, TickMath.MIN_SQRT_PRICE
            ),
            "MIN, WETH c0 => P18 == 0"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.price, (TickMath.MIN_SQRT_PRICE, false, 18, 6)),
            abi.encodeWithSelector(
                PriceMath.PriceDomainUnsupported.selector, TickMath.MIN_SQRT_PRICE
            ),
            "MIN, WETH c1 => P18 > P_MAX"
        );
        uint160 cap = type(uint128).max;
        tgEq(
            h.price(cap, true, 18, 6), 18446744073709551615999999999999999999891579782751, "cap c0"
        );
        tgEq(h.price(cap, false, 18, 6), 54210108624, "cap c1");
        // 2^128 rejected BEFORE squaring (no overflow panic).
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.price, (cap + 1, true, 18, 6)),
            abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, cap + 1),
            "cap + 1"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.price, (0, true, 18, 6)),
            abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, uint160(0)),
            "zero sqrt price"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.price, (uint160(1) << 96, true, 19, 6)),
            abi.encodeWithSelector(PriceMath.DecimalsUnsupported.selector, uint8(19)),
            "decimals 19"
        );
    }

    /// Swapping the token order with the reciprocal sqrt price yields the same canonical price
    /// up to floor rounding: catches an orientation bug (inverting P) in either branch.
    function test_price_tokenOrderSymmetry_fixture3000() public view {
        tgEq(h.price(4339505179874779489431522, true, 18, 6), 3000e18, "WETH c0 -> 3000");
        tgEq(h.price(1446501726624926496477173928747177, false, 18, 6), 3000e18, "WETH c1 -> 3000");
        // Wrong orientation flag on the same S gives a wildly different value (bug detector).
        tgCheck(
            h.price(4339505179874779489431522, false, 18, 6) != 3000e18, "flipped order differs"
        );
    }

    function test_deviation_rejectsZeroAndOutOfDomainPrices() public {
        bytes4 sel = DeviationMath.PriceOutOfDomain.selector;
        tgExpectRevert(
            address(h), abi.encodeCall(h.dev, (0, O)), abi.encodeWithSelector(sel, 0, O), "p=0"
        );
        tgExpectRevert(
            address(h), abi.encodeCall(h.dev, (O, 0)), abi.encodeWithSelector(sel, O, 0), "o=0"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.dev, (P_MAX + 1, O)),
            abi.encodeWithSelector(sel, P_MAX + 1, O),
            "p > P_MAX"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.within, (O, P_MAX + 1, 200)),
            abi.encodeWithSelector(sel, O, P_MAX + 1),
            "o > P_MAX"
        );
    }

    function test_oracle_normalize_specVectorAndBounds() public {
        tgEq(h.oracle(300000000000, 8), 3000e18, "spec: 3000.00000000 @ 8 decimals");
        tgEq(h.oracle(P_MAX, 18), P_MAX, "P_MAX @ 18");
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.oracle, (P_MAX + 1, 18)),
            abi.encodeWithSelector(
                PriceMath.OracleAnswerOutOfDomain.selector, P_MAX + 1, uint8(18)
            ),
            "P_MAX + 1"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.oracle, (0, 8)),
            abi.encodeWithSelector(PriceMath.OracleAnswerOutOfDomain.selector, 0, uint8(8)),
            "zero answer"
        );
        tgExpectRevert(
            address(h),
            abi.encodeCall(h.oracle, (1, 19)),
            abi.encodeWithSelector(PriceMath.DecimalsUnsupported.selector, uint8(19)),
            "19 decimals"
        );
    }

    // ============================================================ fuzz

    /// 512-bit product written independently of FullMath (Remco Bloemen's mulmod decomposition).
    function _mul512(uint256 a, uint256 b) private pure returns (uint256 hi, uint256 lo) {
        unchecked {
            uint256 mm = mulmod(a, b, type(uint256).max);
            lo = a * b;
            hi = mm - lo - (mm < lo ? 1 : 0);
        }
    }

    function _le512(uint256 ahi, uint256 alo, uint256 bhi, uint256 blo)
        private
        pure
        returns (bool)
    {
        return ahi < bhi || (ahi == bhi && alo <= blo);
    }

    function _lt512(uint256 ahi, uint256 alo, uint256 bhi, uint256 blo)
        private
        pure
        returns (bool)
    {
        return ahi < bhi || (ahi == bhi && alo < blo);
    }

    /// Floor DEFINITION: P18 = floor(N/D) <=> P18*D <= N < (P18+1)*D, for any S/decimals/order.
    /// c0: N = R*scale, D = 2^192. c1: N = 2^192*scale, D = R.
    function testFuzz_price_isExactFloorOfDefinition(uint160 s, bool c0, uint8 dw, uint8 dq)
        public
        view
    {
        dw = uint8(bound(dw, 0, 18));
        dq = uint8(bound(dq, 0, 18));
        s = uint160(bound(s, TickMath.MIN_SQRT_PRICE, type(uint128).max));
        uint256 scale = 10 ** (18 + uint256(dw) - dq);
        uint256 r = uint256(s) * s;
        (uint256 nhi, uint256 nlo) = c0 ? _mul512(r, scale) : _mul512(Q192, scale);
        uint256 den = c0 ? Q192 : r;
        try h.price(s, c0, dw, dq) returns (uint256 p) {
            tgCheck(p >= 1 && p <= P_MAX, "in domain");
            (uint256 ahi, uint256 alo) = _mul512(p, den);
            (uint256 bhi, uint256 blo) = _mul512(p + 1, den);
            tgCheck(_le512(ahi, alo, nhi, nlo), "P18*D <= N");
            tgCheck(_lt512(nhi, nlo, bhi, blo), "N < (P18+1)*D");
        } catch (bytes memory reason) {
            tgCheck(bytes4(reason) == PriceMath.PriceDomainUnsupported.selector, "domain sel");
            // Rejected only if the exact floor is 0 or exceeds P_MAX.
            (uint256 zhi, uint256 zlo) = _mul512(1, den); // floor == 0 <=> N < D
            (uint256 mhi, uint256 mlo) = _mul512(P_MAX + 1, den); // floor > P_MAX <=> N >= (P_MAX+1)*D
            tgCheck(_lt512(nhi, nlo, zhi, zlo) || _le512(mhi, mlo, nhi, nlo), "reject justified");
        }
    }

    /// Larger sqrtPrice => higher c1/c0 => P up if WETH=c0, down if WETH=c1 (orientation guard).
    function testFuzz_price_monotonicInSqrtPrice(uint160 a, uint160 b, bool c0) public view {
        a = uint160(bound(a, 1 << 80, type(uint128).max));
        b = uint160(bound(b, 1 << 80, type(uint128).max));
        if (a > b) (a, b) = (b, a);
        uint256 pa = h.price(a, c0, 18, 6);
        uint256 pb = h.price(b, c0, 18, 6);
        tgCheck(c0 ? pa <= pb : pa >= pb, "monotonic in the canonical orientation");
    }

    function testFuzz_oracle_normalizeExactOrRejected(uint256 a, uint8 d) public view {
        try h.oracle(a, d) returns (uint256 o) {
            tgCheck(d <= 18 && a > 0, "accepted only valid inputs");
            uint256 f = 10 ** (18 - uint256(d));
            tgEq(o / f, a, "exact scaling");
            tgEq(o % f, 0, "no remainder");
            tgCheck(o <= P_MAX, "bounded");
        } catch {
            tgCheck(d > 18 || a == 0 || a > P_MAX / 10 ** (18 - uint256(d)), "reject justified");
        }
    }

    /// ceil(D) <= M  <=>  delta*1e4 <= M*O for every integer M (why ceil is exact for policy).
    function testFuzz_deviation_ceilEquivalentToCrossProduct(uint256 p, uint256 o, uint256 m)
        public
        pure
    {
        p = bound(p, 1, P_MAX);
        o = bound(o, 1, P_MAX);
        m = bound(m, 0, 20_000);
        uint256 c = DeviationMath.deviationBps(p, o);
        uint256 delta = p > o ? p - o : o - p;
        tgEqBool(c <= m, delta * 10_000 <= m * o, "ceil vs cross-product");
        tgEqBool(DeviationMath.withinLimit(p, o, m), delta * 10_000 <= m * o, "withinLimit");
        // ceil definition: (c-1)*o < delta*1e4 <= c*o
        tgCheck(delta * 10_000 <= c * o, "upper");
        if (c > 0) tgCheck((c - 1) * o < delta * 10_000, "lower");
    }

    function testFuzz_fee_onlyThreeTiersAndMatchesThresholds(uint256 p, uint256 o) public pure {
        p = bound(p, 1, P_MAX);
        o = bound(o, 1, P_MAX);
        uint24 f = FeePolicy.feeFor(DeviationMath.deviationBps(p, o));
        tgCheck(f == 1000 || f == 3000 || f == 6000, "three tiers");
        bool in50 = DeviationMath.withinLimit(p, o, 50);
        bool in200 = DeviationMath.withinLimit(p, o, 200);
        tgEq(f, in50 ? 1000 : (in200 ? 3000 : 6000), "tier by cross-products");
    }

    /// F-02: an improving swap pays 10 bps at every deviation; a non-improving one pays the tier.
    function testFuzz_feeForSwap_improvingAlwaysLowest_otherwiseTier(uint256 p, uint256 o)
        public
        pure
    {
        p = bound(p, 1, P_MAX);
        o = bound(o, 1, P_MAX);
        uint256 dv = DeviationMath.deviationBps(p, o);
        for (uint256 k; k < 2; ++k) {
            bool dec = k == 0;
            bool imp = DeviationMath.isImproving(p, o, dec);
            uint24 f = FeePolicy.feeForSwap(dv, imp);
            tgEq(f, imp ? 1000 : FeePolicy.feeFor(dv), "improving -> 10 bps, else tier");
            tgCheck(f <= FeePolicy.feeFor(dv), "direction never raises the fee above the tier");
        }
    }

    /// Outside M exactly one direction is allowed; inside M both are; never "both blocked".
    function testFuzz_guard_neverBlocksBothDirections(uint256 p, uint256 o, uint256 m) public pure {
        p = bound(p, 1, P_MAX);
        o = bound(o, 1, P_MAX);
        m = bound(m, 1, 10_000);
        bool dec = DeviationMath.swapAllowed(p, o, m, true);
        bool inc = DeviationMath.swapAllowed(p, o, m, false);
        tgCheck(dec || inc, "some direction allowed");
        if (!DeviationMath.withinLimit(p, o, m)) {
            tgCheck(dec != inc, "outside M: exactly one direction");
            tgEqBool(dec, p > o, "outside M: the improving one");
        }
    }

    // ============================================================ util

    function bound(uint256 x, uint256 lo, uint256 hi) internal pure returns (uint256) {
        if (x >= lo && x <= hi) return x;
        uint256 size = hi - lo + 1;
        return lo + (x % size);
    }
}
