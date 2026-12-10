// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4RouterFixture} from "../integration/v4/helpers/V4RouterFixture.sol";
import {V4PositionFixture} from "../integration/v4/helpers/V4PositionFixture.sol";
import {FixturePrice} from "../integration/v4/helpers/FixturePrice.sol";
import {TradeGuardBase} from "./helpers/TradeGuardFixture.sol";
import {IPoolInitializer_v4} from "@uniswap/v4-periphery/src/interfaces/IPoolInitializer_v4.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IMulticall_v4} from "@uniswap/v4-periphery/src/interfaces/IMulticall_v4.sol";
import {SlippageCheck} from "@uniswap/v4-periphery/src/libraries/SlippageCheck.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";

/// p4-14 — negative test for the p4-10 claim (TH-025 / F-01 part 2). The LP creates the hooked
/// pool and mints its first liquidity in ONE PositionManager.multicall([initializePool,
/// modifyLiquidities(MINT_POSITION, SETTLE_PAIR)]) with maxima = exact principal at the INTENDED
/// price (same construction as script/local/P4TradeGuardLocal.s.sol initAndMintCalls).
/// initializePool swallows "already initialized", so if an attacker initialized the same PoolKey
/// first at ANOTHER price, the claim is: the mint exceeds its maxima and the whole transaction
/// reverts — the LP loses nothing and no position is minted at the wrong price.
/// Hooked pools here are NOT initialized in setUp (unlike TradeGuardLPFixture).
contract TradeGuardInitFrontRunTest is V4PositionFixture, TradeGuardBase {
    address internal immutable attacker = actor("init-attacker");
    uint256 internal constant INTENDED = 3000; // MockUSDC per WETH, P2 fixture price

    function setUp() public override(V4RouterFixture, V4PositionFixture) {
        V4PositionFixture.setUp();
        vm.warp(T0);
        (oracleW0, hookW0, minedIterationsW0) = deployGuard(true);
        (oracleW1, hookW1, minedIterationsW1) = deployGuard(false);
        fund(lp, 2000 ether, 10_000_000e6);
        approvePosm(lp);
        for (uint256 i; i < 2; ++i) {
            (uint160 sp,,,) = reader.getSlot0(hooked(i == 0).id);
            eq(sp, 0, "hooked pool starts uninitialized");
        }
    }

    // ------------------------------------------------------------ helpers

    /// Principal core charges to add LIQ at sqrt price `sp` (Pool.modifyLiquidity branches on the
    /// slot0 tick; adding liquidity rounds UP).
    function need(Market memory m, uint160 sp) private pure returns (uint256 a0, uint256 a1) {
        uint160 lo = TickMath.getSqrtPriceAtTick(m.lower);
        uint160 up = TickMath.getSqrtPriceAtTick(m.upper);
        int24 tick = TickMath.getTickAtSqrtPrice(sp);
        if (tick < m.lower) {
            a0 = SqrtPriceMath.getAmount0Delta(lo, up, LIQ, true);
        } else if (tick < m.upper) {
            a0 = SqrtPriceMath.getAmount0Delta(sp, up, LIQ, true);
            a1 = SqrtPriceMath.getAmount1Delta(lo, sp, LIQ, true);
        } else {
            a1 = SqrtPriceMath.getAmount1Delta(lo, up, LIQ, true);
        }
    }

    /// The LP's single transaction, maxima = exact principal at the intended price.
    function initMintPayload(Market memory m, uint160 intended)
        private
        view
        returns (bytes memory payload, uint128 max0, uint128 max1)
    {
        (uint256 a0, uint256 a1) = need(m, intended);
        (max0, max1) = (SafeCast.toUint128(a0), SafeCast.toUint128(a1));
        bytes[] memory calls = new bytes[](2);
        calls[0] = abi.encodeCall(IPoolInitializer_v4.initializePool, (m.key, intended));
        calls[1] = abi.encodeCall(
            IPositionManager.modifyLiquidities, (mintPlan(m, LIQ, max0, max1, lp), deadline())
        );
        payload = abi.encodeCall(IMulticall_v4.multicall, (calls));
    }

    /// Exact revert SlippageCheck.validateMaxIn produces (amount0 is checked first).
    function expectedRevert(Market memory m, uint160 sp, uint128 max0, uint128 max1)
        private
        pure
        returns (bytes memory)
    {
        (uint256 a0, uint256 a1) = need(m, sp);
        if (a0 > max0) {
            return abi.encodeWithSelector(
                SlippageCheck.MaximumAmountExceeded.selector, max0, SafeCast.toUint128(a0)
            );
        }
        if (a1 > max1) {
            return abi.encodeWithSelector(
                SlippageCheck.MaximumAmountExceeded.selector, max1, SafeCast.toUint128(a1)
            );
        }
        return "";
    }

    function lpState(Market memory m) private view returns (bytes32) {
        (uint160 sp, int24 tick,,) = reader.getSlot0(m.id);
        return keccak256(
            abi.encode(
                sp,
                tick,
                reader.getLiquidity(m.id),
                posm.nextTokenId(),
                token0(m).balanceOf(lp),
                token1(m).balanceOf(lp),
                token0(m).balanceOf(address(manager)),
                token1(m).balanceOf(address(manager))
            )
        );
    }

    /// Attacker initializes the hooked key at `attackSp`; the LP's atomic init+mint at INTENDED
    /// must revert with the exact MaximumAmountExceeded and leave everything as the attacker left it.
    function frontRunReverts(bool wethIs0, uint160 attackSp, string memory what) private {
        Market memory m = hooked(wethIs0);
        uint160 intended = FixturePrice.encode(wethIs0, INTENDED);
        check(attackSp != intended, "attacker price differs");
        vm.prank(attacker);
        manager.initialize(m.key, attackSp);

        (bytes memory payload, uint128 max0, uint128 max1) = initMintPayload(m, intended);
        bytes memory reason = expectedRevert(m, attackSp, max0, max1);
        check(reason.length > 0, "attacker price must need more than the maxima");
        bytes32 before = lpState(m);
        expectRevert(lp, address(posm), payload, reason, what);
        check(lpState(m) == before, "reverted tx: LP balances, pool, NFT counter unchanged");
        eq(reader.getLiquidity(m.id), 0, "no liquidity minted at the attacker price");
        (uint160 sp,,,) = reader.getSlot0(m.id);
        eq(sp, attackSp, "pool stays at the attacker price (LP did not overwrite it)");

        (uint128 maxV, uint128 reqV) = abi.decode(_tail(reason), (uint128, uint128));
        emit log_named_uint(string.concat(what, ".attackSqrtP"), attackSp);
        emit log_named_uint(string.concat(what, ".intendedSqrtP"), intended);
        emit log_named_uint(string.concat(what, ".revert.maximumAmount"), maxV);
        emit log_named_uint(string.concat(what, ".revert.amountRequested"), reqV);
    }

    function _tail(bytes memory reason) private pure returns (bytes memory out) {
        out = new bytes(reason.length - 4);
        for (uint256 i; i < out.length; ++i) {
            out[i] = reason[i + 4];
        }
    }

    // ------------------------------------------------------------ negative: attacker front-runs

    /// Attacker price HIGHER than intended (in MockUSDC per WETH), still inside the LP range.
    function test_frontRunInit_higherPriceInRange_lpTxReverts_bothOrders() public {
        frontRunReverts(true, FixturePrice.encode(true, 3300), "w0.up3300");
        frontRunReverts(false, FixturePrice.encode(false, 3300), "w1.up3300");
    }

    /// Attacker price LOWER than intended, still inside the LP range.
    function test_frontRunInit_lowerPriceInRange_lpTxReverts_bothOrders() public {
        frontRunReverts(true, FixturePrice.encode(true, 2700), "w0.down2700");
        frontRunReverts(false, FixturePrice.encode(false, 2700), "w1.down2700");
    }

    /// Attacker price outside the LP range: the position would be one-sided.
    function test_frontRunInit_priceAboveRange_lpTxReverts_bothOrders() public {
        frontRunReverts(true, FixturePrice.encode(true, 9000), "w0.up9000");
        frontRunReverts(false, FixturePrice.encode(false, 9000), "w1.up9000");
    }

    function test_frontRunInit_priceBelowRange_lpTxReverts_bothOrders() public {
        frontRunReverts(true, FixturePrice.encode(true, 1000), "w0.down1000");
        frontRunReverts(false, FixturePrice.encode(false, 1000), "w1.down1000");
    }

    /// Any valid attacker sqrt price: the LP tx reverts EXACTLY when core would charge more than
    /// the maxima; when it does not revert, the pool price is within 1e-9 (relative, in sqrt price)
    /// of the intended one — i.e. there is no mint at a materially wrong price.
    function testFuzz_frontRunInit_anyPrice_revertsOrMintsAtIntendedPrice(
        uint160 seed,
        bool wethIs0
    ) public {
        uint160 span = TickMath.MAX_SQRT_PRICE - TickMath.MIN_SQRT_PRICE;
        frontRunOrNear(wethIs0, TickMath.MIN_SQRT_PRICE + seed % span);
    }

    /// Same property right next to the intended price, where rounding of the maxima matters.
    function testFuzz_frontRunInit_nearIntendedPrice_revertsOrMintsAtIntendedPrice(
        int64 delta,
        bool wethIs0
    ) public {
        uint160 intended = FixturePrice.encode(wethIs0, INTENDED);
        int256 d = int256(delta) % 1e14; // |d| < 1e14 sqrt-price units around the intended price
        // intended > 4e24 >> 1e14, so the sum stays positive and inside the valid sqrt range.
        uint256 attack;
        if (d >= 0) {
            // forge-lint: disable-next-line(unsafe-typecast)
            attack = uint256(intended) + uint256(d); // d >= 0 checked
        } else {
            // forge-lint: disable-next-line(unsafe-typecast)
            attack = uint256(intended) - uint256(-d); // -d > 0, |d| < 1e14
        }
        frontRunOrNear(wethIs0, SafeCast.toUint160(attack));
    }

    function frontRunOrNear(bool wethIs0, uint160 attackSp) private {
        Market memory m = hooked(wethIs0);
        uint160 intended = FixturePrice.encode(wethIs0, INTENDED);
        vm.prank(attacker);
        manager.initialize(m.key, attackSp);
        (bytes memory payload, uint128 max0, uint128 max1) = initMintPayload(m, intended);
        bytes memory reason = expectedRevert(m, attackSp, max0, max1);
        if (reason.length > 0) {
            bytes32 before = lpState(m);
            expectRevert(lp, address(posm), payload, reason, "fuzz front-run");
            check(lpState(m) == before, "fuzz: reverted tx changed nothing");
        } else {
            uint256 diff = attackSp > intended ? attackSp - intended : intended - attackSp;
            check(diff * 1e9 <= intended, "fuzz: mint only succeeds at ~the intended price");
            uint256 id = posm.nextTokenId();
            vm.prank(lp);
            (bool ok,) = address(posm).call(payload);
            check(ok, "fuzz: tx within maxima succeeds");
            eq(posm.getPositionLiquidity(id), LIQ, "fuzz: position minted");
        }
    }

    /// Rounding granularity, stated honestly: one sqrt-price unit away from the intended price the
    /// principal still fits the rounded-up maxima, so the tx does NOT revert. The pool then sits
    /// 1 unit (relative ~2e-25 .. 7e-34) from the intended price — not a materially wrong price.
    function oneUnitOff(bool up) private {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            uint160 intended = FixturePrice.encode(m.wethIs0, INTENDED);
            uint160 attackSp = up ? intended + 1 : intended - 1;
            (, uint128 max0, uint128 max1) = initMintPayload(m, intended);
            eq(expectedRevert(m, attackSp, max0, max1).length, 0, "1 unit off fits the maxima");
            frontRunOrNear(m.wethIs0, attackSp);
            (uint160 sp,,,) = reader.getSlot0(m.id);
            eq(sp, attackSp, "pool at attacker price, 1 unit from intended");
        }
    }

    function test_frontRunInit_oneUnitAbove_withinMaxima_mints_bothOrders() public {
        oneUnitOff(true);
    }

    function test_frontRunInit_oneUnitBelow_withinMaxima_mints_bothOrders() public {
        oneUnitOff(false);
    }

    // ------------------------------------------------------------ positive control

    /// Nobody front-runs: the same single transaction creates the pool at the intended price and
    /// mints LIQ, charging exactly the maxima (in range, both sides) — no slack was needed.
    function test_noFrontRun_atomicInitMint_succeeds_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            uint160 intended = FixturePrice.encode(m.wethIs0, INTENDED);
            (bytes memory payload, uint128 max0, uint128 max1) = initMintPayload(m, intended);
            check(max0 > 0 && max1 > 0, "intended price is inside the LP range");
            uint256 id = posm.nextTokenId();
            uint256 b0 = token0(m).balanceOf(lp);
            uint256 b1 = token1(m).balanceOf(lp);

            vm.prank(lp);
            (bool ok, bytes memory ret) = address(posm).call(payload);
            check(ok, "atomic init+mint succeeds");
            bytes[] memory results = abi.decode(ret, (bytes[]));
            int24 tick = abi.decode(results[0], (int24));
            check(tick != type(int24).max, "initializePool really initialized (not swallowed)");

            (uint160 sp,,,) = reader.getSlot0(m.id);
            eq(sp, intended, "pool created at the intended price");
            eq(reader.getLiquidity(m.id), LIQ, "LIQ active");
            verifyPosition(m, id, lp, LIQ);
            eq(b0 - token0(m).balanceOf(lp), max0, "LP paid exactly max0");
            eq(b1 - token1(m).balanceOf(lp), max1, "LP paid exactly max1");
            cleanPosition(m);
        }
    }
}
