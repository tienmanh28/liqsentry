// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {DeviationMath} from "../../src/tradeguard/libraries/DeviationMath.sol";
import {
    MockPriceOracleAdapter as Oracle
} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {MockUSDC} from "../integration/v4/helpers/MockUSDC.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// P4-05 — adversarial witnesses. These tests PROVE LIMITS; a green test here means the limit
/// is real and reproducible, not that it is mitigated.
///   ADV-P4-01 (TH-021/TH-049) overshoot: an initially-improving swap crosses the oracle and ends
///             further away than M on the other side; the trader's router limits cannot stop it.
///   ADV-P4-02 (TH-024)  fee-tier manipulation and one-direction DoS by moving the pre-swap spot,
///             with concrete costs.
///   ADV-P4-03 (TH-016/TH-017) wrong decimals / inverted orientation would reverse the deviation;
///             the production paths that prevent it are exercised.
///   ADV-P4-04 (TH-020)  MockUSDC is freely mintable: no USD backing exists or is claimed.
contract TradeGuardAdversarialTest is TradeGuardFixture {
    // ------------------------------------------------------------ helpers

    function devCeil(uint256 p, uint256 o) private pure returns (uint256) {
        uint256 d = p > o ? p - o : o - p;
        return (d * 10_000 + o - 1) / o;
    }

    /// Portfolio value in MockUSDC raw units (6 dp) at reference o18 (MockUSDC per WETH * 1e18).
    function valueAt(address who, MockUSDC usdc, uint256 o18) private view returns (uint256) {
        return usdc.balanceOf(who) + weth.balanceOf(who) * o18 / 1e30;
    }

    function swapAs(address who, Market memory m, bool wethIn, uint256 amountIn, uint256 minOut)
        private
        returns (uint24 fee)
    {
        (ERC20 tin,) = tokens(m, wethIn);
        approveRouter(who, tin, amountIn, deadline());
        (bytes memory cmds, bytes[] memory inputs) = planExactIn(m, wethIn, amountIn, minOut, true);
        vm.recordLogs();
        vm.prank(who);
        router.execute(cmds, inputs, deadline());
        (fee,,) = swapEvent(m);
    }

    // ============================================================ ADV-P4-01 overshoot

    /// Pool 300 bps ABOVE oracle (outside M=200). Selling 20 WETH is "improving" at the first wei,
    /// so beforeSwap allows it — and the pool ends ~7% BELOW the oracle. beforeSwap never sees
    /// the post-swap price (Master Spec §6.8.5); this is the documented limit of option A.
    function test_ADV_P4_01_overshoot_improvingSwapEndsBeyondM_onOtherSide_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            uint256 p0 = poolP18(m);
            uint256 o = p0 * 10_000 / 10_300;
            setOracle18(m.wethIs0, o);
            uint256 dBefore = devCeil(p0, o);
            check(p0 > o && dBefore > MAX_DEV, "starts above oracle, outside M");

            uint24 fee = swapAs(user, m, true, 20 ether, 0);
            uint256 p1 = poolP18(m);
            uint256 dAfter = devCeil(p1, o);
            eq(fee, 1000, "allowed as improving, pays 10 bps (F-02)");
            check(p1 < o, "crossed the oracle to the other side");
            check(dAfter > MAX_DEV, "post-swap deviation exceeds M");
            check(dAfter > dBefore, "post-swap deviation is LARGER than before");
            emit log_named_int("overshoot.devBeforeBps", int256(dBefore));
            emit log_named_int("overshoot.devAfterBps", -int256(dAfter));

            // The next sell is now worsening and blocked; buying is improving. The guard reacts
            // only from the next swap's pre-state.
            expectSwapRevert(
                m,
                true,
                true,
                0.01 ether,
                abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p1, o),
                "after overshoot, further selling is blocked"
            );
        }
    }

    /// TH-049: through UniversalRouter the trader controls only amountIn/amountOutMinimum; V4Router
    /// pins sqrtPriceLimitX96 to MIN+1/MAX-1 (peri/V4Router.sol:205-211). Even with the TIGHTEST
    /// possible amountOutMinimum (the exact output), the same overshoot executes.
    function test_ADV_P4_01b_TH049_tightestSlippageLimitDoesNotBoundPostPrice() public {
        Market memory m = hooked(true);
        uint256 p0 = poolP18(m);
        uint256 o = p0 * 10_000 / 10_300;
        setOracle18(true, o);
        // Dry run to learn the exact output, then roll back.
        uint256 snap = SnapVm3(address(vm)).snapshotState();
        uint256 before = m.usdc.balanceOf(user);
        swapAs(user, m, true, 20 ether, 0);
        uint256 exactOut = m.usdc.balanceOf(user) - before;
        check(SnapVm3(address(vm)).revertToState(snap), "revert");

        swapAs(user, m, true, 20 ether, exactOut); // amountOutMinimum == exact output
        uint256 p1 = poolP18(m);
        eq(m.usdc.balanceOf(user) - before, exactOut, "slippage limit satisfied exactly");
        check(p1 < o && devCeil(p1, o) > MAX_DEV, "still overshoots: slippage != oracle band");
        // exactOut + 1 is the only thing the trader can tighten: it reverts on OUTPUT, not price.
        check(SnapVm3(address(vm)).revertToState(snap), "revert");
        (ERC20 tin,) = tokens(m, true);
        approveRouter(user, tin, 20 ether, deadline());
        (bytes memory cmds, bytes[] memory inputs) =
            planExactIn(m, true, 20 ether, exactOut + 1, true);
        vm.prank(user);
        (bool ok,) = address(router)
            .call(
                abi.encodeWithSignature("execute(bytes,bytes[],uint256)", cmds, inputs, deadline())
            );
        check(!ok, "only an output bound exists");
    }

    // ============================================================ ADV-P4-02 fee manipulation

    /// Victim buys WETH with 3000 MockUSDC. Honest pre-state (pool == oracle): 10 bps.
    /// Attacker front-runs by selling 1.8 WETH (within M, pays 10 bps), pushing P ~100 bps below
    /// the oracle. Under policy A the victim's (improving) buy paid the 30 bps tier; under F-02
    /// (p4-13) an improving swap pays 10 bps, so this front-run no longer raises the victim's fee.
    /// Attacker then buys back. Numbers are emitted; the attacker (not an LP) LOSES money in this
    /// fixture. If the attacker IS the LP, part of that loss comes back as fees — not modeled here
    /// (TH-024 stays OPEN; no profitability claim either way).
    function test_ADV_P4_02_feeTierManipulation_improvingVictimKeeps10bps_withNumbers() public {
        Market memory m = hooked(true);
        address attacker = stranger;
        fund(attacker, 100 ether, 0);
        uint256 o = poolP18(m);
        setOracle18(true, o);
        uint256 victimIn = 3000e6;

        uint256 snap = SnapVm3(address(vm)).snapshotState();
        uint24 honestFee = swapAs(user, m, false, victimIn, 0);
        eq(honestFee, 1000, "honest pre-state: 10 bps");
        check(SnapVm3(address(vm)).revertToState(snap), "revert");

        uint256 aValue0 = valueAt(attacker, m.usdc, o);
        uint256 aUsdc0 = m.usdc.balanceOf(attacker);
        uint24 f1 = swapAs(attacker, m, true, 1.8 ether, 0); // front-run
        uint256 dMid = devCeil(poolP18(m), o);
        check(dMid > 50 && dMid <= MAX_DEV, "front-run lands in the 30 bps tier, inside M");
        uint24 victimFee = swapAs(user, m, false, victimIn, 0);
        eq(victimFee, 1000, "improving victim keeps 10 bps (F-02; was 30 under policy A)");
        uint256 got = m.usdc.balanceOf(attacker) - aUsdc0;
        uint24 f3 = swapAs(attacker, m, false, got, 0); // back-run with the proceeds
        uint256 aValue1 = valueAt(attacker, m.usdc, o);

        emit log_named_int("feeManip.attackerFrontRunFeePips", int256(uint256(f1)));
        emit log_named_int("feeManip.attackerBackRunFeePips", int256(uint256(f3)));
        emit log_named_int("feeManip.attackerNetUsdcRawAtOracle", int256(aValue1) - int256(aValue0));
        check(aValue1 < aValue0, "non-LP attacker pays more than nothing for the manipulation");
    }

    /// F-02 residual tier gaming (measurement, no profit/loss claim — ADR-0003 economics OPEN):
    /// the victim trades in the attacker's direction (sells WETH), i.e. WORSENING, so the front-run
    /// lifts the victim from 10 to 30 bps; the attacker's back-run (buy WETH) is improving and pays
    /// only 10 bps under F-02. This is a classic same-direction sandwich: the emitted attacker P&L
    /// can be POSITIVE. `backRunTierPipsUnderA` is the fee the same back-run would have paid under
    /// policy A (the tier of its pre-state), i.e. the part of the margin F-02 adds.
    function test_ADV_P4_02c_F02_sameDirectionVictim_paysTier_attackerBackRunAt10bps_numbers()
        public
    {
        Market memory m = hooked(true);
        address attacker = stranger;
        fund(attacker, 100 ether, 0);
        uint256 o = poolP18(m);
        setOracle18(true, o);

        uint256 aValue0 = valueAt(attacker, m.usdc, o);
        uint256 aUsdc0 = m.usdc.balanceOf(attacker);
        uint24 f1 = swapAs(attacker, m, true, 1.8 ether, 0); // front-run (sell WETH)
        uint256 dMid = devCeil(poolP18(m), o);
        check(dMid > 50 && dMid <= MAX_DEV, "front-run lands in the 30 bps tier, inside M");
        uint256 victimWethIn = 1 ether;
        uint24 victimFee = swapAs(user, m, true, victimWethIn, 0);
        eq(victimFee, 3000, "worsening victim (sells WETH too) pays 30 bps (3x)");
        uint256 dBack = devCeil(poolP18(m), o);
        uint256 got = m.usdc.balanceOf(attacker) - aUsdc0;
        uint24 f3 = swapAs(attacker, m, false, got, 0); // back-run (buy WETH) = improving
        eq(f3, 1000, "improving back-run pays 10 bps under F-02");
        uint256 aValue1 = valueAt(attacker, m.usdc, o);
        uint256 tierA = dBack <= 50 ? 1000 : (dBack <= 200 ? 3000 : 6000);

        emit log_named_int("feeManip2.attackerFrontRunFeePips", int256(uint256(f1)));
        emit log_named_int("feeManip2.victimFeePips", int256(uint256(victimFee)));
        emit log_named_int("feeManip2.backRunDevBps", int256(dBack));
        emit log_named_int("feeManip2.backRunTierPipsUnderA", int256(tierA));
        emit log_named_int("feeManip2.backRunUsdcRawIn", int256(got));
        emit log_named_int("feeManip2.backRunFeeSavedVsA_UsdcRaw", int256(got * (tierA - f3) / 1e6));
        emit log_named_int(
            "feeManip2.victimExtraFeeWethRaw", int256(victimWethIn * (victimFee - 1000) / 1e6)
        );
        emit log_named_int(
            "feeManip2.attackerNetUsdcRawAtOracle", int256(aValue1) - int256(aValue0)
        );
    }

    /// One-direction DoS: pushing the spot just beyond M below the oracle blocks every further
    /// sell of WETH (worsening) for everyone until someone buys it back; cost is emitted.
    function test_ADV_P4_02b_pushBeyondM_blocksOtherTradersDirection_withCost() public {
        Market memory m = hooked(false);
        address attacker = stranger;
        fund(attacker, 100 ether, 0);
        uint256 o = poolP18(m);
        setOracle18(false, o);
        uint256 v0 = valueAt(attacker, m.usdc, o);
        swapAs(attacker, m, true, 4 ether, 0);
        uint256 p1 = poolP18(m);
        check(p1 < o && devCeil(p1, o) > MAX_DEV, "spot pushed beyond M");
        expectSwapRevert(
            m,
            true,
            true,
            0.01 ether,
            abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p1, o),
            "victim's sell is blocked"
        );
        emit log_named_int(
            "dos.attackerCostUsdcRawAtOracle", int256(v0) - int256(valueAt(attacker, m.usdc, o))
        );
        // Anyone can lift it by buying (improving) — liveness, not a lock.
        swapAs(user, m, false, 10_000e6, 0);
    }

    // ============================================================ ADV-P4-03 decimals / order

    /// Same raw sqrtPrice, wrong orientation flag => the price is inverted (≈1/3000 * 1e36): a
    /// pool AT the oracle would look ~10^11 bps away and the "improving" side would flip.
    function test_ADV_P4_03_wrongOrientation_wouldInvertDeviation_andIsRejected() public {
        Market memory m = hooked(true);
        (uint160 sp,,,) = reader.getSlot0(m.id);
        uint256 right = PriceMath.canonicalPrice18(sp, true, 1e30);
        uint256 wrong = PriceMath.canonicalPrice18(sp, false, 1e30);
        uint256 o = right;
        eq(devCeil(right, o), 0, "correct orientation: at oracle");
        check(devCeil(wrong, o) > 1_000_000, "inverted orientation: absurd deviation");
        // With the inverted price the guard would allow ONLY the opposite direction.
        check(
            DeviationMath.swapAllowed(wrong, o, MAX_DEV, true)
                != DeviationMath.swapAllowed(wrong, o, MAX_DEV, false),
            "one direction would be wrongly blocked"
        );
        // Production path: orientation is DERIVED from addresses (not a parameter) ...
        check(hookW0.wethIsCurrency0() && !hookW1.wethIsCurrency0(), "derived from sorting");
        // ... and an oracle quoting the inverse pair is rejected at deployment.
        Oracle inverted = new Oracle(address(above), address(weth), 18, oracleUpdater);
        try new LiqSentryHook(
            IPoolManager(address(manager)),
            IPriceOracle(address(inverted)),
            address(weth),
            address(above),
            SPACING,
            MAX_AGE,
            MAX_DEV
        ) returns (
            LiqSentryHook
        ) {
            revert CheckFailed("inverted oracle accepted");
        } catch (bytes memory reason) {
            check(
                bytes4(reason) == LiqSentryHook.OracleOrientationMismatch.selector,
                "OracleOrientationMismatch"
            );
        }
    }

    /// Feed decimals 8 vs configured 18: normalising with the wrong exponent would make the
    /// reference 1e10x too large/small. The adapter refuses the round, so the swap fails closed.
    function test_ADV_P4_03b_wrongOracleDecimals_wouldScaleBy1e10_andFailsClosed() public {
        Market memory m = hooked(true);
        uint256 p = poolP18(m);
        // What a decimals bug would compute: 3000e8 read as 18-decimals = 3e-7 MockUSDC/WETH.
        check(devCeil(p, 3000e8) > 1e9, "decimals bug => absurd deviation");
        setRound(true, int256(3000e8), 8, block.timestamp);
        expectSwapRevert(
            m,
            true,
            true,
            0.01 ether,
            abi.encodeWithSelector(Oracle.OracleDecimalsMismatch.selector, uint8(8), uint8(18)),
            "decimals mismatch blocks swaps"
        );
    }

    /// Mirror orders: identical human state (pool 300 bps above oracle) gives identical decisions
    /// although zeroForOne for "sell WETH" is true in one order and false in the other.
    function test_ADV_P4_03c_tokenOrderMirror_sameDecisionDifferentZeroForOne() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            uint256 p = poolP18(m);
            uint256 o = p * 10_000 / 10_300;
            setOracle18(m.wethIs0, o);
            (bool zfoSell,,) = currencies(m, true);
            eq(zfoSell ? 1 : 0, m.wethIs0 ? 1 : 0, "sell-WETH zeroForOne flips with order");
            uint256 snap = SnapVm3(address(vm)).snapshotState();
            eq(
                swapAs(user, m, true, 0.01 ether, 0),
                1000,
                "sell WETH allowed in both orders (10 bps)"
            );
            check(SnapVm3(address(vm)).revertToState(snap), "revert");
            expectSwapRevert(
                m,
                false,
                true,
                30e6,
                abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p, o),
                "buy WETH blocked in both orders"
            );
        }
    }

    // ============================================================ ADV-P4-04 MockUSDC basis

    /// MockUSDC has an unrestricted mint (test token). Any reference "USD" price is an
    /// assumption of the demo, never a property of the token (TH-020).
    function test_ADV_P4_04_mockUsdcIsFreelyMintable_noUsdBacking() public {
        uint256 s0 = above.totalSupply();
        vm.prank(stranger);
        above.mint(stranger, 1e18);
        eq(above.totalSupply() - s0, 1e18, "anyone mints 1e12 MockUSDC");
        eq(above.decimals(), 6, "6 decimals, not a USD claim");
    }
}

interface SnapVm3 {
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
}
