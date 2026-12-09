// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {
    MockPriceOracleAdapter as Oracle
} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {BeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {FixturePrice} from "../integration/v4/helpers/FixturePrice.sol";

/// P4-03 — LiqSentryHook through the OFFICIAL PoolManager + UniversalRouter + Permit2.
/// Every executed fee is read back from PoolManager's Swap event. Matrix dimensions:
/// token order (WETH = c0 / c1) x direction (sell / buy WETH => both zeroForOne values per order)
/// x mode (exact-in / exact-out).
contract LiqSentryHookTest is TradeGuardFixture {
    using PoolIdLibrary for PoolKey;

    uint256 private constant WETH_AMT = 0.01 ether;
    uint256 private constant USDC_AMT = 30e6;

    function amountFor(bool wethIn, bool exactIn) private pure returns (uint256) {
        // exact-in: amount of the INPUT token; exact-out: amount of the OUTPUT token.
        bool wethAmount = exactIn ? wethIn : !wethIn;
        return wethAmount ? WETH_AMT : USDC_AMT;
    }

    function protocolFeeIsZero(Market memory m) private view {
        (,, uint24 protocolFee,) = reader.getSlot0(m.id);
        eq(protocolFee, 0, "fixture has no protocol fee => Swap.fee == LP fee");
    }

    // ============================================================ deployment / permissions

    function test_hookAddress_encodesExactlyBeforeSwap_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            LiqSentryHook h = hookFor(i == 0);
            eq(
                uint160(address(h)) & Hooks.ALL_HOOK_MASK,
                Hooks.BEFORE_SWAP_FLAG,
                "low 14 bits = 0x0080"
            );
            check(
                !Hooks.hasPermission(IHooks(address(h)), Hooks.BEFORE_SWAP_RETURNS_DELTA_FLAG),
                "no return-delta"
            );
            check(!Hooks.hasPermission(IHooks(address(h)), Hooks.AFTER_SWAP_FLAG), "no afterSwap");
            check(
                !Hooks.hasPermission(IHooks(address(h)), Hooks.BEFORE_ADD_LIQUIDITY_FLAG),
                "no LP gate"
            );
            check(
                !Hooks.hasPermission(IHooks(address(h)), Hooks.BEFORE_REMOVE_LIQUIDITY_FLAG),
                "no exit gate"
            );
        }
        check(minedIterationsW0 >= 1 && minedIterationsW1 >= 1, "salt mining recorded");
        emit log_named_int("hookmine.iterations.wethIs0", int256(minedIterationsW0));
        emit log_named_int("hookmine.iterations.wethIs1", int256(minedIterationsW1));
    }

    function test_constructor_unminedAddress_rejectedByPermissionValidation() public {
        // Plain CREATE: the address is not mined, so its low bits do not equal 0x0080.
        try new LiqSentryHook(
            IPoolManager(address(manager)),
            IPriceOracle(address(oracleW0)),
            address(weth),
            address(above),
            SPACING,
            MAX_AGE,
            MAX_DEV
        ) returns (
            LiqSentryHook
        ) {
            revert CheckFailed("unmined hook deployed");
        } catch (bytes memory reason) {
            check(bytes4(reason) == Hooks.HookAddressNotValid.selector, "HookAddressNotValid");
        }
    }

    function _ctorExpect(
        address o,
        address quote,
        int24 spacing,
        uint256 maxAge,
        uint256 maxDev,
        bytes memory err,
        string memory what
    ) private {
        try new LiqSentryHook(
            IPoolManager(address(manager)),
            IPriceOracle(o),
            address(weth),
            quote,
            spacing,
            maxAge,
            maxDev
        ) returns (
            LiqSentryHook
        ) {
            revert CallDidNotRevert(what);
        } catch (bytes memory reason) {
            if (keccak256(reason) != keccak256(err)) revert WrongRevert(what, reason, err);
        }
    }

    function test_constructor_rejectsBadConfigAndWrongOracleOrientation() public {
        bytes memory bad = abi.encodeWithSelector(LiqSentryHook.InvalidHookConfig.selector);
        _ctorExpect(address(oracleW0), address(above), SPACING, 0, MAX_DEV, bad, "maxAge 0");
        _ctorExpect(address(oracleW0), address(above), SPACING, MAX_AGE, 0, bad, "maxDev 0");
        _ctorExpect(
            address(oracleW0), address(above), SPACING, MAX_AGE, 10_001, bad, "maxDev > 100%"
        );
        _ctorExpect(address(oracleW0), address(above), 0, MAX_AGE, MAX_DEV, bad, "spacing 0");
        _ctorExpect(
            address(oracleW0), address(weth), SPACING, MAX_AGE, MAX_DEV, bad, "weth == quote"
        );
        // oracleW1 quotes `below` per WETH; pairing it with `above` must fail (orientation/source).
        _ctorExpect(
            address(oracleW1),
            address(above),
            SPACING,
            MAX_AGE,
            MAX_DEV,
            abi.encodeWithSelector(
                LiqSentryHook.OracleOrientationMismatch.selector, address(weth), address(below)
            ),
            "oracle for another pair"
        );
        // An oracle quoting WETH per MockUSDC (inverted) is rejected too.
        Oracle inverted = new Oracle(address(above), address(weth), 18, oracleUpdater);
        _ctorExpect(
            address(inverted),
            address(above),
            SPACING,
            MAX_AGE,
            MAX_DEV,
            abi.encodeWithSelector(
                LiqSentryHook.OracleOrientationMismatch.selector, address(above), address(weth)
            ),
            "inverted oracle"
        );
    }

    function test_immutableConfig_matchesFixture() public view {
        LiqSentryHook h = hookW0;
        eq(h.maxAge(), MAX_AGE, "maxAge");
        eq(h.maxDeviationBps(), MAX_DEV, "maxDeviationBps");
        check(h.wethIsCurrency0() && !hookW1.wethIsCurrency0(), "orders");
        eq(h.priceScale(), 1e30, "18/6 scale");
        PoolKey memory k = h.supportedKey();
        check(
            PoolId.unwrap(k.toId()) == PoolId.unwrap(hooked(true).id), "supportedKey == hooked key"
        );
    }

    // ============================================================ caller / pool authority

    function test_directCall_beforeSwap_revertsNotPoolManager() public {
        Market memory m = hooked(true);
        bytes memory call_ = abi.encodeCall(
            IHooks.beforeSwap, (user, m.key, SwapParams(true, -1e15, TickMath_MIN_PLUS_ONE), "")
        );
        bytes memory err = abi.encodeWithSelector(LiqSentryHook.NotPoolManager.selector);
        expectRevert(user, address(hookW0), call_, err, "EOA caller");
        expectRevert(address(router), address(hookW0), call_, err, "router is not the manager");
        expectRevert(address(this), address(hookW0), call_, err, "test contract");
    }

    uint160 private constant TickMath_MIN_PLUS_ONE = 4295128740;

    function test_otherCallbacks_allRevertHookNotImplemented() public {
        Market memory m = hooked(true);
        bytes memory err = abi.encodeWithSelector(LiqSentryHook.HookNotImplemented.selector);
        ModifyLiquidityParams memory mp = ModifyLiquidityParams(-60, 60, 1, bytes32(0));
        address h = address(hookW0);
        address mgr = address(manager);
        expectRevert(mgr, h, abi.encodeCall(IHooks.beforeInitialize, (user, m.key, 1)), err, "bI");
        expectRevert(mgr, h, abi.encodeCall(IHooks.afterInitialize, (user, m.key, 1, 0)), err, "aI");
        expectRevert(
            mgr, h, abi.encodeCall(IHooks.beforeAddLiquidity, (user, m.key, mp, "")), err, "bA"
        );
        expectRevert(
            mgr,
            h,
            abi.encodeCall(
                IHooks.afterAddLiquidity,
                (user, m.key, mp, BalanceDelta.wrap(0), BalanceDelta.wrap(0), "")
            ),
            err,
            "aA"
        );
        expectRevert(
            mgr, h, abi.encodeCall(IHooks.beforeRemoveLiquidity, (user, m.key, mp, "")), err, "bR"
        );
        expectRevert(
            mgr,
            h,
            abi.encodeCall(
                IHooks.afterRemoveLiquidity,
                (user, m.key, mp, BalanceDelta.wrap(0), BalanceDelta.wrap(0), "")
            ),
            err,
            "aR"
        );
        expectRevert(
            mgr,
            h,
            abi.encodeCall(
                IHooks.afterSwap, (user, m.key, SwapParams(true, -1, 1), BalanceDelta.wrap(0), "")
            ),
            err,
            "aS"
        );
        expectRevert(
            mgr, h, abi.encodeCall(IHooks.beforeDonate, (user, m.key, 1, 1, "")), err, "bD"
        );
        expectRevert(mgr, h, abi.encodeCall(IHooks.afterDonate, (user, m.key, 1, 1, "")), err, "aD");
    }

    /// Same hook, other PoolKeys (spacing / static fee / other pair): swap rejected before the oracle.
    function test_unsupportedPool_sameHookOtherKeys_swapReverts() public {
        bytes memory err = abi.encodeWithSelector(LiqSentryHook.UnsupportedPool.selector);
        Market memory m = hooked(true);
        m.key.tickSpacing = 10;
        m.id = m.key.toId();
        manager.initialize(m.key, FixturePrice.encode(true, 3000));
        expectSwapRevert(m, true, true, WETH_AMT, err, "other tickSpacing");

        Market memory s = hooked(true);
        s.key.fee = 3000; // static fee pool with this hook
        s.id = s.key.toId();
        manager.initialize(s.key, FixturePrice.encode(true, 3000));
        expectSwapRevert(s, true, true, WETH_AMT, err, "static fee key");

        Market memory x = hooked(false); // pair (below, WETH) ...
        x.key.hooks = IHooks(address(hookW0)); // ... with the hook configured for (WETH, above)
        x.id = x.key.toId();
        manager.initialize(x.key, FixturePrice.encode(false, 3000));
        expectSwapRevert(x, false, true, USDC_AMT, err, "other pair");

        // Even with a broken oracle the error is UnsupportedPool: key check runs first.
        setRound(true, 0, 18, block.timestamp);
        expectSwapRevert(m, true, true, WETH_AMT, err, "key check precedes oracle read");
    }

    // ============================================================ within limit: full matrix

    function test_withinLimit_allOrdersDirectionsModes_succeedWith10bpsExecutedFee() public {
        for (uint256 i; i < 8; ++i) {
            bool wethIs0 = i & 1 == 0;
            bool wethIn = i & 2 == 0;
            bool exactIn = i & 4 == 0;
            Market memory m = hooked(wethIs0);
            setOracle18(wethIs0, poolP18(m)); // deviation 0
            SwapResult memory r = routerSwap(m, wethIn, exactIn, amountFor(wethIn, exactIn));
            eq(r.fee, 1000, "executed LP fee = 10 bps (1000 pips)");
            protocolFeeIsZero(m);
            // Direction sanity from the actual price move (canonical P down iff selling WETH).
            check(
                wethIn ? r.p18After < r.p18Before : r.p18After > r.p18Before,
                "price moved as zeroForOne says"
            );
            // zeroForOne <=> currency0 is the input.
            bool zfo = wethIn == wethIs0;
            check(
                zfo ? r.amount0 < 0 && r.amount1 > 0 : r.amount0 > 0 && r.amount1 < 0, "delta signs"
            );
        }
    }

    // ============================================================ fee tiers (executed)

    /// Pool placed `tenths/10` bps ABOVE the oracle by choosing the oracle price; both directions
    /// inside M=200 are allowed. F-02: the worsening one pays the tier of the PRE-swap deviation
    /// (`expected`), the improving one (moves P toward O) pays 10 bps.
    function _tierCase(
        bool wethIs0,
        bool above_,
        uint256 num,
        uint256 den,
        uint24 expected,
        string memory what
    ) private {
        Market memory m = hooked(wethIs0);
        uint256 p = poolP18(m);
        // above: p = o*num/den  => o = p*den/num ;  rounding chosen by caller via num/den order
        uint256 o = above_ ? oracleAt(p, num, den, true) : oracleAt(p, den, num, false);
        setOracle18(wethIs0, o);
        for (uint256 d; d < 2; ++d) {
            bool sellWeth = d == 0;
            // selling WETH lowers P: improving iff P is above O (buying: iff P is below O)
            bool improving = sellWeth ? p > o : p < o;
            uint256 snap = vmSnapshot();
            SwapResult memory r = routerSwap(m, sellWeth, true, amountFor(sellWeth, true));
            eq(r.fee, improving ? 1000 : expected, what);
            vmRevertTo(snap);
        }
    }

    function test_feeTiers_executedFeeMatchesPolicy_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            bool w0 = i == 0;
            _tierCase(w0, true, 10_030, 10_000, 1000, "~30 bps above -> 10 bps");
            _tierCase(w0, false, 10_030, 10_000, 1000, "~30 bps below -> 10 bps");
            _tierCase(w0, true, 10_100, 10_000, 3000, "~100 bps above -> 30 bps");
            _tierCase(w0, false, 10_100, 10_000, 3000, "~100 bps below -> 30 bps");
            _tierCase(w0, true, 10_190, 10_000, 3000, "~190 bps above -> 30 bps");
        }
    }

    /// Exact P18 boundaries through the live hook: oracle such that deviation <= 50 bps vs one
    /// P18 unit beyond; same at 200 bps (M and the 30/60 tier edge coincide in the fixture).
    function test_feeTierBoundary_50bps_onePriceUnit_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            bool w0 = i == 0;
            Market memory m = hooked(w0);
            uint256 p = poolP18(m);
            // pool ABOVE oracle by 50 bps: |p-o|*1e4 <= 50*o  <=>  o >= p*1e4/10050
            uint256 oIn = oracleAt(p, 10_050, 10_000, true); // smallest o still within 50
            setOracle18(w0, oIn);
            // Pool above O: buying WETH raises P further (worsening) -> pays the tier;
            // selling WETH is improving -> 10 bps on both sides of the edge (F-02).
            uint256 snap = vmSnapshot();
            eq(routerSwap(m, false, true, USDC_AMT).fee, 1000, "<= 50 bps -> 10 bps");
            vmRevertTo(snap);
            setOracle18(w0, oIn - 1); // one unit lower oracle => deviation just above 50
            uint256 snap2 = vmSnapshot();
            eq(routerSwap(m, false, true, USDC_AMT).fee, 3000, "50 bps + 1 unit -> 30 bps");
            vmRevertTo(snap2);
            eq(routerSwap(m, true, true, WETH_AMT).fee, 1000, "50 bps + 1 unit, improving: 10");
            vmRevertTo(snap);
        }
    }

    function test_guardAndTierBoundary_200bps_onePriceUnit_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            bool w0 = i == 0;
            Market memory m = hooked(w0);
            uint256 p = poolP18(m);
            uint256 oIn = oracleAt(p, 10_200, 10_000, true); // pool exactly/just within +200 bps
            setOracle18(w0, oIn);
            uint256 snap = vmSnapshot();
            // within M: worsening direction (buy WETH, raises P further) still allowed, 30 bps.
            eq(routerSwap(m, false, true, USDC_AMT).fee, 3000, "<= 200: worsening allowed, 30 bps");
            vmRevertTo(snap);
            setOracle18(w0, oIn - 1); // one unit past M
            expectSwapRevert(
                m,
                false,
                true,
                USDC_AMT,
                abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p, oIn - 1),
                "200 bps + 1 unit: worsening blocked"
            );
            eq(
                routerSwap(m, true, true, WETH_AMT).fee,
                1000,
                "200 bps + 1 unit: improving pays 10 bps (F-02)"
            );
            vmRevertTo(snap);
        }
    }

    // ============================================================ guard outside M: full matrix

    /// Pool 300 bps ABOVE oracle: only selling WETH (P down) is allowed, at 10 bps (F-02); buying is
    /// blocked with the exact pre-state prices. Then 300 bps BELOW: mirror image.
    function test_guardOutsideLimit_matrix_ordersDirectionsModes() public {
        for (uint256 i; i < 8; ++i) {
            bool wethIs0 = i & 1 == 0;
            bool poolHigh = i & 2 == 0;
            bool exactIn = i & 4 == 0;
            Market memory m = hooked(wethIs0);
            uint256 p = poolP18(m);
            uint256 o = poolHigh ? p * 10_000 / 10_300 : p * 10_000 / 9_700;
            setOracle18(wethIs0, o);
            uint256 snap = vmSnapshot();
            bool improvingWethIn = poolHigh; // selling WETH lowers P
            SwapResult memory r =
                routerSwap(m, improvingWethIn, exactIn, amountFor(improvingWethIn, exactIn));
            eq(r.fee, 1000, "improving allowed at 10 bps (F-02)");
            check(poolHigh ? r.p18After < p : r.p18After > p, "moved toward oracle");
            vmRevertTo(snap);
            expectSwapRevert(
                m,
                !improvingWethIn,
                exactIn,
                amountFor(!improvingWethIn, exactIn),
                abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p, o),
                "worsening blocked"
            );
            vmRevertTo(snap);
        }
    }

    // ============================================================ oracle fail-closed

    function test_oracleInvalid_everyTypedError_blocksSwap_bothOrdersBothModes() public {
        for (uint256 i; i < 4; ++i) {
            bool w0 = i & 1 == 0;
            bool exactIn = i & 2 == 0;
            Market memory m = hooked(w0);
            uint256 snap = vmSnapshot();
            uint256 amt = amountFor(true, exactIn);

            setRound(w0, 0, 18, block.timestamp);
            expectSwapRevert(
                m,
                true,
                exactIn,
                amt,
                abi.encodeWithSelector(Oracle.BadOraclePrice.selector, int256(0)),
                "zero"
            );
            setRound(w0, -3000e18, 18, block.timestamp);
            expectSwapRevert(
                m,
                true,
                exactIn,
                amt,
                abi.encodeWithSelector(Oracle.BadOraclePrice.selector, int256(-3000e18)),
                "negative"
            );
            setRound(w0, 3000e18, 18, 0);
            expectSwapRevert(
                m,
                true,
                exactIn,
                amt,
                abi.encodeWithSelector(Oracle.NoOracleTimestamp.selector),
                "no ts"
            );
            setRound(w0, 3000e18, 18, block.timestamp + 1);
            expectSwapRevert(
                m,
                true,
                exactIn,
                amt,
                abi.encodeWithSelector(
                    Oracle.FutureOracleTimestamp.selector, block.timestamp + 1, block.timestamp
                ),
                "future"
            );
            setRound(w0, 3000e8, 8, block.timestamp);
            expectSwapRevert(
                m,
                true,
                exactIn,
                amt,
                abi.encodeWithSelector(Oracle.OracleDecimalsMismatch.selector, uint8(8), uint8(18)),
                "decimals"
            );
            setRound(w0, 3000e18, 18, block.timestamp);
            vm.warp(block.timestamp + MAX_AGE + 1);
            expectSwapRevert(
                m,
                true,
                exactIn,
                amt,
                abi.encodeWithSelector(
                    Oracle.StaleOraclePrice.selector, T0, T0 + MAX_AGE + 1, MAX_AGE
                ),
                "stale after warp"
            );
            vmRevertTo(snap);
        }
    }

    function test_oracleStale_ageEqualToMaxAge_stillTrades() public {
        Market memory m = hooked(true);
        setOracle18(true, poolP18(m));
        vm.warp(T0 + MAX_AGE);
        eq(routerSwap(m, true, true, WETH_AMT).fee, 1000, "age == maxAge accepted");
    }

    // ============================================================ return value / sender

    /// The hook ALWAYS returns OVERRIDE_FEE_FLAG on an allowed path (dynamic pool stored fee is 0)
    /// and a zero delta; its answer does not depend on `sender` (router, not the trader).
    function testFuzz_beforeSwap_returnFlaggedFee_independentOfSender(
        address sender,
        uint256 oBps,
        bool zfo,
        bool w0
    ) public {
        Market memory m = hooked(w0);
        uint256 p = poolP18(m);
        oBps = 9_000 + oBps % 2_001; // oracle in [0.9p, 1.1p]
        setOracle18(w0, p * oBps / 10_000);
        vm.prank(address(manager));
        try hookFor(w0).beforeSwap(sender, m.key, SwapParams(zfo, -1e15, 0), "") returns (
            bytes4 sel, BeforeSwapDelta delta, uint24 fee
        ) {
            check(sel == IHooks.beforeSwap.selector, "selector");
            check(BeforeSwapDelta.unwrap(delta) == 0, "zero delta");
            check(fee & LPFeeLibrary.OVERRIDE_FEE_FLAG != 0, "override flag set");
            uint24 raw = fee & ~LPFeeLibrary.OVERRIDE_FEE_FLAG;
            check(raw == 1000 || raw == 3000 || raw == 6000, "tier");
            // same call with another sender gives the same answer
            vm.prank(address(manager));
            (,, uint24 fee2) =
                hookFor(w0).beforeSwap(address(0xdead), m.key, SwapParams(zfo, -1e15, 0), "");
            eq(fee2, fee, "sender-independent");
        } catch (bytes memory reason) {
            check(
                bytes4(reason) == LiqSentryHook.WorseningSwapBlocked.selector, "only guard reject"
            );
        }
    }

    function test_hookHoldsNoTokens_afterSwapsBothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            routerSwap(m, true, true, WETH_AMT);
            routerSwap(m, false, false, WETH_AMT);
            address h = address(m.key.hooks);
            eq(weth.balanceOf(h), 0, "no WETH");
            eq(m.usdc.balanceOf(h), 0, "no MockUSDC");
            eq(h.balance, 0, "no ETH");
        }
    }

    // ============================================================ util

    function vmSnapshot() internal returns (uint256) {
        return SnapVm(address(vm)).snapshotState();
    }

    function vmRevertTo(uint256 id) internal {
        check(SnapVm(address(vm)).revertToState(id), "revertToState");
    }
}

interface SnapVm {
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
}

