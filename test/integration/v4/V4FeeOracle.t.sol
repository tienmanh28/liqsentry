// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4PositionActors} from "./helpers/V4PositionActors.sol";
import {V4ReferenceMath as RM} from "./helpers/V4ReferenceMath.sol";
import {V4SettlementProbe} from "./helpers/V4SettlementProbe.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// P3-01R independent LP fee oracle on the OFFICIAL stack. Expected fees are computed by
/// V4ReferenceMath from (swap amount, independently tracked active liquidity, observed start/end
/// price) and compared with the official fee growth, owed fees and the tokens actually paid out.
/// Scope (documented limit): SINGLE-STEP swaps only — every helper asserts that no initialized
/// tick or bitmap-word edge lies strictly inside the price path. Exact multi-tick fee splitting is
/// NOT modeled here; cross-tick totals stay bounded checks (V4PositionAdversarial).
contract V4FeeOracleTest is V4PositionActors {
    using StateLibrary for IPoolManager;

    int24 private constant MIN_USABLE = -887220;
    int24 private constant MAX_USABLE = 887220;

    struct Pos {
        int24 lower;
        int24 upper;
        uint128 l;
        uint256 id;
        address owner;
        uint256 cum0; // independent fee growth since last settlement (token0)
        uint256 cum1;
    }

    /// Observation of one single-step swap, kept for the fault-model discrimination test.
    struct Obs {
        uint256 p0;
        uint256 p1;
        bool zeroForOne;
        uint256 fee;
        uint256 l;
        uint256 dg;
        uint256 observedDg;
    }

    V4SettlementProbe private probe;

    function setUp() public override {
        super.setUp();
        probe = new V4SettlementProbe(IPoolManager(address(manager)));
        fund(address(probe), 1e6 ether, 1e17);
    }

    // ================================================================ helpers

    function pm() private view returns (IPoolManager) {
        return IPoolManager(address(manager));
    }

    function base(Market memory m) private view returns (int24 b) {
        (, int24 t,,) = reader.getSlot0(m.id);
        b = t / 60 * 60;
        if (t < 0 && t % 60 != 0) b -= 60;
    }

    function sqrtP(Market memory m) private view returns (uint256 p) {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        p = sp;
    }

    function at(Market memory m, Pos memory p) private pure returns (Market memory x) {
        x = m;
        x.lower = p.lower;
        x.upper = p.upper;
    }

    function open(Market memory m, int24 lo, int24 up, uint128 l, address owner)
        private
        returns (Pos memory p)
    {
        p = Pos(lo, up, l, 0, owner, 0, 0);
        p.id = mintChecked(at(m, p), owner, owner, l);
    }

    function activeDuring(Pos memory p, uint256 p0, uint256 p1, bool upward)
        private
        pure
        returns (bool)
    {
        if (p.l == 0) return false;
        uint256 sl = TickMath.getSqrtPriceAtTick(p.lower);
        uint256 su = TickMath.getSqrtPriceAtTick(p.upper);
        return upward ? (sl <= p0 && p0 < su && p1 <= su) : (sl < p0 && p0 <= su && sl <= p1);
    }

    function activeL(Pos[] memory ps, uint256 p0, uint256 p1, bool upward)
        private
        pure
        returns (uint256 l)
    {
        for (uint256 i; i < ps.length; ++i) {
            if (activeDuring(ps[i], p0, p1, upward)) l += ps[i].l;
        }
    }

    function inside(int24 t, uint256 lo, uint256 hi) private pure returns (bool) {
        uint256 s = TickMath.getSqrtPriceAtTick(t);
        return s > lo && s < hi;
    }

    /// Fails the test if the swap was not a single step (scenario design error, not a skip).
    function requireSingleStep(Pos[] memory ps, uint256 p0, uint256 p1) private pure {
        (uint256 lo, uint256 hi) = p0 < p1 ? (p0, p1) : (p1, p0);
        for (uint256 i; i < ps.length; ++i) {
            check(!inside(ps[i].lower, lo, hi) && !inside(ps[i].upper, lo, hi), "single step");
        }
        int24 tl = TickMath.getTickAtSqrtPrice(SafeCast.toUint160(lo));
        int24 k = tl / 15360 - 1;
        for (int24 j; j < 3; ++j) {
            int24 edge = (k + j) * 15360;
            check(!inside(edge, lo, hi) && !inside(edge - 60, lo, hi), "no bitmap-word edge");
        }
    }

    function globals(Market memory m) private view returns (uint256 g0, uint256 g1) {
        (g0, g1) = pm().getFeeGrowthGlobals(m.id);
    }

    /// Applies the independent model to an observed single step and checks the official state.
    function record(
        Market memory m,
        Pos[] memory ps,
        Obs memory o,
        uint256 g0Before,
        uint256 g1Before
    ) private view {
        requireSingleStep(ps, o.p0, o.p1);
        o.l = activeL(ps, o.p0, o.p1, !o.zeroForOne);
        o.dg = RM.growthDelta(o.fee, o.l);
        (uint256 g0, uint256 g1) = globals(m);
        unchecked {
            o.observedDg = o.zeroForOne ? g0 - g0Before : g1 - g1Before;
            eq(o.zeroForOne ? g1 - g1Before : g0 - g0Before, 0, "no output-token fee growth");
        }
        eq(o.observedDg, o.dg, "global growth == floor(fee * 2^128 / L_active)");
        for (uint256 i; i < ps.length; ++i) {
            if (activeDuring(ps[i], o.p0, o.p1, !o.zeroForOne)) {
                unchecked {
                    if (o.zeroForOne) ps[i].cum0 += o.dg;
                    else ps[i].cum1 += o.dg;
                }
            }
        }
        assertOwed(m, ps);
    }

    function assertOwed(Market memory m, Pos[] memory ps) private view {
        for (uint256 i; i < ps.length; ++i) {
            if (ps[i].id == 0) continue; // burned
            (uint256 f0, uint256 f1) = fees(at(m, ps[i]), ps[i].id);
            eq(f0, RM.owed(ps[i].cum0, ps[i].l), "owed0 == independent oracle");
            eq(f1, RM.owed(ps[i].cum1, ps[i].l), "owed1 == independent oracle");
        }
    }

    function exactIn(Market memory m, Pos[] memory ps, bool zeroForOne, uint256 x)
        private
        returns (Obs memory o)
    {
        (uint256 g0, uint256 g1) = globals(m);
        o.p0 = sqrtP(m);
        o.zeroForOne = zeroForOne;
        swapFees(m, zeroForOne == m.wethIs0, x); // fixed input: the full x is charged
        o.p1 = sqrtP(m);
        o.fee = RM.exactInFee(x, FEE);
        record(m, ps, o, g0, g1);
    }

    function exactOut(Market memory m, Pos[] memory ps, bool zeroForOne, uint256 out)
        private
        returns (Obs memory o)
    {
        bool wethIn = zeroForOne == m.wethIs0;
        (ERC20 tin, ERC20 tout) = tokens(m, wethIn);
        uint256 maxIn = wethIn ? 100 ether : 300_000e6;
        approveRouter(other, tin, maxIn, deadline());
        (uint256 g0, uint256 g1) = globals(m);
        o.p0 = sqrtP(m);
        o.zeroForOne = zeroForOne;
        uint256 paidBefore = tin.balanceOf(other);
        uint256 gotBefore = tout.balanceOf(other);
        (bytes memory commands, bytes[] memory inputs) = planExactOut(m, wethIn, out, maxIn);
        vm.prank(other);
        router.execute(commands, inputs, deadline());
        assertRouterClean(m);
        o.p1 = sqrtP(m);
        eq(tout.balanceOf(other) - gotBefore, out, "exact output delivered");
        requireSingleStep(ps, o.p0, o.p1);
        uint256 stepIn = RM.stepInput(activeL(ps, o.p0, o.p1, !zeroForOne), o.p0, o.p1);
        o.fee = RM.targetFee(stepIn, FEE);
        eq(paidBefore - tin.balanceOf(other), stepIn + o.fee, "exact-out paid = ceil in + ceil fee");
        record(m, ps, o, g0, g1);
    }

    /// Probe swap that stops exactly at `tick` (reached-target step).
    function toTick(Market memory m, Pos[] memory ps, int24 tick) private returns (Obs memory o) {
        uint160 target = TickMath.getSqrtPriceAtTick(tick);
        (uint256 g0, uint256 g1) = globals(m);
        o.p0 = sqrtP(m);
        o.zeroForOne = target < o.p0;
        ERC20 tin = o.zeroForOne ? token0(m) : token1(m);
        uint256 before = tin.balanceOf(address(probe));
        int256 amountIn = o.zeroForOne == m.wethIs0 ? int256(1e22) : int256(1e15);
        probe.run(
            V4SettlementProbe.Mode.Correct,
            m.key,
            SwapParams({
                zeroForOne: o.zeroForOne, amountSpecified: -amountIn, sqrtPriceLimitX96: target
            }),
            address(probe)
        );
        o.p1 = sqrtP(m);
        eq(o.p1, target, "stopped exactly at the limit");
        requireSingleStep(ps, o.p0, o.p1);
        uint256 stepIn = RM.stepInput(activeL(ps, o.p0, o.p1, !o.zeroForOne), o.p0, o.p1);
        o.fee = RM.targetFee(stepIn, FEE);
        eq(before - tin.balanceOf(address(probe)), stepIn + o.fee, "reached-target payment");
        record(m, ps, o, g0, g1);
    }

    /// Fee settlement through the official PosM; payout must equal principal + ORACLE owed.
    function settle(Market memory m, Pos memory p, address caller, uint128 l, bool burn) private {
        uint256 o0 = RM.owed(p.cum0, p.l);
        uint256 o1 = RM.owed(p.cum1, p.l);
        (uint256 a0, uint256 a1) = principal(at(m, p), l, false);
        ERC20 x = token0(m);
        ERC20 y = token1(m);
        uint256 b0 = x.balanceOf(caller);
        uint256 b1 = y.balanceOf(caller);
        withdrawChecked(at(m, p), p.id, caller, caller, l, burn);
        eq(x.balanceOf(caller) - b0, a0 + o0, "payout0 == floor principal + oracle owed");
        eq(y.balanceOf(caller) - b1, a1 + o1, "payout1 == floor principal + oracle owed");
        p.cum0 = 0;
        p.cum1 = 0;
        p.l -= l;
        if (burn) p.id = 0;
    }

    // ================================================================ scenarios

    function overlapping(bool wethIs0) private {
        Market memory m = market(wethIs0);
        int24 b = base(m);
        Pos[] memory ps = new Pos[](3);
        ps[0] = open(m, b - 1200, b + 1260, 2e16, alice); // wide
        ps[1] = open(m, b - 240, b + 300, 7e15, bob); // narrow, overlapping, different L
        ps[2] = open(m, b + 600, b + 1200, 1e16, carol); // above, inactive
        bool wethZeroForOne = m.wethIs0; // WETH in <=> zeroForOne iff WETH is token0
        // Multiple active ranges (A+B), both directions, exact input and exact output.
        exactIn(m, ps, true, wethZeroForOne ? 1 ether + 1234567 : 3_000e6 + 4321);
        exactIn(m, ps, false, wethZeroForOne ? 3_000e6 + 4321 : 1 ether + 1234567);
        exactOut(m, ps, true, wethZeroForOne ? 2_000e6 : 0.6 ether);
        exactOut(m, ps, false, wethZeroForOne ? 0.6 ether : 2_000e6);
        check(ps[0].cum0 > 0 && ps[1].cum0 > 0 && ps[0].cum1 > 0, "A and B both earned");
        eq(ps[2].cum0 + ps[2].cum1, 0, "C never active");
        // Reached-target step onto B's upper bound (B active during the step, inactive after).
        toTick(m, ps, ps[1].upper);
        // Single active range (A only), price strictly between B.upper and C.lower.
        uint256 bFrozen0 = ps[1].cum0;
        uint256 bFrozen1 = ps[1].cum1;
        exactIn(m, ps, false, wethZeroForOne ? 1_000e6 : 0.3 ether);
        eq(ps[1].cum0 + ps[1].cum1, bFrozen0 + bFrozen1, "B earns nothing once out of range");
        // Transfer keeps the entitlement; the new owner collects exactly the oracle amount.
        vm.prank(bob);
        posm.transferFrom(bob, carol, ps[1].id);
        assertOwed(m, ps);
        settle(m, ps[1], carol, 0, false);
        settle(m, ps[1], carol, 0, false); // second collect pays 0 (oracle cum reset)
        // Partial decrease resets A's checkpoint; later fees accrue on the reduced L only.
        settle(m, ps[0], alice, ps[0].l / 2, false);
        exactIn(m, ps, false, wethZeroForOne ? 1_000e6 : 0.3 ether);
        settle(m, ps[0], alice, ps[0].l, true);
        settle(m, ps[1], carol, ps[1].l, true);
        settle(m, ps[2], carol, ps[2].l, true);
    }

    function testOverlappingRangesFeeSplitExactWethToken0() public {
        overlapping(true);
    }

    function testOverlappingRangesFeeSplitExactWethToken1() public {
        overlapping(false);
    }

    /// Zero active liquidity: a step through an empty gap charges nothing and credits nobody;
    /// the price jumps to the next boundary for free.
    function testZeroLiquidityGapStepIsFreeAndCreditsNobody() public {
        Market memory m = market(true);
        int24 b = base(m);
        Pos[] memory ps = new Pos[](2);
        ps[0] = open(m, b - 600, b + 60, 1e16, alice);
        ps[1] = open(m, b + 600, b + 1200, 1e16, bob);
        toTick(m, ps, b + 60); // reached target on A.upper (A active, paid)
        (uint256 g0, uint256 g1) = globals(m);
        Obs memory gap = toTick(m, ps, b + 300); // inside the gap
        eq(gap.l, 0, "no active liquidity in the gap");
        eq(gap.fee, 0, "free step");
        Obs memory reach = toTick(m, ps, b + 600); // onto B.lower, still free
        eq(reach.fee, 0, "free step to the next range");
        (uint256 h0, uint256 h1) = globals(m);
        check(h0 == g0 && h1 == g1, "no fee growth while L == 0");
        uint256 aBefore = ps[0].cum1; // A earned during the first (reached-target) step
        exactIn(m, ps, false, 1_000e6); // inside B only
        check(ps[1].cum1 > 0 && ps[0].cum1 == aBefore, "only B earns after the gap");
        settle(m, ps[0], alice, ps[0].l, true);
        settle(m, ps[1], bob, ps[1].l, true);
    }

    /// The oracle is precise enough to reject plausible faulty fee models on real observations.
    function testOracleRejectsFaultyFeeModels() public {
        Market memory m = market(false);
        int24 b = base(m);
        Pos[] memory ps = new Pos[](3);
        ps[0] = open(m, b - 1200, b + 1260, 2e16, alice);
        ps[1] = open(m, b - 240, b + 300, 7e15, bob);
        ps[2] = open(m, b + 600, b + 1200, 1e16, carol);
        uint256 x = 1 ether + 1234567; // x * 997000 not a multiple of 1e6
        Obs memory o = exactIn(m, ps, false, x); // WETH is token1: oneForZero
        // (1) wrong rounding of the fee itself (ceil instead of floor on the net input)
        uint256 ceilNet = FullMath.mulDivRoundingUp(x, RM.PIPS - FEE, RM.PIPS);
        check(RM.growthDelta(x - ceilNet, o.l) != o.observedDg, "fee rounding fault detected");
        // (2) wrong rounding direction of fee growth
        check(
            FullMath.mulDivRoundingUp(o.fee, RM.Q128, o.l) != o.observedDg,
            "growth rounding fault detected"
        );
        // (3) wrong active liquidity: dropping B, or counting inactive C
        check(RM.growthDelta(o.fee, o.l - ps[1].l) != o.observedDg, "missing range detected");
        check(RM.growthDelta(o.fee, o.l + ps[2].l) != o.observedDg, "extra range detected");
        // (4) wrong fee share between overlapping LPs (shares swapped)
        (, uint256 fa1) = fees(at(m, ps[0]), ps[0].id);
        check(RM.owed(ps[0].cum1, ps[1].l) != fa1, "share fault detected");
        // (5) wrong attribution: crediting inactive C instead of B
        (, uint256 fc1) = fees(at(m, ps[2]), ps[2].id);
        check(RM.owed(o.dg, ps[2].l) != fc1, "attribution fault detected");
        // (6) exact-out fee with floor instead of ceil
        Obs memory q = exactOut(m, ps, true, 0.4 ether);
        uint256 stepIn = RM.stepInput(q.l, q.p0, q.p1);
        check(
            RM.growthDelta(FullMath.mulDiv(stepIn, FEE, RM.PIPS - FEE), q.l) != q.observedDg,
            "exact-out fee rounding fault detected"
        );
    }

    /// P301-T2 regression: the shared principal reference must handle full-range positions in
    /// both token orders (the P3-00 helper multiplied sqrtPriceB * sqrtPrice with checked math).
    function testPrincipalReferenceHandlesFullRangeBothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = market(i == 0);
            m.lower = MIN_USABLE;
            m.upper = MAX_USABLE;
            uint256 id = mintChecked(m, alice, alice, 1e15);
            withdrawChecked(m, id, alice, alice, 1e15, true);
        }
    }
}
