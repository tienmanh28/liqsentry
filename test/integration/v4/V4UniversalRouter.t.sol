// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Pool} from "@uniswap/v4-core/src/libraries/Pool.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {ActionConstants} from "@uniswap/v4-periphery/src/libraries/ActionConstants.sol";
import {BaseActionsRouter} from "@uniswap/v4-periphery/src/base/BaseActionsRouter.sol";
import {DeltaResolver} from "@uniswap/v4-periphery/src/base/DeltaResolver.sol";
import {ImmutableState} from "@uniswap/v4-periphery/src/base/ImmutableState.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {
    IUniversalRouter
} from "@uniswap/universal-router/contracts/interfaces/IUniversalRouter.sol";
import {Dispatcher} from "@uniswap/universal-router/contracts/base/Dispatcher.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {
    UnsupportedProtocol
} from "@uniswap/universal-router/contracts/deploy/UnsupportedProtocol.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {V4RouterFixture, RouterVm} from "./helpers/V4RouterFixture.sol";
import {V4SwapReference} from "./helpers/V4SwapReference.sol";

/// P2-02: official UniversalRouter 2.1.2 V4_SWAP execution against the official PoolManager with
/// official Permit2 AllowanceTransfer payment. Every success path is checked against the
/// independent single-step reference + Python-bigint golden vectors and real balance deltas.
contract V4UniversalRouterTest is V4RouterFixture {
    using PoolIdLibrary for PoolKey;

    // Python-bigint golden vectors (L=2e16, fixture price 3000), identical for both orderings.
    uint256 private constant GOLD_IN_OUT_1_WETH = 2982855620;
    uint256 private constant GOLD_IN_OUT_3000_USDC = 994285206705014474;
    uint160 private constant GOLD_IN_SQRT_W0_WETH = 4327688871383426420006749;
    uint160 private constant GOLD_IN_SQRT_W1_WETH = 1450451250526262573706212094671426;
    uint160 private constant GOLD_IN_SQRT_W0_USDC = 4351353751578787721118635;
    uint160 private constant GOLD_IN_SQRT_W1_USDC = 1442562957127808806668916574046139;
    uint256 private constant GOLD_OUT_WETH_FOR_3000_USDC = 1005763423654489678;
    uint256 private constant GOLD_OUT_USDC_FOR_1_WETH = 3017290272;
    uint160 private constant GOLD_OUT_SQRT_W0_WETH = 4327620955497639838792489;
    uint160 private constant GOLD_OUT_SQRT_W1_WETH = 1450474013305739506403149149882602;
    uint160 private constant GOLD_OUT_SQRT_W0_USDC = 4351422039917218519209447;
    uint160 private constant GOLD_OUT_SQRT_W1_USDC = 1442540318499213279597496731230377;

    // ================================================================ verification core

    function assertTickBrackets(uint160 price, int24 tick) private pure {
        check(TickMath.getSqrtPriceAtTick(tick) <= price, "tick lower bracket");
        if (tick < TickMath.MAX_TICK) {
            check(TickMath.getSqrtPriceAtTick(tick + 1) > price, "tick upper bracket");
        }
    }

    /// Single-step precondition for the reference (see P2-01).
    function assertSingleStep(Market memory m, int24 startTick, int24 endTick, bool zeroForOne)
        private
        pure
    {
        int24 compressed = startTick / SPACING;
        if (startTick < 0 && startTick % SPACING != 0) compressed--;
        if (zeroForOne) {
            int24 wordLow = (compressed >> 8) * 256 * SPACING;
            check(endTick >= wordLow && endTick > m.lower, "zeroForOne stayed in one step");
        } else {
            int24 wordHigh = (((compressed + 1) >> 8) * 256 + 255) * SPACING;
            check(endTick < wordHigh && endTick < m.upper, "oneForZero stayed in one step");
        }
    }

    struct Before {
        uint160 sqrt;
        int24 tick;
        uint128 liquidity;
        uint256 growth0;
        uint256 growth1;
        uint256 whoIn;
        uint256 whoOut;
        uint256 manager0;
        uint256 manager1;
        uint48 nonce;
    }

    /// Executes ONE official V4_SWAP through UniversalRouter.execute(commands, inputs, deadline)
    /// with bounded two-layer approvals (cap = amountIn for exact-in, maxIn for exact-out) and
    /// verifies balances, allowances, router residue, pool state, deltas and events.
    /// bound == 0 selects the tight bound from the reference (minOut == out, maxIn == in).
    function routerSwapAndVerify(
        Market memory m,
        address who,
        bool exactIn,
        bool wethIn,
        uint256 amount,
        uint256 bound
    ) internal returns (V4SwapReference.Step memory e) {
        (bool zeroForOne,,) = currencies(m, wethIn);
        (ERC20 tin, ERC20 tout) = tokens(m, wethIn);
        Before memory b;
        (b.sqrt, b.tick,,) = reader.getSlot0(m.id);
        b.liquidity = reader.getLiquidity(m.id);
        e = exactIn
            ? V4SwapReference.exactInput(b.sqrt, b.liquidity, amount, zeroForOne, FEE)
            : V4SwapReference.exactOutput(b.sqrt, b.liquidity, amount, zeroForOne, FEE);
        if (bound == 0) bound = exactIn ? e.amountOut : e.consumed;
        uint256 cap = exactIn ? amount : bound;
        uint256 when = deadline();
        approveRouter(who, tin, cap, when);
        (bytes memory commands, bytes[] memory inputs) = exactIn
            ? planExactIn(m, wethIn, amount, bound, true)
            : planExactOut(m, wethIn, amount, bound);

        (b.growth0, b.growth1) = reader.getFeeGrowthGlobals(m.id);
        b.whoIn = tin.balanceOf(who);
        b.whoOut = tout.balanceOf(who);
        b.manager0 = token0(m).balanceOf(address(manager));
        b.manager1 = token1(m).balanceOf(address(manager));
        (,, b.nonce) = permit2.allowance(who, address(tin), address(router));

        vm.recordLogs();
        vm.prank(who);
        router.execute(commands, inputs, when);
        RouterVm.Log[] memory logs = vm.getRecordedLogs();

        // Actual token movement, not just return values.
        eq(tin.balanceOf(who), b.whoIn - e.consumed, "payer spent actual input only");
        eq(tout.balanceOf(who), b.whoOut + e.amountOut, "recipient received output");
        check(e.consumed <= cap, "input within reviewed cap");
        if (exactIn) eq(e.consumed, amount, "exact input fully consumed");
        else eq(e.amountOut, amount, "exact output delivered");
        // Layer 1 and layer 2 both decrease by the actual spend; the rest stays as exposure.
        eq(tin.allowance(who, address(permit2)), cap - e.consumed, "L1 ERC20->Permit2 remainder");
        (uint160 l2, uint48 exp, uint48 nonce) =
            permit2.allowance(who, address(tin), address(router));
        eq(l2, cap - e.consumed, "L2 Permit2->Router remainder");
        eq(exp, when, "L2 expiration unchanged");
        eq(nonce, b.nonce, "L2 nonce unchanged by transferFrom");
        assertRouterClean(m);

        (uint160 sqrtAfter, int24 tickAfter, uint24 protocolFee, uint24 lpFee) =
            reader.getSlot0(m.id);
        eq(sqrtAfter, e.sqrtAfter, "sqrtPrice read-back = reference");
        if (zeroForOne) check(sqrtAfter < b.sqrt || e.amountOut == 0, "zeroForOne lowers price");
        else check(sqrtAfter > b.sqrt || e.amountOut == 0, "oneForZero raises price");
        assertTickBrackets(sqrtAfter, tickAfter);
        assertSingleStep(m, b.tick, tickAfter, zeroForOne);
        eq(reader.getLiquidity(m.id), b.liquidity, "in-range swap keeps liquidity");
        check(protocolFee == 0 && lpFee == FEE, "static 0.30% fee, zero protocol fee");
        (uint256 g0, uint256 g1) = reader.getFeeGrowthGlobals(m.id);
        eq(zeroForOne ? g0 - b.growth0 : g1 - b.growth1, e.feeGrowthDelta, "input fee growth");
        eq(zeroForOne ? g1 : g0, zeroForOne ? b.growth1 : b.growth0, "output fee growth flat");

        // Events: Swap(sender=router) -> Permit2-pulled input Transfer -> output take Transfer.
        int256 d0 = SafeCast.toInt256(token0(m).balanceOf(address(manager)))
            - SafeCast.toInt256(b.manager0);
        int256 d1 = SafeCast.toInt256(token1(m).balanceOf(address(manager)))
            - SafeCast.toInt256(b.manager1);
        assertSwapEvent(m, logs, e, zeroForOne, sqrtAfter, tickAfter, b.liquidity, d0, d1);
        assertTransfer(logs[1], address(tin), who, address(manager), e.consumed);
        if (e.amountOut > 0) {
            assertTransfer(logs[2], address(tout), address(manager), who, e.amountOut);
        }
        eq(logs.length, e.amountOut > 0 ? 3 : 2, "swap + settlement transfers only");
    }

    /// P201-O3 data contract: Swap amounts are the CALLER's BalanceDelta (negative = paid by the
    /// caller); the pool/manager perspective is the exact negation.
    function assertSwapEvent(
        Market memory m,
        RouterVm.Log[] memory logs,
        V4SwapReference.Step memory e,
        bool zeroForOne,
        uint160 sqrtAfter,
        int24 tickAfter,
        uint128 liquidity,
        int256 managerDelta0,
        int256 managerDelta1
    ) private view {
        check(logs.length >= 2, "logs present");
        check(logs[0].emitter == address(manager) && logs[0].topics[0] == SWAP_SIG, "Swap first");
        check(logs[0].topics[1] == PoolId.unwrap(m.id), "Swap pool id");
        check(
            address(uint160(uint256(logs[0].topics[2]))) == address(router),
            "Swap sender = UniversalRouter"
        );
        (int128 a0, int128 a1, uint160 p, uint128 l, int24 t, uint24 f) =
            abi.decode(logs[0].data, (int128, int128, uint160, uint128, int24, uint24));
        int256 inAmt = -SafeCast.toInt256(e.consumed);
        int256 outAmt = SafeCast.toInt256(e.amountOut);
        eqi(a0, zeroForOne ? inAmt : outAmt, "event amount0 caller perspective");
        eqi(a1, zeroForOne ? outAmt : inAmt, "event amount1 caller perspective");
        eqi(a0, -managerDelta0, "pool perspective = -event amount0");
        eqi(a1, -managerDelta1, "pool perspective = -event amount1");
        check(p == sqrtAfter && l == liquidity && t == tickAfter && f == FEE, "Swap state");
    }

    function assertTransfer(
        RouterVm.Log memory log,
        address token,
        address from,
        address to,
        uint256 amt
    ) private pure {
        check(log.emitter == token && log.topics.length == 3, "transfer emitter/topics");
        check(log.topics[0] == TRANSFER_SIG, "transfer signature");
        check(address(uint160(uint256(log.topics[1]))) == from, "transfer from");
        check(address(uint160(uint256(log.topics[2]))) == to, "transfer to");
        eq(abi.decode(log.data, (uint256)), amt, "transfer amount");
    }

    /// Asserts a router revert and returns its data for argument inspection.
    function routerRevertData(
        address caller,
        bytes memory commands,
        bytes[] memory inputs,
        uint256 when
    ) private returns (bytes memory reason) {
        vm.prank(caller);
        bool ok;
        (ok, reason) = address(router)
            .call(abi.encodeCall(IUniversalRouter.execute, (commands, inputs, when)));
        if (ok) revert CallDidNotRevert("router call expected to revert");
    }

    function selectorOf(bytes memory reason) private pure returns (bytes4 s) {
        check(reason.length >= 4, "revert has selector");
        // forge-lint: disable-next-line(unsafe-typecast)
        s = bytes4(reason); // length >= 4 checked above; takes the leading selector
    }

    function argsOf(bytes memory reason) private pure returns (bytes memory a) {
        a = new bytes(reason.length - 4);
        for (uint256 i; i < a.length; ++i) {
            a[i] = reason[i + 4];
        }
    }

    // ================================================================ wiring

    function testOfficialRouterWiringAndCommandEncoding() public {
        uint256 size = address(router).code.length;
        check(size > 0 && size <= 24576, "router deployed within EIP-170");
        check(address(router.poolManager()) == address(manager), "router -> official PoolManager");
        check(address(router.V3_POSITION_MANAGER()) == address(unsupported), "v3 PosM unsupported");
        check(address(router.V4_POSITION_MANAGER()) == address(unsupported), "v4 PosM unsupported");
        check(router.msgSender() == address(0), "no locker outside execute");
        expectRevert(
            stranger,
            address(unsupported),
            hex"12345678",
            abi.encodeWithSelector(UnsupportedProtocol.UnsupportedProtocolError.selector),
            "unsupported target always reverts"
        );
        // Command/action bytes come from pinned library constants and match ADR-0004 literals.
        eq(Commands.V4_SWAP, 0x10, "V4_SWAP");
        eq(Commands.PERMIT2_PERMIT, 0x0a, "PERMIT2_PERMIT");
        eq(uint8(Commands.FLAG_ALLOW_REVERT), 0x80, "FLAG_ALLOW_REVERT");
        check(
            keccak256(actionBytes(Actions.SWAP_EXACT_IN_SINGLE, Actions.SETTLE, Actions.TAKE_ALL))
                == keccak256(hex"060b0f"),
            "fixed-input plan 0x060b0f"
        );
        check(
            keccak256(
                    actionBytes(Actions.SWAP_EXACT_IN_SINGLE, Actions.SETTLE_ALL, Actions.TAKE_ALL)
                ) == keccak256(hex"060c0f"),
            "settle-all plan 0x060c0f"
        );
        check(
            keccak256(
                    actionBytes(Actions.SWAP_EXACT_OUT_SINGLE, Actions.SETTLE_ALL, Actions.TAKE_ALL)
                ) == keccak256(hex"080c0f"),
            "exact-output plan 0x080c0f"
        );
        // Only the PoolManager may enter the router's unlock callback.
        expectRevert(
            stranger,
            address(router),
            abi.encodeWithSignature("unlockCallback(bytes)", bytes("")),
            abi.encodeWithSelector(ImmutableState.NotPoolManager.selector),
            "router unlockCallback auth"
        );
    }

    // ================================================================ exact input

    function testExactInputWethToUsdcBothOrderings() public {
        V4SwapReference.Step memory a =
            routerSwapAndVerify(market(true), user, true, true, 1 ether, 0);
        eq(a.amountOut, GOLD_IN_OUT_1_WETH, "golden out WETH0");
        eq(a.sqrtAfter, GOLD_IN_SQRT_W0_WETH, "golden sqrt WETH0");
        V4SwapReference.Step memory b =
            routerSwapAndVerify(market(false), user, true, true, 1 ether, 0);
        eq(b.amountOut, GOLD_IN_OUT_1_WETH, "golden out WETH1");
        eq(b.sqrtAfter, GOLD_IN_SQRT_W1_WETH, "golden sqrt WETH1");
    }

    function testExactInputUsdcToWethBothOrderings() public {
        V4SwapReference.Step memory a =
            routerSwapAndVerify(market(true), user, true, false, 3000e6, 0);
        eq(a.amountOut, GOLD_IN_OUT_3000_USDC, "golden out WETH0");
        eq(a.sqrtAfter, GOLD_IN_SQRT_W0_USDC, "golden sqrt WETH0");
        V4SwapReference.Step memory b =
            routerSwapAndVerify(market(false), user, true, false, 3000e6, 0);
        eq(b.amountOut, GOLD_IN_OUT_3000_USDC, "golden out WETH1");
        eq(b.sqrtAfter, GOLD_IN_SQRT_W1_USDC, "golden sqrt WETH1");
    }

    function testFuzzExactInputViaRouter(uint96 raw, bool wethIn, bool wethIs0) public {
        uint256 amount = wethIn ? 1 + uint256(raw) % 10 ether : 1 + uint256(raw) % 30_000e6;
        routerSwapAndVerify(market(wethIs0), user, true, wethIn, amount, 0);
    }

    // ================================================================ exact output

    function testExactOutputWethToUsdcBothOrderings() public {
        // Tight maxIn on one ordering, generous maxIn on the other: only the actual debt is pulled.
        V4SwapReference.Step memory a = routerSwapAndVerify(
            market(true), user, false, true, 3000e6, GOLD_OUT_WETH_FOR_3000_USDC
        );
        eq(a.consumed, GOLD_OUT_WETH_FOR_3000_USDC, "golden in WETH0");
        eq(a.sqrtAfter, GOLD_OUT_SQRT_W0_WETH, "golden sqrt WETH0");
        V4SwapReference.Step memory b = routerSwapAndVerify(
            market(false), user, false, true, 3000e6, 2 * GOLD_OUT_WETH_FOR_3000_USDC
        );
        eq(b.consumed, GOLD_OUT_WETH_FOR_3000_USDC, "golden in WETH1");
        eq(b.sqrtAfter, GOLD_OUT_SQRT_W1_WETH, "golden sqrt WETH1");
    }

    function testExactOutputUsdcToWethBothOrderings() public {
        V4SwapReference.Step memory a = routerSwapAndVerify(
            market(true), user, false, false, 1 ether, 2 * GOLD_OUT_USDC_FOR_1_WETH
        );
        eq(a.consumed, GOLD_OUT_USDC_FOR_1_WETH, "golden in WETH0");
        eq(a.sqrtAfter, GOLD_OUT_SQRT_W0_USDC, "golden sqrt WETH0");
        V4SwapReference.Step memory b = routerSwapAndVerify(
            market(false), user, false, false, 1 ether, GOLD_OUT_USDC_FOR_1_WETH
        );
        eq(b.consumed, GOLD_OUT_USDC_FOR_1_WETH, "golden in WETH1");
        eq(b.sqrtAfter, GOLD_OUT_SQRT_W1_USDC, "golden sqrt WETH1");
    }

    function testFuzzExactOutputViaRouter(uint96 raw, bool wethIn, bool wethIs0) public {
        // Output is the OTHER token: WETH in buys MockUSDC and vice versa.
        uint256 amountOut = wethIn ? 1 + uint256(raw) % 30_000e6 : 1 + uint256(raw) % 10 ether;
        routerSwapAndVerify(market(wethIs0), user, false, wethIn, amountOut, 0);
    }

    // ================================================================ slippage / deadline

    function testAmountOutMinimumEnforcedAtSwapAndTakeAtomically() public {
        Market memory m = market(true);
        approveRouter(user, ERC20(address(weth)), 1 ether, deadline());
        bytes32 fp = fingerprint(m, user);
        bytes memory expected = abi.encodeWithSelector(
            IV4Router.V4TooLittleReceived.selector, GOLD_IN_OUT_1_WETH + 1, GOLD_IN_OUT_1_WETH
        );
        (bytes memory c, bytes[] memory i) =
            planExactInSplit(m, true, 1 ether, GOLD_IN_OUT_1_WETH + 1, 0, true);
        expectRouterRevert(user, c, i, deadline(), expected, "swap-level amountOutMinimum");
        (c, i) = planExactInSplit(m, true, 1 ether, 0, GOLD_IN_OUT_1_WETH + 1, true);
        expectRouterRevert(user, c, i, deadline(), expected, "TAKE_ALL minimum");
        check(fingerprint(m, user) == fp, "slippage failure rolled back everything");
        // Equality passes.
        routerSwapAndVerify(m, user, true, true, 1 ether, GOLD_IN_OUT_1_WETH);
    }

    function testAmountInMaximumEnforcedAtSwapAndSettleAtomically() public {
        Market memory m = market(true);
        uint256 need = GOLD_OUT_WETH_FOR_3000_USDC;
        approveRouter(user, ERC20(address(weth)), need, deadline());
        bytes32 fp = fingerprint(m, user);
        bytes memory expected =
            abi.encodeWithSelector(IV4Router.V4TooMuchRequested.selector, need - 1, need);
        (bytes memory c, bytes[] memory i) = planExactOutSplit(m, true, 3000e6, need - 1, need);
        expectRouterRevert(user, c, i, deadline(), expected, "swap-level amountInMaximum");
        (c, i) = planExactOutSplit(m, true, 3000e6, need, need - 1);
        expectRouterRevert(user, c, i, deadline(), expected, "SETTLE_ALL maximum");
        check(fingerprint(m, user) == fp, "max-input failure rolled back everything");
    }

    function testDeadlineBoundary() public {
        Market memory m = market(true);
        // Explicit timestamps: under viaIR, block.timestamp reads may be rematerialised after
        // vm.warp, so never derive post-warp expectations from a cached block.timestamp.
        uint256 t = 1_000_000;
        vm.warp(t);
        approveRouter(user, ERC20(address(weth)), 2 ether, t + 1);
        (bytes memory c, bytes[] memory i) = planExactIn(m, true, 1 ether, 0, true);
        bytes32 fp = fingerprint(m, user);
        bytes memory late =
            abi.encodeWithSelector(IUniversalRouter.TransactionDeadlinePassed.selector);
        expectRouterRevert(user, c, i, t - 1, late, "deadline in the past");
        check(fingerprint(m, user) == fp, "expired deadline rolled back");
        vm.prank(user);
        router.execute(c, i, t); // deadline == block.timestamp is still valid
        vm.warp(t + 1);
        expectRouterRevert(user, c, i, t, late, "deadline + 1");
        assertRouterClean(m);
    }

    // ================================================================ P201-O1 partial fill

    function testFixedInputPlanRejectsPartialFillEvenWithAllowRevertFlag() public {
        for (uint256 k; k < 2; ++k) {
            Market memory m = market(k == 0);
            approveRouter(user, ERC20(address(weth)), 1000 ether, deadline());
            bytes32 fp = fingerprint(m, user);
            (bytes memory c, bytes[] memory i) = planExactIn(m, true, 1000 ether, 0, true);
            bytes memory unsettled =
                abi.encodeWithSelector(IPoolManager.CurrencyNotSettled.selector);
            // Core consumes c < amountIn when liquidity runs out; SETTLE paid the full amountIn,
            // leaving an unconsumed input CREDIT that nothing takes => CurrencyNotSettled.
            expectRouterRevert(user, c, i, deadline(), unsettled, "fixed input partial fill");
            // FLAG_ALLOW_REVERT does NOT catch V4_SWAP: it is an internal call, not a sub-call.
            c[0] = c[0] | Commands.FLAG_ALLOW_REVERT;
            eq(uint8(c[0]), 0x90, "0x90");
            expectRouterRevert(user, c, i, deadline(), unsettled, "0x90 still reverts");
            check(fingerprint(m, user) == fp, "full rollback, input never left wallet");
        }
    }

    function testSettleAllPlanPartialFillPaysOnlyActualDebt() public {
        Market memory m = market(true);
        uint256 asked = 1000 ether;
        uint256 when = deadline();
        approveRouter(user, ERC20(address(weth)), asked, when);
        uint256 w0 = weth.balanceOf(user);
        uint256 u0 = above.balanceOf(user);
        uint256 poolUsdc = above.balanceOf(address(manager));
        (bytes memory c, bytes[] memory i) = planExactIn(m, true, asked, 0, false);
        vm.prank(user);
        router.execute(c, i, when);
        uint256 consumed = w0 - weth.balanceOf(user);
        uint256 out = above.balanceOf(user) - u0;
        check(consumed > 0 && consumed < asked, "PoolManager partial fill");
        check(out > 0 && out <= poolUsdc, "output bounded by pool inventory");
        (uint160 sp,,,) = reader.getSlot0(m.id);
        eq(sp, TickMath.MIN_SQRT_PRICE + 1, "router's fixed endpoint reached");
        eq(reader.getLiquidity(m.id), 0, "liquidity exhausted");
        // Residual policy: unused input never left the wallet, but BOTH approval layers keep the
        // unspent remainder as live exposure until revoked or expired.
        eq(weth.allowance(user, address(permit2)), asked - consumed, "L1 lingering remainder");
        (uint160 l2,,) = permit2.allowance(user, address(weth), address(router));
        eq(l2, asked - consumed, "L2 lingering remainder");
        assertRouterClean(m);

        // amountOutMinimum still guards the partial-fill policy (other ordering, fresh pool).
        Market memory n = market(false);
        approveRouter(user, ERC20(address(weth)), asked, deadline());
        bytes32 fp = fingerprint(n, user);
        uint256 minOut = below.balanceOf(address(manager)) + 1; // impossible output
        (c, i) = planExactIn(n, true, asked, minOut, false);
        bytes memory reason = routerRevertData(user, c, i, deadline());
        check(selectorOf(reason) == IV4Router.V4TooLittleReceived.selector, "minOut guard");
        (uint256 rmin, uint256 ractual) = abi.decode(argsOf(reason), (uint256, uint256));
        check(rmin == minOut && ractual < minOut, "reported min/actual");
        check(fingerprint(n, user) == fp, "rolled back");
    }

    function testExactOutputShortfallRevertsUnfilledAtomically() public {
        Market memory m = market(true);
        uint256 requested = 1_000_000e6; // > ~285k MockUSDC in range
        approveRouter(user, ERC20(address(weth)), 2000 ether, deadline());
        bytes32 fp = fingerprint(m, user);
        (bytes memory c, bytes[] memory i) = planExactOut(m, true, requested, 2000 ether);
        bytes memory reason = routerRevertData(user, c, i, deadline());
        check(selectorOf(reason) == IV4Router.V4ExactOutputUnfilled.selector, "shortfall check");
        (uint256 rq, uint256 got) = abi.decode(argsOf(reason), (uint256, uint256));
        check(rq == requested && got < requested && got > 0, "requested vs delivered");
        check(fingerprint(m, user) == fp, "unfilled exact output rolled back");
    }

    // ================================================================ encoding / routing errors

    function testIncorrectRouteEncodingRejectedAtomically() public {
        Market memory m = market(true);
        approveRouter(user, ERC20(address(weth)), 1 ether, deadline());
        bytes32 fp = fingerprint(m, user);
        bytes memory notInit = abi.encodeWithSelector(Pool.PoolNotInitialized.selector);
        bytes memory c;
        bytes[] memory i;

        Market memory bad = market(true);
        (bad.key.currency0, bad.key.currency1) = (bad.key.currency1, bad.key.currency0);
        (c, i) = planExactIn(bad, true, 1 ether, 0, true);
        expectRouterRevert(user, c, i, deadline(), notInit, "reversed currency order");
        bad = market(true);
        bad.key.fee = 500;
        (c, i) = planExactIn(bad, true, 1 ether, 0, true);
        expectRouterRevert(user, c, i, deadline(), notInit, "wrong fee tier");
        bad = market(true);
        bad.key.hooks = IHooks(address(0x4000));
        (c, i) = planExactIn(bad, true, 1 ether, 0, true);
        expectRouterRevert(user, c, i, deadline(), notInit, "unexpected hook address");

        // Wrong direction: swap says MockUSDC in, settlement says WETH => output delta negative.
        (c, i) = planExactIn(m, true, 1 ether, 0, true);
        (bytes memory actions, bytes[] memory params) = abi.decode(i[0], (bytes, bytes[]));
        IV4Router.ExactInputSingleParams memory sp =
            abi.decode(params[0], (IV4Router.ExactInputSingleParams));
        sp.zeroForOne = !sp.zeroForOne;
        params[0] = abi.encode(sp);
        i[0] = abi.encode(actions, params);
        expectRouterRevert(
            user,
            c,
            i,
            deadline(),
            abi.encodeWithSelector(DeltaResolver.DeltaNotPositive.selector, m.key.currency1),
            "zeroForOne inconsistent with settlement currency"
        );

        // Liquidity actions are not V4Router actions.
        bytes[] memory one = new bytes[](1);
        one[0] = abi.encode(uint256(1));
        (c, i) = v4Swap(abi.encodePacked(b1(Actions.DECREASE_LIQUIDITY)), one);
        expectRouterRevert(
            user,
            c,
            i,
            deadline(),
            abi.encodeWithSelector(
                BaseActionsRouter.UnsupportedAction.selector, Actions.DECREASE_LIQUIDITY
            ),
            "DECREASE_LIQUIDITY via V4_SWAP"
        );
        (c, i) = v4Swap(abi.encodePacked(b1(Actions.SETTLE), b1(Actions.TAKE_ALL)), one);
        expectRouterRevert(
            user,
            c,
            i,
            deadline(),
            abi.encodeWithSelector(BaseActionsRouter.InputLengthMismatch.selector),
            "actions/params length"
        );
        (c, i) = planExactIn(m, true, 1 ether, 0, true);
        expectRouterRevert(
            user,
            abi.encodePacked(c, c),
            i,
            deadline(),
            abi.encodeWithSelector(IUniversalRouter.LengthMismatch.selector),
            "commands/inputs length"
        );
        expectRouterRevert(
            user,
            hex"0f",
            i,
            deadline(),
            abi.encodeWithSelector(Dispatcher.InvalidCommandType.selector, uint256(0x0f)),
            "placeholder command"
        );
        // Zero amounts map to OPEN_DELTA (0) and resolve to a zero swap.
        bytes memory zero = abi.encodeWithSelector(IPoolManager.SwapAmountCannotBeZero.selector);
        (c, i) = planExactIn(m, true, ActionConstants.OPEN_DELTA, 0, false);
        expectRouterRevert(user, c, i, deadline(), zero, "zero exact input");
        (c, i) = planExactOut(m, true, ActionConstants.OPEN_DELTA, 1 ether);
        expectRouterRevert(user, c, i, deadline(), zero, "zero exact output");
        check(fingerprint(m, user) == fp, "every encoding failure rolled back");
        assertRouterClean(m);
    }

    function testRecipientIsExactlyWhatThePlanEncodes() public {
        Market memory m = market(true);
        uint256 when = deadline();
        approveRouter(user, ERC20(address(weth)), 1 ether, when);
        (bytes memory c, bytes[] memory i) = planExactIn(m, true, 1 ether, 0, true);
        (bytes memory actions, bytes[] memory params) = abi.decode(i[0], (bytes, bytes[]));
        actions[2] = b1(Actions.TAKE);
        params[2] = abi.encode(m.key.currency1, other, ActionConstants.OPEN_DELTA);
        i[0] = abi.encode(actions, params);
        uint256 w0 = weth.balanceOf(user);
        vm.prank(user);
        router.execute(c, i, when);
        // The router honours ANY encoded recipient: payer = msgSender, beneficiary = `other`.
        eq(w0 - weth.balanceOf(user), 1 ether, "payer is the caller");
        eq(above.balanceOf(other), GOLD_IN_OUT_1_WETH, "output to encoded recipient");
        eq(above.balanceOf(user), 1_000_000e6, "caller received nothing");
        assertRouterClean(m);
    }

    // ================================================================ authorization / custody

    function testRouterCannotSpendAnotherUsersAllowance() public {
        Market memory m = market(true);
        approveRouter(user, ERC20(address(weth)), 1 ether, deadline());
        bytes32 fp = fingerprint(m, user);
        bytes memory noAllowance =
            abi.encodeWithSelector(IAllowanceTransfer.AllowanceExpired.selector, uint256(0));
        (bytes memory c, bytes[] memory i) = planExactIn(m, true, 1 ether, 0, true);
        // payer = msgSender() = stranger, never the approving user.
        expectRouterRevert(stranger, c, i, deadline(), noAllowance, "stranger swap");
        bytes[] memory pull = new bytes[](1);
        pull[0] = abi.encode(address(weth), stranger, uint160(1 ether));
        expectRouterRevert(
            stranger,
            abi.encodePacked(b1(Commands.PERMIT2_TRANSFER_FROM)),
            pull,
            deadline(),
            noAllowance,
            "PERMIT2_TRANSFER_FROM pulls from msgSender only"
        );
        expectRevert(
            stranger,
            address(permit2),
            abi.encodeWithSignature(
                "transferFrom(address,address,uint160,address)",
                user,
                stranger,
                1 ether,
                address(weth)
            ),
            noAllowance,
            "direct Permit2 pull by non-spender"
        );
        check(fingerprint(m, user) == fp, "victim untouched");
    }

    function testRouterIsNotCustodyResidueIsSweepableByAnyone() public {
        Market memory m = market(true);
        routerSwapAndVerify(m, user, true, true, 1 ether, 0);
        assertRouterClean(m);
        // Tokens sent to the router are claimable by ANY caller: plans must never leave funds.
        above.mint(address(router), 5e6);
        bytes[] memory s = new bytes[](1);
        s[0] = abi.encode(address(above), stranger, uint160(0));
        vm.prank(stranger);
        router.execute(abi.encodePacked(b1(Commands.SWEEP)), s, deadline());
        eq(above.balanceOf(stranger), 5e6, "stranger swept unsolicited router balance");
        assertRouterClean(m);
    }

    /// P201-O2: the router exposes no LP withdrawal path; the P2-01 adapter position is unaffected.
    function testNoLiquidityWithdrawalPathThroughRouter() public {
        Market memory m = market(true);
        (uint128 posBefore,,) =
            reader.getPositionInfo(m.id, address(liquidityAdapter), m.lower, m.upper, bytes32(0));
        eq(posBefore, LIQ, "seeded adapter position");
        bytes32 fp = fingerprint(m, stranger);
        bytes[] memory one = new bytes[](1);
        one[0] = abi.encode(uint256(1));
        (bytes memory c, bytes[] memory i) =
            v4Swap(abi.encodePacked(b1(Actions.BURN_POSITION)), one);
        expectRouterRevert(
            stranger,
            c,
            i,
            deadline(),
            abi.encodeWithSelector(
                BaseActionsRouter.UnsupportedAction.selector, Actions.BURN_POSITION
            ),
            "BURN_POSITION via V4_SWAP"
        );
        one[0] = abi.encode(m.key.currency1, stranger, uint256(1000e6));
        (c, i) = v4Swap(abi.encodePacked(b1(Actions.TAKE)), one);
        expectRouterRevert(
            stranger,
            c,
            i,
            deadline(),
            abi.encodeWithSelector(IPoolManager.CurrencyNotSettled.selector),
            "TAKE without credit"
        );
        bytes[] memory none = new bytes[](0);
        bytes[] memory posm = new bytes[](1);
        posm[0] = abi.encodeWithSelector(
            IPositionManager.modifyLiquidities.selector,
            abi.encode(abi.encodePacked(b1(Actions.DECREASE_LIQUIDITY)), none),
            deadline()
        );
        expectRouterRevert(
            stranger,
            abi.encodePacked(b1(Commands.V4_POSITION_MANAGER_CALL)),
            posm,
            deadline(),
            abi.encodeWithSignature("OnlyMintAllowed()"),
            "router PosM call is mint-only"
        );
        (uint128 posAfter,,) =
            reader.getPositionInfo(m.id, address(liquidityAdapter), m.lower, m.upper, bytes32(0));
        eq(posAfter, LIQ, "adapter position unchanged");
        check(fingerprint(m, stranger) == fp, "pool and balances unchanged");
    }

    // ================================================================ sequences / failures

    function testSequentialMixedSwapsMatchReferenceEachStep() public {
        Market memory m = market(false);
        V4SwapReference.Step memory s1 = routerSwapAndVerify(m, user, true, true, 1 ether, 0);
        V4SwapReference.Step memory s2 = routerSwapAndVerify(m, user, true, false, s1.amountOut, 0);
        check(s2.amountOut < 1 ether, "round trip loses fees and impact");
        routerSwapAndVerify(m, user, false, true, 500e6, 0);
        routerSwapAndVerify(m, user, false, false, 0.1 ether, 0);
    }

    function testBoundedAllowanceIsConsumedThenExhausted() public {
        Market memory m = market(true);
        uint256 when = deadline();
        approveRouter(user, ERC20(address(weth)), 2 ether, when);
        (bytes memory c, bytes[] memory i) = planExactIn(m, true, 1 ether, 0, true);
        vm.prank(user);
        router.execute(c, i, when);
        vm.prank(user);
        router.execute(c, i, when);
        (uint160 l2,,) = permit2.allowance(user, address(weth), address(router));
        eq(l2, 0, "two swaps consumed the bounded L2 cap");
        eq(weth.allowance(user, address(permit2)), 0, "and the bounded L1 cap");
        expectRouterRevert(
            user,
            c,
            i,
            when,
            abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, uint256(0)),
            "third swap"
        );
        assertRouterClean(m);
    }

    function testExactOutputAllowanceAndBalanceFailuresRollBack() public {
        Market memory m = market(true);
        uint256 need = GOLD_OUT_WETH_FOR_3000_USDC;
        (bytes memory c, bytes[] memory i) = planExactOut(m, true, 3000e6, need);
        // L2 one wei below the ACTUAL debt (maxIn itself is satisfiable).
        vm.prank(user);
        weth.approve(address(permit2), need);
        vm.prank(user);
        permit2.approve(
            address(weth), address(router), SafeCast.toUint160(need - 1), u48(deadline())
        );
        bytes32 fp = fingerprint(m, user);
        expectRouterRevert(
            user,
            c,
            i,
            deadline(),
            abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, need - 1),
            "Permit2 allowance short"
        );
        check(fingerprint(m, user) == fp, "allowance failure rolled back");
        // Balance short with sufficient approvals: Permit2's safeTransferFrom fails.
        address poor = actor("poor");
        fund(poor, 1 ether, 0);
        approveRouter(poor, ERC20(address(weth)), need, deadline());
        fp = fingerprint(m, poor);
        expectRouterRevert(
            poor, c, i, deadline(), stringError("TRANSFER_FROM_FAILED"), "balance short"
        );
        check(fingerprint(m, poor) == fp, "balance failure rolled back");
        assertRouterClean(m);
    }
}
