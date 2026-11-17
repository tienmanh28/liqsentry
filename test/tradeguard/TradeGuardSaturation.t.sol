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
}
