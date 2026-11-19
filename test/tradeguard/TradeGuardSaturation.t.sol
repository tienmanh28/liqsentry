// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {DeviationMath} from "../../src/tradeguard/libraries/DeviationMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {TradeGuardVectors as V} from "./vectors/TradeGuardVectors.sol";
import {TGAssert} from "./helpers/TGAssert.sol";

contract SaturationHarness {
    function strict(uint160 s, bool c0) external pure returns (uint256) {
        return PriceMath.canonicalPrice18(s, c0, 1e30);
    }

    function strictScale(uint160 s, bool c0, uint256 scale) external pure returns (uint256) {
        return PriceMath.canonicalPrice18(s, c0, scale);
    }
}

/// P4-09 — TH-025 fix (saturating domain), pure part.
///  1. 122 decision vectors from the exact-rational Python reference (domain side, certainty,
///     direction, fee) — the reference derives everything from definitions, not from this code;
///  2. fuzz: the strict and saturating price functions agree inside, strict reverts exactly outside;
///  3. fuzz: outside the domain with a certain side, exactly ONE direction is allowed (F-02: improving fee, 10 bps).
contract TradeGuardSaturationTest is TGAssert {
    uint256 private constant SCALE = 1e30;
    uint256 private constant P_MAX = type(uint192).max;

    function _bound(uint256 x, uint256 lo, uint256 hi) private pure returns (uint256) {
        return lo + x % (hi - lo + 1);
    }

    function _decide(uint160 s, bool c0, uint256 o18, bool dec)
        private
        pure
        returns (PriceMath.Domain d, uint256 p18, DeviationMath.Outcome out, uint24 fee)
    {
        (d, p18) = PriceMath.canonicalPrice18Saturating(s, c0, SCALE);
        (uint256 above, uint256 below) = PriceMath.outsideBounds(c0, SCALE);
        (out, fee) = DeviationMath.decide(d, p18, o18, 200, dec, above, below);
    }

    function test_vectors_saturationDecision_matchPythonFractionsReference() public pure {
        V.DecisionCase[] memory c = V.decisionCases();
        for (uint256 i; i < c.length; ++i) {
            (PriceMath.Domain d, uint256 p18, DeviationMath.Outcome out, uint24 fee) =
                _decide(c[i].sqrtPriceX96, c[i].wethIsCurrency0, c[i].o18, c[i].decreases);
            tgEq(uint256(d), c[i].side, "domain side vs reference");
            tgEq(p18, c[i].p18, "P18 / sentinel vs reference");
            tgEq(uint256(out), c[i].outcome, "outcome vs reference");
            tgEq(fee, c[i].feePips, "fee vs reference");
        }
    }

    function test_outsideBounds_exactValues_18_6() public pure {
        (uint256 a0, uint256 b0) = PriceMath.outsideBounds(true, SCALE);
        tgEq(a0, (uint256(1) << 64) * SCALE, "c0 above floor = 2^64 * scale");
        tgEq(b0, 0, "c0 below: any O18 >= 1 is certain");
        (uint256 a1, uint256 b1) = PriceMath.outsideBounds(false, SCALE);
        tgEq(a1, P_MAX + 1, "c1 above floor = P_MAX + 1");
        tgEq(b1, SCALE, "c1 below: O18 * 2^64 > scale");
    }

    function testFuzz_saturating_agreesWithStrict(uint160 s, bool c0) public {
        s = uint160(_bound(s, TickMath.MIN_SQRT_PRICE, TickMath.MAX_SQRT_PRICE - 1));
        (PriceMath.Domain d, uint256 p18) = PriceMath.canonicalPrice18Saturating(s, c0, SCALE);
        SaturationHarness h = new SaturationHarness();
        try h.strict(s, c0) returns (uint256 p) {
            tgCheck(d == PriceMath.Domain.Inside, "strict ok => inside");
            tgEq(p, p18, "same P18 inside");
        } catch (bytes memory r) {
            tgCheck(d != PriceMath.Domain.Inside, "strict revert => outside");
            tgCheck(bytes4(r) == PriceMath.PriceDomainUnsupported.selector, "domain selector");
            tgEq(p18, d == PriceMath.Domain.Below ? 0 : type(uint256).max, "sentinel");
        }
    }

    function testFuzz_outside_certainSide_exactlyOneDirectionAllowed(
        uint160 s,
        bool c0,
        uint256 o18
    ) public pure {
        s = uint160(_bound(s, TickMath.MIN_SQRT_PRICE, TickMath.MAX_SQRT_PRICE - 1));
        o18 = _bound(o18, 1, P_MAX);
        (PriceMath.Domain d,, DeviationMath.Outcome a, uint24 fa) = _decide(s, c0, o18, true);
        if (d == PriceMath.Domain.Inside) return;
        (,, DeviationMath.Outcome b, uint24 fb) = _decide(s, c0, o18, false);
        if (a == DeviationMath.Outcome.SideUncertain) {
            tgCheck(b == DeviationMath.Outcome.SideUncertain, "uncertainty is direction-free");
            return;
        }
        bool allowDec = a == DeviationMath.Outcome.Allow;
        bool allowInc = b == DeviationMath.Outcome.Allow;
        tgCheck(allowDec != allowInc, "exactly one direction allowed");
        tgCheck(allowDec == (d == PriceMath.Domain.Above), "allowed direction moves P toward O");
        tgEq(allowDec ? fa : fb, 1000, "saturated (improving) swap pays the improving fee");
    }

    // ================================================== p4-15 — review-2 R2-I3 boundary vectors
    // Expected values are written out by hand from the definitions (cross-products / exact
    // fractions, checked with Python `fractions` when the vectors were chosen), not computed by
    // the code under test.

    uint256 private constant O = 3000e18;

    function _inside(uint256 p18, uint256 maxBps, bool dec)
        private
        pure
        returns (DeviationMath.Outcome out, uint24 fee)
    {
        // Inside the domain the two edge bounds are not read by decide().
        return DeviationMath.decide(PriceMath.Domain.Inside, p18, O, maxBps, dec, 0, 0);
    }

    function _allowFee(uint256 p18, uint256 maxBps, bool dec) private pure returns (uint256) {
        (DeviationMath.Outcome out, uint24 fee) = _inside(p18, maxBps, dec);
        tgCheck(out == DeviationMath.Outcome.Allow, "expected Allow");
        return fee;
    }

    /// Tier-50 edge through decide() on BOTH sides of O (M = 200). The tier uses |P-O|/O:
    /// above O, 3015e18 + 1 is ceil 51 bps (30 bps) although |P-O|/P is only ~49.75; below O,
    /// 2985e18 is exactly 50 bps (10 bps) although |P-O|/P is ~50.25. A tier taken relative to
    /// the pool price instead of the oracle fails on each side (review-2 mutant R1).
    function test_decide_tier50Edge_bothSidesOfOracle() public pure {
        // pool ABOVE O: worsening = price goes up (decreases = false)
        tgEq(_allowFee(3015e18, 200, false), 1000, "above, exactly 50 bps -> 10 bps");
        tgEq(_allowFee(3015e18 + 1, 200, false), 3000, "above, 50 bps + 1 unit -> 30 bps");
        tgEq(_allowFee(3015e18 + 1, 200, true), 1000, "above, improving -> 10 bps");
        // pool BELOW O: worsening = price goes down (decreases = true)
        tgEq(_allowFee(2985e18, 200, true), 1000, "below, exactly 50 bps -> 10 bps");
        tgEq(_allowFee(2985e18 - 1, 200, true), 3000, "below, 50 bps + 1 unit -> 30 bps");
        tgEq(_allowFee(2985e18 - 1, 200, false), 1000, "below, improving -> 10 bps");
    }

    /// Tier-200 edge through decide(): with M = 200 one unit past 200 bps is blocked (the 60 bps
    /// tier is unreachable); with M = 10_000 the same worsening swap pays 60 bps, both sides of O.
    function test_decide_tier200Edge_bothSides_60bpsOnlyWhenM_above200() public pure {
        (DeviationMath.Outcome out, uint24 fee) = _inside(3060e18 + 1, 200, false);
        tgCheck(out == DeviationMath.Outcome.Worsening, "above, M + 1 unit, worsening blocked");
        tgEq(fee, 0, "blocked swap has no fee");
        (out, fee) = _inside(2940e18 - 1, 200, true);
        tgCheck(out == DeviationMath.Outcome.Worsening, "below, M + 1 unit, worsening blocked");
        tgEq(fee, 0, "blocked swap has no fee");
        tgEq(_allowFee(3060e18, 10_000, false), 3000, "above, exactly 200 -> 30 bps");
        tgEq(_allowFee(3060e18 + 1, 10_000, false), 6000, "above, 200 + 1 unit -> 60 bps");
        tgEq(_allowFee(2940e18, 10_000, true), 3000, "below, exactly 200 -> 30 bps");
        tgEq(_allowFee(2940e18 - 1, 10_000, true), 6000, "below, 200 + 1 unit -> 60 bps");
    }

    /// P18 == P_MAX is INSIDE the domain, P_MAX + 1 is Above (`p18 > P_MAX`, not `>=`; review-2
    /// mutant R3). With S = 2^96 the square is exactly 2^192, so P18 == scale for both orders;
    /// the scale here is synthetic (scaleFor gives <= 1e36) and only isolates the comparison.
    function test_saturating_pMaxEdge_exactEquality_bothOrders() public {
        uint160 s = uint160(1 << 96);
        SaturationHarness h = new SaturationHarness();
        for (uint256 i; i < 2; ++i) {
            bool c0 = i == 0;
            (PriceMath.Domain d, uint256 p) = PriceMath.canonicalPrice18Saturating(s, c0, P_MAX - 1);
            tgCheck(d == PriceMath.Domain.Inside, "P_MAX - 1 inside");
            tgEq(p, P_MAX - 1, "P_MAX - 1 exact");
            (d, p) = PriceMath.canonicalPrice18Saturating(s, c0, P_MAX);
            tgCheck(d == PriceMath.Domain.Inside, "P_MAX inside");
            tgEq(p, P_MAX, "P_MAX exact");
            tgEq(h.strictScale(s, c0, P_MAX), P_MAX, "strict accepts P_MAX");
            (d, p) = PriceMath.canonicalPrice18Saturating(s, c0, P_MAX + 1);
            tgCheck(d == PriceMath.Domain.Above, "P_MAX + 1 above");
            tgEq(p, type(uint256).max, "Above sentinel");
            try h.strictScale(s, c0, P_MAX + 1) returns (uint256) {
                tgCheck(false, "strict must reject P_MAX + 1");
            } catch (bytes memory r) {
                tgCheck(bytes4(r) == PriceMath.PriceDomainUnsupported.selector, "domain selector");
            }
        }
        // A pool exactly at P_MAX with O18 = P_MAX: deviation 0, both directions, 10 bps.
        (PriceMath.Domain d0,) = PriceMath.canonicalPrice18Saturating(s, true, P_MAX);
        (DeviationMath.Outcome out, uint24 fee) =
            DeviationMath.decide(d0, P_MAX, P_MAX, 200, true, 0, 0);
        tgCheck(out == DeviationMath.Outcome.Allow, "P = O = P_MAX allowed");
        tgEq(fee, 1000, "P = O = P_MAX pays 10 bps");
    }

    /// Real 18/6 scale, WETH = currency1: S = 1e15 gives exactly 2^192 * 1e30 / 1e30 = 2^192 =
    /// P_MAX + 1 (Above); S = 1e15 + 1 is the first Inside spot. Value from Python Fraction floor.
    function test_saturating_pMaxEdge_realScale_wethIsCurrency1() public pure {
        (PriceMath.Domain d, uint256 p) = PriceMath.canonicalPrice18Saturating(1e15, false, SCALE);
        tgCheck(d == PriceMath.Domain.Above, "S = 1e15: P18 = P_MAX + 1 is Above");
        tgEq(p, type(uint256).max, "Above sentinel");
        (d, p) = PriceMath.canonicalPrice18Saturating(1e15 + 1, false, SCALE);
        tgCheck(d == PriceMath.Domain.Inside, "S = 1e15 + 1 inside");
        tgEq(
            p,
            6277101735386668209632318649864970049729669046314302734908,
            "floor(2^192 * 1e30 / (1e15 + 1)^2)"
        );
    }

    // ---- independent reference for the fuzz below: 512-bit compare written here, not FullMath

    function _mul512(uint256 a, uint256 b) private pure returns (uint256 hi, uint256 lo) {
        unchecked {
            uint256 mm = mulmod(a, b, type(uint256).max);
            lo = a * b;
            hi = mm - lo - (mm < lo ? 1 : 0);
        }
    }

    function _lt512(uint256 ahi, uint256 alo, uint256 bhi, uint256 blo)
        private
        pure
        returns (bool)
    {
        return ahi < bhi || (ahi == bhi && alo < blo);
    }

    /// Saturating AND strict price checked against the DEFINITION, not against each other:
    /// S beyond the 2^128 - 1 cap -> side by monotonic direction; otherwise with c0: N = R*scale,
    /// D = 2^192 and c1: N = 2^192*scale, D = R, floor 0 -> Below, floor > P_MAX -> Above, else
    /// Inside with P18*D <= N < (P18+1)*D. Any scale in [1, 1e36] (scaleFor's range), not only 18/6.
    /// S < MIN_SQRT_PRICE is excluded: unreachable in v4 (see PriceMath.outsideBounds NatSpec).
    function testFuzz_saturatingAndStrict_matchFloorDefinition_anyScale(
        uint160 s,
        bool c0,
        uint256 scale
    ) public {
        s = uint160(_bound(s, TickMath.MIN_SQRT_PRICE, TickMath.MAX_SQRT_PRICE - 1));
        scale = _bound(scale, 1, 1e36);
        (PriceMath.Domain d, uint256 p) = PriceMath.canonicalPrice18Saturating(s, c0, scale);
        SaturationHarness h = new SaturationHarness();
        PriceMath.Domain want;
        uint256 nhi;
        uint256 nlo;
        uint256 den;
        if (s > type(uint128).max) {
            want = c0 ? PriceMath.Domain.Above : PriceMath.Domain.Below;
        } else {
            uint256 r = uint256(s) * s;
            (nhi, nlo) = c0 ? _mul512(r, scale) : _mul512(1 << 192, scale);
            den = c0 ? 1 << 192 : r;
            (uint256 mhi, uint256 mlo) = _mul512(P_MAX + 1, den);
            if (_lt512(nhi, nlo, 0, den)) want = PriceMath.Domain.Below; // floor == 0
            else if (!_lt512(nhi, nlo, mhi, mlo)) want = PriceMath.Domain.Above; // floor > P_MAX
            else want = PriceMath.Domain.Inside;
        }
        tgEq(uint256(d), uint256(want), "domain side vs definition");
        if (want != PriceMath.Domain.Inside) {
            tgEq(p, want == PriceMath.Domain.Below ? 0 : type(uint256).max, "sentinel");
            try h.strictScale(s, c0, scale) returns (uint256) {
                tgCheck(false, "strict must reject outside the domain");
            } catch (bytes memory reason) {
                tgCheck(bytes4(reason) == PriceMath.PriceDomainUnsupported.selector, "selector");
            }
            return;
        }
        (uint256 ahi, uint256 alo) = _mul512(p, den);
        (uint256 bhi, uint256 blo) = _mul512(p + 1, den);
        tgCheck(!_lt512(nhi, nlo, ahi, alo), "P18*D <= N");
        tgCheck(_lt512(nhi, nlo, bhi, blo), "N < (P18+1)*D");
        tgEq(h.strictScale(s, c0, scale), p, "strict == saturating inside");
    }
}
