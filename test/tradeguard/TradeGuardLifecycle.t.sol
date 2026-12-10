// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardLPFixture} from "./helpers/TradeGuardLPFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {
    MockPriceOracleAdapter as Oracle
} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {PositionInfo} from "@uniswap/v4-periphery/src/libraries/PositionInfoLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";

/// P4-04 — the Phase 3 LP lifecycle re-run on HOOKED pools (dynamic fee + LiqSentryHook) through
/// the official PositionManager, and the core liveness promise of TradeGuard: a broken oracle
/// blocks SWAPS but never blocks decrease / collect / burn (nor mint / increase).
contract TradeGuardLifecycleTest is TradeGuardLPFixture {
    function expectBurned(uint256 id) private {
        expectRevert(
            user,
            address(posm),
            abi.encodeWithSignature("ownerOf(uint256)", id),
            stringError("NOT_MINTED"),
            "burned NFT"
        );
        eq(PositionInfo.unwrap(posm.positionInfo(id)), 0, "position info cleared");
    }

    function increaseChecked(Market memory m, uint256 id, address caller, uint128 l) private {
        (uint256 a, uint256 b) = principal(m, l, true);
        // principal + 1 wei slack per token: PosM settles the exact rounded-up amounts.
        executePosition(
            caller,
            changePlan(
                m, id, l, true, SafeCast.toUint128(a + 1), SafeCast.toUint128(b + 1), caller
            ),
            deadline()
        );
    }

    /// Trader swap on the hooked pool through UniversalRouter; returns the EXECUTED fee.
    function hookedSwap(Market memory m, bool wethIn, uint256 amount) private returns (uint24 fee) {
        (bytes memory cmds, bytes[] memory inputs) = plan(m, wethIn, true, amount);
        vm.recordLogs();
        vm.prank(swapper());
        router.execute(cmds, inputs, deadline());
        (fee,,) = swapEvent(m);
        assertRouterClean(m);
    }

    // ------------------------------------------------------------ full lifecycle

    function test_lifecycle_mintSwapIncreaseDecreaseCollectBurn_hookedPool_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            uint256 id = mintChecked(m, user, user, LIQ);
            setOracle18(m.wethIs0, poolP18(m));
            eq(hookedSwap(m, true, 0.05 ether), 1000, "swap 1 (sell WETH): 10 bps executed");
            setOracle18(m.wethIs0, poolP18(m));
            eq(hookedSwap(m, false, 150e6), 1000, "swap 2 (buy WETH): 10 bps executed");
            (uint256 f0, uint256 f1) = fees(m, id);
            check(f0 > 0 && f1 > 0, "dynamic-fee pool accrued LP fees on both tokens");

            increaseChecked(m, id, user, LIQ / 2);
            verifyPosition(m, id, user, LIQ + LIQ / 2);
            withdrawChecked(m, id, user, user, LIQ / 2, false); // decrease (+ fees)
            verifyPosition(m, id, user, LIQ);
            setOracle18(m.wethIs0, poolP18(m));
            hookedSwap(m, true, 0.02 ether);
            withdrawChecked(m, id, user, stranger, 0, false); // collect only, to another address
            withdrawChecked(m, id, user, user, LIQ, true); // burn: principal + remaining fees
            expectBurned(id);
            eq(reader.getLiquidity(m.id), 0, "hooked pool emptied");
            eq(weth.balanceOf(address(m.key.hooks)), 0, "hook holds no WETH");
            eq(m.usdc.balanceOf(address(m.key.hooks)), 0, "hook holds no MockUSDC");
        }
    }

    function test_unauthorized_increaseDecreaseCollectBurn_onHookedPool() public {
        Market memory m = hooked(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        hookedSwap(m, true, 0.01 ether);
        bytes[4] memory plans = [
            changePlan(m, id, 1, true, 0, 0, stranger),
            changePlan(m, id, 1, false, 0, 0, stranger),
            changePlan(m, id, 0, false, 0, 0, stranger),
            burnPlan(m, id, 0, 0, stranger)
        ];
        for (uint256 k; k < 4; ++k) {
            rejectPosition(
                m,
                id,
                stranger,
                plans[k],
                deadline(),
                abi.encodeWithSelector(IPositionManager.NotApproved.selector, stranger)
            );
        }
        expectRevert(
            stranger,
            address(posm),
            abi.encodeWithSignature("transferFrom(address,address,uint256)", user, stranger, id),
            stringError("NOT_AUTHORIZED"),
            "unauthorized NFT transfer"
        );
        verifyPosition(m, id, user, LIQ);
    }

    // ------------------------------------------------------------ oracle broken: LP still exits

    function test_staleOracle_blocksSwap_butDecreaseCollectBurnSucceed_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            uint256 snap = snap_();
            uint256 id = mintChecked(m, user, user, LIQ);
            hookedSwap(m, true, 0.05 ether); // fees accrue while the oracle is fresh
            vm.warp(block.timestamp + MAX_AGE + 1); // oracle now stale
            uint256 u = oracleFor(m.wethIs0).updatedAt();
            expectSwapRevert(
                m,
                false,
                true,
                150e6,
                abi.encodeWithSelector(
                    Oracle.StaleOraclePrice.selector, u, block.timestamp, MAX_AGE
                ),
                "stale oracle blocks the swap"
            );
            approvePosm(user); // renew P3-style Permit2 allowance at the new timestamp
            withdrawChecked(m, id, user, user, LIQ / 4, false); // decrease
            withdrawChecked(m, id, user, user, 0, false); // collect
            withdrawChecked(m, id, user, user, LIQ - LIQ / 4, true); // burn
            expectBurned(id);
            restore_(snap);
        }
    }

    function test_invalidOracle_everyKind_neverBlocksLpExitOrEntry() public {
        Market memory m = hooked(false);
        uint256 id = mintChecked(m, user, user, LIQ);
        hookedSwap(m, true, 0.05 ether);
        int256[4] memory answers = [int256(0), int256(-1), int256(3000e18), int256(3000e18)];
        uint256[4] memory stamps = [block.timestamp, block.timestamp, 0, block.timestamp + 7];
        for (uint256 k; k < 4; ++k) {
            setRound(m.wethIs0, answers[k], 18, stamps[k]);
            // swaps fail closed ...
            (bytes memory cmds, bytes[] memory inputs) = plan(m, true, true, 0.01 ether);
            vm.prank(swapper());
            (bool ok,) = address(router)
                .call(
                    abi.encodeWithSignature(
                        "execute(bytes,bytes[],uint256)", cmds, inputs, deadline()
                    )
                );
            check(!ok, "swap must fail with invalid oracle");
            // ... LP entry and exit do not consult the oracle at all.
            increaseChecked(m, id, user, 1e14);
            withdrawChecked(m, id, user, user, 1e14, false);
            withdrawChecked(m, id, user, user, 0, false);
        }
        withdrawChecked(m, id, user, user, LIQ, true);
        expectBurned(id);
    }

    /// Mint and increase also work while the oracle is broken (LP add is not gated).
    function test_staleOracle_mintAndIncreaseStillWork() public {
        Market memory m = hooked(true);
        vm.warp(block.timestamp + MAX_AGE + 100);
        approvePosm(user);
        uint256 id = mintChecked(m, user, user, LIQ);
        increaseChecked(m, id, user, LIQ);
        verifyPosition(m, id, user, 2 * LIQ);
    }

    // ------------------------------------------------------------ fuzz

    /// Random oracle offset in [-5%, +5%] and random direction: the outcome is exactly
    /// "allowed with a tier fee" or "WorseningSwapBlocked", and LP exit always works afterwards.
    function testFuzz_guardOutcomeThenLpExit(uint256 offsetSeed, bool wethIn, bool w0) public {
        Market memory m = hooked(w0);
        uint256 id = mintChecked(m, user, user, LIQ);
        uint256 p = poolP18(m);
        uint256 o = p * (9_500 + offsetSeed % 1_001) / 10_000;
        setOracle18(w0, o);
        uint256 delta = p > o ? p - o : o - p;
        bool within = delta * 10_000 <= MAX_DEV * o;
        bool improving = wethIn ? p > o : p < o; // selling WETH lowers canonical P
        if (within || improving) {
            uint24 fee = hookedSwap(m, wethIn, wethIn ? 0.01 ether : 30e6);
            // F-02: improving pays 10 bps at any deviation, otherwise the deviation tier.
            uint24 expected = improving
                ? 1000
                : (delta * 10_000 <= 50 * o ? 1000 : (delta * 10_000 <= 200 * o ? 3000 : 6000));
            eq(fee, expected, "executed fee = model tier");
        } else {
            expectSwapRevert(
                m,
                wethIn,
                true,
                wethIn ? 0.01 ether : 30e6,
                abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p, o),
                "model says blocked"
            );
        }
        withdrawChecked(m, id, user, user, LIQ, true);
        expectBurned(id);
    }

    function snap_() private returns (uint256) {
        return SnapVm2(address(vm)).snapshotState();
    }

    function restore_(uint256 id) private {
        check(SnapVm2(address(vm)).revertToState(id), "revertToState");
    }
}

interface SnapVm2 {
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
}
