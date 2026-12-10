// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Pool} from "@uniswap/v4-core/src/libraries/Pool.sol";
import {Position} from "@uniswap/v4-core/src/libraries/Position.sol";
import {TickBitmap} from "@uniswap/v4-core/src/libraries/TickBitmap.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {MockUSDC} from "./helpers/MockUSDC.sol";
import {FixturePrice} from "./helpers/FixturePrice.sol";
import {V4SwapReference} from "./helpers/V4SwapReference.sol";
import {V4SettlementProbe} from "./helpers/V4SettlementProbe.sol";

interface LiquiditySwapVm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
    function deal(address account, uint256 amount) external;
    function prank(address sender) external;
}

/// Non-overloaded view of the official adapter's 3-argument modifyLiquidity, for abi.encodeCall.
interface ILiquidityAdapter {
    function modifyLiquidity(
        PoolKey memory key,
        ModifyLiquidityParams memory params,
        bytes memory hookData
    ) external payable returns (BalanceDelta);
}

/// P2-01: real liquidity and exact-input swaps on the OFFICIAL v4 PoolManager in the local
/// Foundry EVM. Official test-only adapters (PoolModifyLiquidityTest/PoolSwapTest) drive the
/// unlock -> modifyLiquidity/swap -> sync/transfer/settle -> take flow; V4SettlementProbe proves
/// each settlement step explicitly and that incorrect settlement is rejected. Expected values
/// come from V4SwapReference (independent closed form) plus Python-bigint golden vectors.
/// Nothing here is a production router, LP NFT, quote engine or gas estimate.
contract V4LiquiditySwapTest {
    using PoolIdLibrary for PoolKey;
    using TransientStateLibrary for IPoolManager;

    LiquiditySwapVm private constant vm =
        LiquiditySwapVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint24 private constant FEE = 3000; // 0.30% in hundredths of a bip.
    int24 private constant SPACING = 60;
    uint128 private constant LIQ = 2e16;
    bytes32 private constant SALT0 = bytes32(0);
    // Ranges are ~±6000 ticks around 3000 MockUSDC/WETH, aligned to spacing 60.
    int24 private constant LOWER_WETH0 = -202260;
    int24 private constant UPPER_WETH0 = -190260;
    int24 private constant LOWER_WETH1 = 190200;
    int24 private constant UPPER_WETH1 = 202200;

    // Python-bigint golden vectors (exact integers, no floats); L=2e16, start price 3000.
    uint256 private constant GOLD_OUT_1_WETH = 2982855620; // MockUSDC raw for 1e18 WETH in
    uint256 private constant GOLD_OUT_3000_USDC = 994285206705014474; // WETH wei for 3000e6 in
    uint160 private constant GOLD_SQRT_W0_WETH_IN = 4327688871383426420006749;
    uint160 private constant GOLD_SQRT_W1_WETH_IN = 1450451250526262573706212094671426;
    uint160 private constant GOLD_SQRT_W0_USDC_IN = 4351353751578787721118635;
    uint160 private constant GOLD_SQRT_W1_USDC_IN = 1442562957127808806668916574046139;
    uint256 private constant GOLD_GROWTH_1_WETH = 51042355038140769519506191114765231718;
    uint256 private constant GOLD_GROWTH_3000_USDC = 153127065114422308558518573344;
    uint160 private constant GOLD_LIMIT_W0 = 4335165674694904709942089; // floor(sp*999/1000)
    uint256 private constant GOLD_LIMIT_CONSUMED = 366613726735874032;
    uint256 private constant GOLD_LIMIT_FEE = 1099841180207623;
    uint256 private constant GOLD_LIMIT_OUT = 1095445115;

    bytes32 private constant SWAP_SIG =
        keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)");
    bytes32 private constant MODIFY_SIG =
        keccak256("ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)");
    bytes32 private constant TRANSFER_SIG = keccak256("Transfer(address,address,uint256)");

    PoolManager private manager;
    StateView private reader;
    WETH private weth;
    MockUSDC private below; // address < WETH  => WETH is currency1
    MockUSDC private above; // address > WETH  => WETH is currency0
    PoolModifyLiquidityTest private liquidityRouter;
    PoolSwapTest private swapRouter;
    V4SettlementProbe private probe;

    address private immutable lp = actor("lp");
    address private immutable lp2 = actor("lp2");
    address private immutable trader = actor("trader");
    address private immutable stranger = actor("stranger");
    address private immutable receiver = actor("receiver");

    struct Market {
        PoolKey key;
        PoolId id;
        bool wethIs0;
        MockUSDC usdc;
        int24 lower;
        int24 upper;
    }

    struct Fingerprint {
        uint160 price;
        int24 tick;
        uint128 liquidity;
        uint256 growth0;
        uint256 growth1;
        uint128 adapterPosition;
        uint256 managerWeth;
        uint256 managerUsdc;
        uint256 actorWeth;
        uint256 actorUsdc;
        uint256 swapAllowanceWeth;
        uint256 swapAllowanceUsdc;
        uint256 lpAllowanceWeth;
        uint256 lpAllowanceUsdc;
        uint256 probeWeth;
        uint256 probeUsdc;
        uint256 receiverWeth;
        uint256 receiverUsdc;
    }

    error CheckFailed(string what);
    error UintMismatch(string what, uint256 actual, uint256 expected);
    error IntMismatch(string what, int256 actual, int256 expected);
    error CallDidNotRevert(string what);
    error WrongRevert(string what, bytes actual, bytes expected);

    function setUp() public {
        manager = new PoolManager(address(this));
        reader = new StateView(IPoolManager(address(manager)));
        weth = new WETH();
        below = deployUSDC(true);
        above = deployUSDC(false);
        liquidityRouter = new PoolModifyLiquidityTest(IPoolManager(address(manager)));
        swapRouter = new PoolSwapTest(IPoolManager(address(manager)));
        probe = new V4SettlementProbe(IPoolManager(address(manager)));

        manager.initialize(market(true).key, FixturePrice.encode(true, 3000));
        manager.initialize(market(false).key, FixturePrice.encode(false, 3000));

        fund(lp, 1000 ether, 10_000_000e6);
        fund(lp2, 1000 ether, 10_000_000e6);
        fund(trader, 1000 ether, 1_000_000e6);
        fund(address(probe), 100 ether, 1_000_000e6);
    }

    // ---------------------------------------------------------------- fixtures

    function actor(string memory name) private pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked("liqsentry.p2-01.", name)))));
    }

    function deployUSDC(bool lower) private returns (MockUSDC) {
        bytes32 codeHash = keccak256(type(MockUSDC).creationCode);
        for (uint256 salt; salt < 4096; ++salt) {
            address predicted = address(
                uint160(
                    uint256(
                        keccak256(
                            abi.encodePacked(bytes1(0xff), address(this), bytes32(salt), codeHash)
                        )
                    )
                )
            );
            if (lower ? predicted < address(weth) : predicted > address(weth)) {
                MockUSDC token = new MockUSDC{salt: bytes32(salt)}();
                check(address(token) == predicted, "CREATE2 prediction");
                return token;
            }
        }
        revert CheckFailed("unable to find actual token ordering");
    }

    /// Real WETH deposit path (no balance cheat on the token) and unrestricted test-only mints.
    function fund(address who, uint256 wethAmount, uint256 usdcAmount) private {
        vm.deal(who, wethAmount);
        vm.prank(who);
        weth.deposit{value: wethAmount}();
        below.mint(who, usdcAmount);
        above.mint(who, usdcAmount);
    }

    function market(bool wethIs0) private view returns (Market memory m) {
        m.wethIs0 = wethIs0;
        m.usdc = wethIs0 ? above : below;
        address usdc = address(m.usdc);
        m.key = PoolKey(
            Currency.wrap(wethIs0 ? address(weth) : usdc),
            Currency.wrap(wethIs0 ? usdc : address(weth)),
            FEE,
            SPACING,
            IHooks(address(0))
        );
        check(Currency.unwrap(m.key.currency0) < Currency.unwrap(m.key.currency1), "sorted key");
        m.id = m.key.toId();
        (m.lower, m.upper) = wethIs0 ? (LOWER_WETH0, UPPER_WETH0) : (LOWER_WETH1, UPPER_WETH1);
    }

    function token0(Market memory m) private view returns (ERC20) {
        return m.wethIs0 ? ERC20(address(weth)) : ERC20(address(m.usdc));
    }

    function token1(Market memory m) private view returns (ERC20) {
        return m.wethIs0 ? ERC20(address(m.usdc)) : ERC20(address(weth));
    }

    // ---------------------------------------------------------------- assertions

    function check(bool ok, string memory what) private pure {
        if (!ok) revert CheckFailed(what);
    }

    function eq(uint256 actual, uint256 expected, string memory what) private pure {
        if (actual != expected) revert UintMismatch(what, actual, expected);
    }

    function eqi(int256 actual, int256 expected, string memory what) private pure {
        if (actual != expected) revert IntMismatch(what, actual, expected);
    }

    function expectRevert(
        address caller,
        address target,
        bytes memory data,
        bytes memory expected,
        string memory what
    ) private {
        vm.prank(caller);
        (bool ok, bytes memory reason) = target.call(data);
        if (ok) revert CallDidNotRevert(what);
        if (keccak256(reason) != keccak256(expected)) revert WrongRevert(what, reason, expected);
    }

    function panicUnderflow() private pure returns (bytes memory) {
        return abi.encodeWithSignature("Panic(uint256)", 0x11);
    }

    function notSettled() private pure returns (bytes memory) {
        return abi.encodeWithSelector(IPoolManager.CurrencyNotSettled.selector);
    }

    function assertNoOpenDeltas(address holder, Market memory m) private view {
        IPoolManager pm = IPoolManager(address(manager));
        eqi(pm.currencyDelta(holder, m.key.currency0), 0, "holder delta0 settled");
        eqi(pm.currencyDelta(holder, m.key.currency1), 0, "holder delta1 settled");
        eq(pm.getNonzeroDeltaCount(), 0, "no unresolved currency deltas");
        check(!pm.isUnlocked(), "manager relocked");
    }

    function assertTickBrackets(uint160 price, int24 tick) private pure {
        check(TickMath.getSqrtPriceAtTick(tick) <= price, "tick lower bracket");
        if (tick < TickMath.MAX_TICK) {
            check(TickMath.getSqrtPriceAtTick(tick + 1) > price, "tick upper bracket");
        }
    }

    function fingerprint(Market memory m, address who) private view returns (bytes32) {
        Fingerprint memory f;
        (f.price, f.tick,,) = reader.getSlot0(m.id);
        f.liquidity = reader.getLiquidity(m.id);
        (f.growth0, f.growth1) = reader.getFeeGrowthGlobals(m.id);
        (f.adapterPosition,,) =
            reader.getPositionInfo(m.id, address(liquidityRouter), m.lower, m.upper, SALT0);
        f.managerWeth = weth.balanceOf(address(manager));
        f.managerUsdc = m.usdc.balanceOf(address(manager));
        f.actorWeth = weth.balanceOf(who);
        f.actorUsdc = m.usdc.balanceOf(who);
        f.swapAllowanceWeth = weth.allowance(who, address(swapRouter));
        f.swapAllowanceUsdc = m.usdc.allowance(who, address(swapRouter));
        f.lpAllowanceWeth = weth.allowance(who, address(liquidityRouter));
        f.lpAllowanceUsdc = m.usdc.allowance(who, address(liquidityRouter));
        f.probeWeth = weth.balanceOf(address(probe));
        f.probeUsdc = m.usdc.balanceOf(address(probe));
        f.receiverWeth = weth.balanceOf(receiver);
        f.receiverUsdc = m.usdc.balanceOf(receiver);
        return keccak256(abi.encode(f));
    }

    function assertTransferLog(
        LiquiditySwapVm.Log memory log,
        address token,
        address from,
        address to,
        uint256 amount
    ) private pure {
        check(log.emitter == token && log.topics.length == 3, "transfer emitter/topics");
        check(log.topics[0] == TRANSFER_SIG, "transfer signature");
        check(address(uint160(uint256(log.topics[1]))) == from, "transfer from");
        check(address(uint160(uint256(log.topics[2]))) == to, "transfer to");
        eq(abi.decode(log.data, (uint256)), amount, "transfer amount");
    }

    // ---------------------------------------------------------------- liquidity helpers

    function liquidityParams(Market memory m, int256 delta, bytes32 salt)
        private
        pure
        returns (ModifyLiquidityParams memory)
    {
        return ModifyLiquidityParams(m.lower, m.upper, delta, salt);
    }

    /// Adds in-range liquidity through the official adapter with EXACT approvals and verifies
    /// deltas, balances, read-back, tick data, events and complete settlement.
    function addLiquidityAndVerify(Market memory m, address who, uint128 liquidity, bytes32 salt)
        private
        returns (uint256 e0, uint256 e1)
    {
        (uint160 sp, int24 tick,,) = reader.getSlot0(m.id);
        check(m.lower % SPACING == 0 && m.upper % SPACING == 0, "aligned bounds");
        check(m.lower <= tick && tick < m.upper, "range contains current tick");
        (e0, e1) = V4SwapReference.depositInRange(
            sp,
            TickMath.getSqrtPriceAtTick(m.lower),
            TickMath.getSqrtPriceAtTick(m.upper),
            liquidity
        );
        check(e0 > 0 && e1 > 0, "in-range position needs both currencies");

        ERC20 t0 = token0(m);
        ERC20 t1 = token1(m);
        vm.prank(who);
        t0.approve(address(liquidityRouter), e0);
        vm.prank(who);
        t1.approve(address(liquidityRouter), e1);

        uint256[4] memory before = [
            t0.balanceOf(who),
            t1.balanceOf(who),
            t0.balanceOf(address(manager)),
            t1.balanceOf(address(manager))
        ];
        uint128 poolBefore = reader.getLiquidity(m.id);
        (uint128 posBefore,,) =
            reader.getPositionInfo(m.id, address(liquidityRouter), m.lower, m.upper, salt);
        (uint128 grossLower, int128 netLower) = reader.getTickLiquidity(m.id, m.lower);
        (uint128 grossUpper, int128 netUpper) = reader.getTickLiquidity(m.id, m.upper);
        (uint256 g0, uint256 g1) = reader.getFeeGrowthGlobals(m.id);

        vm.recordLogs();
        vm.prank(who);
        BalanceDelta delta = liquidityRouter.modifyLiquidity(
            m.key, liquidityParams(m, int256(uint256(liquidity)), salt), ""
        );
        LiquiditySwapVm.Log[] memory logs = vm.getRecordedLogs();

        // Negative delta = owed BY the caller to the PoolManager.
        eqi(delta.amount0(), -SafeCast.toInt256(e0), "add delta0 = -ceil amount0");
        eqi(delta.amount1(), -SafeCast.toInt256(e1), "add delta1 = -ceil amount1");
        eq(t0.balanceOf(who), before[0] - e0, "lp paid exact token0");
        eq(t1.balanceOf(who), before[1] - e1, "lp paid exact token1");
        eq(t0.balanceOf(address(manager)), before[2] + e0, "manager received token0");
        eq(t1.balanceOf(address(manager)), before[3] + e1, "manager received token1");
        eq(t0.allowance(who, address(liquidityRouter)), 0, "exact approval consumed0");
        eq(t1.allowance(who, address(liquidityRouter)), 0, "exact approval consumed1");

        eq(reader.getLiquidity(m.id), poolBefore + liquidity, "active liquidity read-back");
        (uint128 posAfter,,) =
            reader.getPositionInfo(m.id, address(liquidityRouter), m.lower, m.upper, salt);
        eq(posAfter, posBefore + liquidity, "adapter-owned position read-back");
        (uint128 userPos,,) = reader.getPositionInfo(m.id, who, m.lower, m.upper, salt);
        eq(userPos, 0, "caller EOA owns no core position");
        (uint128 gl, int128 nl) = reader.getTickLiquidity(m.id, m.lower);
        (uint128 gu, int128 nu) = reader.getTickLiquidity(m.id, m.upper);
        eq(gl, grossLower + liquidity, "lower gross");
        eq(gu, grossUpper + liquidity, "upper gross");
        eqi(nl, netLower + SafeCast.toInt128(uint256(liquidity)), "lower net +L");
        eqi(nu, netUpper - SafeCast.toInt128(uint256(liquidity)), "upper net -L");
        (uint160 spAfter, int24 tickAfter,,) = reader.getSlot0(m.id);
        check(spAfter == sp && tickAfter == tick, "adding liquidity does not move price");
        (uint256 g0After, uint256 g1After) = reader.getFeeGrowthGlobals(m.id);
        check(g0After == g0 && g1After == g1, "adding liquidity does not accrue fees");
        assertNoOpenDeltas(address(liquidityRouter), m);

        // Event order proves modify happened before settlement transfers.
        eq(logs.length, 3, "modify + two settlement transfers");
        check(logs[0].emitter == address(manager) && logs[0].topics[0] == MODIFY_SIG, "modify ev");
        check(logs[0].topics[1] == PoolId.unwrap(m.id), "modify id");
        check(
            address(uint160(uint256(logs[0].topics[2]))) == address(liquidityRouter),
            "modify sender is the adapter"
        );
        (int24 lo, int24 up, int256 ld, bytes32 s) =
            abi.decode(logs[0].data, (int24, int24, int256, bytes32));
        check(lo == m.lower && up == m.upper && s == salt, "modify range/salt");
        eqi(ld, int256(uint256(liquidity)), "modify liquidityDelta");
        assertTransferLog(logs[1], address(t0), who, address(manager), e0);
        assertTransferLog(logs[2], address(t1), who, address(manager), e1);
    }

    // ---------------------------------------------------------------- swap helpers

    function swapParams(Market memory m, bool wethIn, uint256 amountIn, uint160 limit)
        private
        pure
        returns (SwapParams memory p)
    {
        // currency0 -> currency1 iff the input token is currency0.
        p.zeroForOne = wethIn == m.wethIs0;
        p.amountSpecified = -SafeCast.toInt256(amountIn); // negative = exact input
        if (limit == 0) {
            limit = p.zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1;
        }
        p.sqrtPriceLimitX96 = limit;
    }

    function settings() private pure returns (PoolSwapTest.TestSettings memory) {
        return PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false});
    }

    /// Single-step precondition for the reference: the final tick stays inside the position and
    /// inside the starting tick-bitmap word, so no initialized/word boundary step was taken.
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

    /// Executes an exact-input swap through the official PoolSwapTest with an EXACT approval and
    /// verifies every observable effect against the independent reference.
    /// limit == 0 selects the extreme valid limit (full fill expected).
    function swapAndVerify(
        Market memory m,
        address who,
        bool wethIn,
        uint256 amountIn,
        uint160 limit
    ) private returns (V4SwapReference.Step memory e, bool partialFill) {
        SwapParams memory p = swapParams(m, wethIn, amountIn, limit);
        ERC20 tin = wethIn ? ERC20(address(weth)) : ERC20(address(m.usdc));
        ERC20 tout = wethIn ? ERC20(address(m.usdc)) : ERC20(address(weth));
        (uint160 sp, int24 tickBefore,,) = reader.getSlot0(m.id);
        uint128 liquidity = reader.getLiquidity(m.id);
        check(liquidity > 0, "pool has active liquidity before swap");
        if (limit == 0) {
            e = V4SwapReference.exactInput(sp, liquidity, amountIn, p.zeroForOne, FEE);
        } else {
            (e, partialFill) = V4SwapReference.exactInputWithLimit(
                sp, liquidity, amountIn, p.zeroForOne, FEE, limit
            );
        }
        (uint256 g0, uint256 g1) = reader.getFeeGrowthGlobals(m.id);
        uint256[4] memory before = [
            tin.balanceOf(who),
            tout.balanceOf(who),
            tin.balanceOf(address(manager)),
            tout.balanceOf(address(manager))
        ];
        check(before[0] >= amountIn, "actor holds input");
        vm.prank(who);
        tin.approve(address(swapRouter), amountIn);

        vm.recordLogs();
        vm.prank(who);
        BalanceDelta delta = swapRouter.swap(m.key, p, settings(), "");
        LiquiditySwapVm.Log[] memory logs = vm.getRecordedLogs();

        int128 dIn = p.zeroForOne ? delta.amount0() : delta.amount1();
        int128 dOut = p.zeroForOne ? delta.amount1() : delta.amount0();
        eqi(dIn, -SafeCast.toInt256(e.consumed), "input delta negative = consumed");
        eqi(dOut, SafeCast.toInt256(e.amountOut), "output delta positive = reference output");
        check(e.consumed <= amountIn, "never consumes more than specified");
        if (!partialFill) eq(e.consumed, amountIn, "exact input fully consumed");

        eq(tin.balanceOf(who), before[0] - e.consumed, "actor paid consumed input only");
        eq(tout.balanceOf(who), before[1] + e.amountOut, "actor received output");
        eq(tin.balanceOf(address(manager)), before[2] + e.consumed, "manager input settled");
        eq(tout.balanceOf(address(manager)), before[3] - e.amountOut, "manager output taken");
        eq(tin.allowance(who, address(swapRouter)), amountIn - e.consumed, "no excess pull");

        (uint160 spAfter, int24 tickAfter, uint24 protocolFee, uint24 lpFee) = reader.getSlot0(m.id);
        eq(spAfter, e.sqrtAfter, "sqrtPrice read-back = reference");
        if (partialFill) eq(spAfter, limit, "partial fill stops exactly at limit");
        if (p.zeroForOne) check(spAfter <= sp, "zeroForOne cannot raise sqrtPrice");
        else check(spAfter >= sp, "oneForZero cannot lower sqrtPrice");
        assertTickBrackets(spAfter, tickAfter);
        assertSingleStep(m, tickBefore, tickAfter, p.zeroForOne);
        eq(reader.getLiquidity(m.id), liquidity, "in-range swap keeps active liquidity");
        check(protocolFee == 0 && lpFee == FEE, "static fee, zero protocol fee");

        (uint256 g0After, uint256 g1After) = reader.getFeeGrowthGlobals(m.id);
        eq(p.zeroForOne ? g0After - g0 : g1After - g1, e.feeGrowthDelta, "input fee growth");
        eq(p.zeroForOne ? g1After : g0After, p.zeroForOne ? g1 : g0, "output fee growth flat");
        eq(manager.protocolFeesAccrued(p.zeroForOne ? m.key.currency0 : m.key.currency1), 0, "pf");
        assertNoOpenDeltas(address(swapRouter), m);

        // Swap event (caller-perspective signs) precedes input settle and output take transfers.
        eq(logs.length, e.amountOut > 0 ? 3 : 2, "swap + settlement transfers");
        check(logs[0].emitter == address(manager) && logs[0].topics[0] == SWAP_SIG, "swap ev");
        check(logs[0].topics[1] == PoolId.unwrap(m.id), "swap id");
        check(
            address(uint160(uint256(logs[0].topics[2]))) == address(swapRouter),
            "swap sender is the adapter"
        );
        (int128 a0, int128 a1, uint160 evPrice, uint128 evLiq, int24 evTick, uint24 evFee) =
            abi.decode(logs[0].data, (int128, int128, uint160, uint128, int24, uint24));
        check(a0 == delta.amount0() && a1 == delta.amount1(), "event amounts = caller delta");
        check(evPrice == spAfter && evLiq == liquidity && evTick == tickAfter, "event state");
        eq(evFee, FEE, "event fee");
        assertTransferLog(logs[1], address(tin), who, address(manager), e.consumed);
        if (e.amountOut > 0) {
            assertTransferLog(logs[2], address(tout), address(manager), who, e.amountOut);
        }
    }

    // ================================================================ liquidity tests

    function testAddLiquidityBothOrderingsExactDeltasAndSingletonBalances() public {
        Market memory a = market(true);
        Market memory b = market(false);
        (uint256 a0, uint256 a1) = addLiquidityAndVerify(a, lp, LIQ, SALT0);
        (uint256 b0, uint256 b1) = addLiquidityAndVerify(b, lp, LIQ, SALT0);
        // WETH is currency0 of pool a and currency1 of pool b. The singleton balance is the SUM
        // over pools; it is never one pool's reserve.
        eq(weth.balanceOf(address(manager)), a0 + b1, "singleton WETH = sum over pools");
        eq(above.balanceOf(address(manager)), a1, "pool a MockUSDC");
        eq(below.balanceOf(address(manager)), b0, "pool b MockUSDC");
        eq(reader.getLiquidity(a.id), LIQ, "pool a liquidity isolated");
        eq(reader.getLiquidity(b.id), LIQ, "pool b liquidity isolated");
        // Symmetric fixture sanity: about 95 WETH + 285k MockUSDC per side (not a market claim).
        check(a0 > 90 ether && a0 < 100 ether && b1 > 90 ether && b1 < 100 ether, "weth size");
        check(a1 > 280_000e6 && a1 < 290_000e6 && b0 > 280_000e6 && b0 < 290_000e6, "usdc size");
    }

    function testOutOfRangeLiquidityIsSingleSidedAndInactive() public {
        Market memory m = market(true); // current tick -196257
        uint128 l = 1e15;
        uint256 q96 = uint256(1) << 96;
        // Entirely above current price: only currency0 (WETH) is required.
        m.lower = -190200;
        m.upper = -189000;
        uint160 sa = TickMath.getSqrtPriceAtTick(m.lower);
        uint160 sb = TickMath.getSqrtPriceAtTick(m.upper);
        uint256 expect0 = mulDivUp(uint256(l) << 96, sb - sa, uint256(sa) * sb);
        vm.prank(lp);
        weth.approve(address(liquidityRouter), expect0);
        vm.prank(lp);
        BalanceDelta d = liquidityRouter.modifyLiquidity(m.key, liquidityParams(m, 1e15, SALT0), "");
        eqi(d.amount0(), -SafeCast.toInt256(expect0), "above-range needs exact WETH");
        eqi(d.amount1(), 0, "above-range needs no MockUSDC");
        // Entirely below current price: only currency1 (MockUSDC) is required.
        m.lower = -203400;
        m.upper = -202800;
        sa = TickMath.getSqrtPriceAtTick(m.lower);
        sb = TickMath.getSqrtPriceAtTick(m.upper);
        uint256 expect1 = mulDivUp(l, sb - sa, q96);
        vm.prank(lp);
        above.approve(address(liquidityRouter), expect1);
        vm.prank(lp);
        d = liquidityRouter.modifyLiquidity(m.key, liquidityParams(m, 1e15, SALT0), "");
        eqi(d.amount0(), 0, "below-range needs no WETH");
        eqi(d.amount1(), -SafeCast.toInt256(expect1), "below-range needs exact MockUSDC");
        eq(reader.getLiquidity(m.id), 0, "out-of-range liquidity is not active");
        assertNoOpenDeltas(address(liquidityRouter), m);
    }

    function mulDivUp(uint256 a, uint256 b, uint256 d) private pure returns (uint256) {
        uint256 p = a * b; // bounded fixture values; overflow would revert (checked math)
        return p / d + (p % d == 0 ? 0 : 1);
    }

    function testInvalidLiquidityParametersRevertAtomically() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        vm.prank(lp);
        weth.approve(address(liquidityRouter), type(uint256).max);
        vm.prank(lp);
        above.approve(address(liquidityRouter), type(uint256).max);
        bytes32 fp = fingerprint(m, lp);
        int256 one = int256(uint256(LIQ));

        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower, m.lower, one, SALT0),
            abi.encodeWithSelector(Pool.TicksMisordered.selector, m.lower, m.lower),
            "equal ticks"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.upper, m.lower, one, SALT0),
            abi.encodeWithSelector(Pool.TicksMisordered.selector, m.upper, m.lower),
            "reversed ticks"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(-887280, m.upper, one, SALT0),
            abi.encodeWithSelector(Pool.TickLowerOutOfBounds.selector, int24(-887280)),
            "lower < MIN_TICK"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower, 887280, one, SALT0),
            abi.encodeWithSelector(Pool.TickUpperOutOfBounds.selector, int24(887280)),
            "upper > MAX_TICK"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower + 1, m.upper, one, SALT0),
            abi.encodeWithSelector(TickBitmap.TickMisaligned.selector, m.lower + 1, SPACING),
            "misaligned tick"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower, m.upper, 0, bytes32(uint256(7))),
            abi.encodeWithSelector(Position.CannotUpdateEmptyPosition.selector),
            "zero delta on empty position"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower, m.upper, -1, bytes32(uint256(7))),
            abi.encodeWithSelector(SafeCast.SafeCastOverflow.selector),
            "remove from empty position"
        );
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower, m.upper, int256(type(int128).max) + 1, SALT0),
            abi.encodeWithSelector(SafeCast.SafeCastOverflow.selector),
            "liquidityDelta beyond int128"
        );
        uint128 maxPerTick = Pool.tickSpacingToMaxLiquidityPerTick(SPACING);
        eq(maxPerTick, type(uint128).max / 29576, "independent max liquidity per tick");
        rejectLiquidity(
            m,
            ModifyLiquidityParams(m.lower, m.upper, int256(uint256(maxPerTick)), SALT0),
            abi.encodeWithSelector(Pool.TickLiquidityOverflow.selector, m.lower),
            "tick gross liquidity overflow"
        );
        PoolKey memory uninitialized = m.key;
        uninitialized.fee = 500;
        expectRevert(
            lp,
            address(liquidityRouter),
            abi.encodeCall(
                ILiquidityAdapter.modifyLiquidity,
                (uninitialized, liquidityParams(m, one, SALT0), bytes(""))
            ),
            abi.encodeWithSelector(Pool.PoolNotInitialized.selector),
            "uninitialized pool"
        );
        check(fingerprint(m, lp) == fp, "invalid liquidity left no state change");
        assertNoOpenDeltas(address(liquidityRouter), m);
    }

    function rejectLiquidity(
        Market memory m,
        ModifyLiquidityParams memory params,
        bytes memory expected,
        string memory what
    ) private {
        expectRevert(
            lp,
            address(liquidityRouter),
            abi.encodeCall(ILiquidityAdapter.modifyLiquidity, (m.key, params, bytes(""))),
            expected,
            what
        );
    }

    function testAddLiquidityWithoutAllowanceRollsBackPosition() public {
        Market memory m = market(true);
        vm.prank(lp);
        weth.approve(address(liquidityRouter), type(uint256).max);
        vm.prank(lp);
        above.approve(address(liquidityRouter), 1); // token1 settlement must fail
        bytes32 fp = fingerprint(m, lp);
        expectRevert(
            lp,
            address(liquidityRouter),
            abi.encodeCall(
                ILiquidityAdapter.modifyLiquidity,
                (m.key, liquidityParams(m, int256(uint256(LIQ)), SALT0), bytes(""))
            ),
            panicUnderflow(),
            "token1 transferFrom fails after token0 settled"
        );
        // token0 had already been transferred and settled inside the same unlock: all rolled back.
        check(fingerprint(m, lp) == fp, "position/ticks/balances rolled back");
        (uint128 gross,) = reader.getTickLiquidity(m.id, m.lower);
        eq(gross, 0, "no tick initialized");
        assertNoOpenDeltas(address(liquidityRouter), m);
    }

    function testPositionOwnershipSemanticsOfTestAdapter() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        // Core position key = keccak(owner=msg.sender of modifyLiquidity, lower, upper, salt).
        bytes32 adapterKey =
            keccak256(abi.encodePacked(address(liquidityRouter), m.lower, m.upper, SALT0));
        check(
            Position.calculatePositionKey(address(liquidityRouter), m.lower, m.upper, SALT0)
                == adapterKey,
            "independent position key"
        );
        eq(reader.getPositionLiquidity(m.id, adapterKey), LIQ, "owned by adapter address");
        bytes32 lpKey = keccak256(abi.encodePacked(lp, m.lower, m.upper, SALT0));
        eq(reader.getPositionLiquidity(m.id, lpKey), 0, "lp EOA owns nothing in core");

        // A second LP with the same salt is merged into the SAME adapter-owned position.
        addLiquidityAndVerify(m, lp2, LIQ / 2, SALT0);
        eq(reader.getPositionLiquidity(m.id, adapterKey), LIQ + LIQ / 2, "positions merged");
        // A different salt is a different position.
        addLiquidityAndVerify(m, lp2, LIQ / 4, bytes32(uint256(1)));
        eq(reader.getPositionLiquidity(m.id, adapterKey), LIQ + LIQ / 2, "salt isolates");

        // A stranger with no tokens/approvals can withdraw the shared position via the adapter:
        // the test adapter has NO per-user ownership. Never use it as an LP product path.
        uint256 w0 = weth.balanceOf(stranger);
        uint256 u0 = above.balanceOf(stranger);
        vm.prank(stranger);
        BalanceDelta d = liquidityRouter.modifyLiquidity(
            m.key, liquidityParams(m, -int256(uint256(LIQ / 2)), SALT0), ""
        );
        check(d.amount0() > 0 && d.amount1() > 0, "removal credits caller (positive delta)");
        eq(
            weth.balanceOf(stranger) - w0,
            uint256(SafeCast.toUint128(d.amount0())),
            "stranger took WETH"
        );
        eq(
            above.balanceOf(stranger) - u0,
            uint256(SafeCast.toUint128(d.amount1())),
            "stranger took USDC"
        );
        eq(reader.getPositionLiquidity(m.id, adapterKey), LIQ, "shared position reduced");
        assertNoOpenDeltas(address(liquidityRouter), m);
    }

    // ================================================================ swap tests

    function testExactInputWethToUsdcBothOrderings() public {
        Market memory a = market(true);
        Market memory b = market(false);
        addLiquidityAndVerify(a, lp, LIQ, SALT0);
        addLiquidityAndVerify(b, lp, LIQ, SALT0);
        (V4SwapReference.Step memory ea,) = swapAndVerify(a, trader, true, 1 ether, 0);
        eq(ea.amountOut, GOLD_OUT_1_WETH, "golden WETH0 out");
        eq(ea.sqrtAfter, GOLD_SQRT_W0_WETH_IN, "golden WETH0 sqrt");
        eq(ea.feeGrowthDelta, GOLD_GROWTH_1_WETH, "golden WETH0 growth");
        eq(ea.fee, 3e15, "0.30% fee on 1 WETH");
        (V4SwapReference.Step memory eb,) = swapAndVerify(b, trader, true, 1 ether, 0);
        eq(eb.amountOut, GOLD_OUT_1_WETH, "golden WETH1 out");
        eq(eb.sqrtAfter, GOLD_SQRT_W1_WETH_IN, "golden WETH1 sqrt");
        eq(eb.feeGrowthDelta, GOLD_GROWTH_1_WETH, "golden WETH1 growth");
        // Selling WETH lowers USDC/WETH: sqrt falls when WETH is currency0, rises when currency1.
        check(ea.sqrtAfter < FixturePrice.encode(true, 3000), "WETH0 price down");
        check(eb.sqrtAfter > FixturePrice.encode(false, 3000), "WETH1 inverse price up");
    }

    function testExactInputUsdcToWethBothOrderings() public {
        Market memory a = market(true);
        Market memory b = market(false);
        addLiquidityAndVerify(a, lp, LIQ, SALT0);
        addLiquidityAndVerify(b, lp, LIQ, SALT0);
        (V4SwapReference.Step memory ea,) = swapAndVerify(a, trader, false, 3000e6, 0);
        eq(ea.amountOut, GOLD_OUT_3000_USDC, "golden WETH0 out");
        eq(ea.sqrtAfter, GOLD_SQRT_W0_USDC_IN, "golden WETH0 sqrt");
        eq(ea.feeGrowthDelta, GOLD_GROWTH_3000_USDC, "golden WETH0 growth");
        eq(ea.fee, 9e6, "0.30% fee on 3000 MockUSDC");
        (V4SwapReference.Step memory eb,) = swapAndVerify(b, trader, false, 3000e6, 0);
        eq(eb.amountOut, GOLD_OUT_3000_USDC, "golden WETH1 out");
        eq(eb.sqrtAfter, GOLD_SQRT_W1_USDC_IN, "golden WETH1 sqrt");
        eq(eb.feeGrowthDelta, GOLD_GROWTH_3000_USDC, "golden WETH1 growth");
    }

    function testFuzzExactInputMatchesIndependentReference(
        uint96 rawAmount,
        bool wethIn,
        bool wethIs0
    ) public {
        Market memory m = market(wethIs0);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        uint256 amount =
            wethIn ? 1 + uint256(rawAmount) % 10 ether : 1 + uint256(rawAmount) % 30_000e6;
        swapAndVerify(m, trader, wethIn, amount, 0);
    }

    function testPartialFillAtPriceLimitConsumesOnlyRequiredInput() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        (uint160 sp,,,) = reader.getSlot0(m.id);
        eq(GOLD_LIMIT_W0, sp * 999 / 1000, "golden limit");
        (V4SwapReference.Step memory e, bool partialFill) =
            swapAndVerify(m, trader, true, 10 ether, GOLD_LIMIT_W0);
        check(partialFill, "limit binds before input is exhausted");
        eq(e.consumed, GOLD_LIMIT_CONSUMED, "golden consumed");
        eq(e.fee, GOLD_LIMIT_FEE, "golden fee");
        eq(e.amountOut, GOLD_LIMIT_OUT, "golden out");
        // The unconsumed remainder never left the trader; its approval remains.
        eq(weth.allowance(trader, address(swapRouter)), 10 ether - GOLD_LIMIT_CONSUMED, "rest");
    }

    function testFuzzPriceLimitPartialFill(
        uint96 rawAmount,
        uint64 rawOffset,
        bool wethIn,
        bool wethIs0
    ) public {
        Market memory m = market(wethIs0);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        uint256 amount =
            wethIn ? 1 + uint256(rawAmount) % 10 ether : 1 + uint256(rawAmount) % 30_000e6;
        (uint160 sp,,,) = reader.getSlot0(m.id);
        bool zeroForOne = wethIn == wethIs0;
        // Limit within 10% of sqrtPrice: stays inside the position and the starting bitmap word.
        uint160 offset = uint160(1 + uint256(rawOffset) % (uint256(sp) / 10));
        uint160 limit = zeroForOne ? sp - offset : sp + offset;
        (V4SwapReference.Step memory e, bool partialFill) =
            swapAndVerify(m, trader, wethIn, amount, limit);
        if (partialFill) check(e.consumed <= amount, "partial fill bounded by input");
    }

    function testLiquidityExhaustionCrossesTickAndStopsAtLimit() public {
        Market memory m = market(true);
        (, uint256 deposited1) = addLiquidityAndVerify(m, lp, LIQ, SALT0);
        uint256 amount = 1000 ether;
        vm.prank(trader);
        weth.approve(address(swapRouter), amount);
        uint256 wethBefore = weth.balanceOf(trader);
        uint256 usdcBefore = above.balanceOf(trader);
        vm.prank(trader);
        BalanceDelta d = swapRouter.swap(m.key, swapParams(m, true, amount, 0), settings(), "");
        uint256 consumed = uint256(SafeCast.toUint128(-d.amount0()));
        uint256 out = uint256(SafeCast.toUint128(d.amount1()));
        check(consumed > 0 && consumed < amount, "partial: input not exhausted");
        (uint160 sp, int24 tick,,) = reader.getSlot0(m.id);
        eq(sp, TickMath.MIN_SQRT_PRICE + 1, "price ran to the limit");
        assertTickBrackets(sp, tick);
        eq(reader.getLiquidity(m.id), 0, "crossed tickLower: no active liquidity");
        // Pool can never pay more than deposited; two floor-rounded in-liquidity steps.
        check(out <= deposited1 && deposited1 - out <= 2, "output bounded by deposit");
        eq(above.balanceOf(address(manager)), deposited1 - out, "remaining MockUSDC");
        eq(weth.balanceOf(trader), wethBefore - consumed, "paid consumed only");
        eq(above.balanceOf(trader), usdcBefore + out, "received output");
        eq(weth.allowance(trader, address(swapRouter)), amount - consumed, "remainder approved");
        assertNoOpenDeltas(address(swapRouter), m);
    }

    function testSequentialRoundTripAndStaticLpFeeCollection() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        (uint160 start,,,) = reader.getSlot0(m.id);
        uint256 traderWeth = weth.balanceOf(trader);
        (V4SwapReference.Step memory s1,) = swapAndVerify(m, trader, true, 1 ether, 0);
        (V4SwapReference.Step memory s2,) = swapAndVerify(m, trader, false, s1.amountOut, 0);
        check(s2.amountOut < 1 ether, "round trip loses fees and impact");
        eq(weth.balanceOf(trader), traderWeth - 1 ether + s2.amountOut, "trader WETH net");
        (uint160 end,,,) = reader.getSlot0(m.id);
        check(end < start, "net WETH added: USDC/WETH price lower than start");

        (uint256 g0, uint256 g1) = reader.getFeeGrowthGlobals(m.id);
        eq(g0, s1.feeGrowthDelta, "WETH fee growth");
        eq(g1, s2.feeGrowthDelta, "MockUSDC fee growth");
        (uint256 inside0, uint256 inside1) = reader.getFeeGrowthInside(m.id, m.lower, m.upper);
        check(inside0 == g0 && inside1 == g1, "all growth inside the active range");

        // Poke (liquidityDelta 0) collects static LP fees; the adapter forwards them to msg.sender.
        uint256 f0 = V4SwapReference.feesOwed(g0, LIQ);
        uint256 f1 = V4SwapReference.feesOwed(g1, LIQ);
        check(f0 <= s1.fee && s1.fee - f0 <= 1, "WETH fee owed within 1 wei rounding");
        check(f1 <= s2.fee && s2.fee - f1 <= 1, "USDC fee owed within 1 unit rounding");
        uint256 lpWeth = weth.balanceOf(lp);
        uint256 lpUsdc = above.balanceOf(lp);
        vm.prank(lp);
        BalanceDelta d = liquidityRouter.modifyLiquidity(m.key, liquidityParams(m, 0, SALT0), "");
        eqi(d.amount0(), SafeCast.toInt256(f0), "fee delta0 positive");
        eqi(d.amount1(), SafeCast.toInt256(f1), "fee delta1 positive");
        eq(weth.balanceOf(lp) - lpWeth, f0, "lp collected WETH fees");
        eq(above.balanceOf(lp) - lpUsdc, f1, "lp collected MockUSDC fees");
        (uint128 pos, uint256 last0, uint256 last1) =
            reader.getPositionInfo(m.id, address(liquidityRouter), m.lower, m.upper, SALT0);
        check(pos == LIQ && last0 == g0 && last1 == g1, "position fee checkpoint updated");
        eq(manager.protocolFeesAccrued(m.key.currency0), 0, "no protocol fee0");
        eq(manager.protocolFeesAccrued(m.key.currency1), 0, "no protocol fee1");
        assertNoOpenDeltas(address(liquidityRouter), m);
    }

    function testZeroAmountSwapReverts() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        SwapParams memory p = swapParams(m, true, 1, 0);
        p.amountSpecified = 0;
        bytes32 fp = fingerprint(m, trader);
        expectRevert(
            trader,
            address(swapRouter),
            abi.encodeCall(swapRouter.swap, (m.key, p, settings(), bytes(""))),
            abi.encodeWithSelector(IPoolManager.SwapAmountCannotBeZero.selector),
            "zero amount"
        );
        check(fingerprint(m, trader) == fp, "zero amount left no state");
    }

    function testInvalidPriceLimitsRevertBothDirections() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        (uint160 sp,,,) = reader.getSlot0(m.id);
        vm.prank(trader);
        weth.approve(address(swapRouter), 1 ether);
        vm.prank(trader);
        above.approve(address(swapRouter), 3000e6);
        bytes32 fp = fingerprint(m, trader);
        // zeroForOne needs MIN < limit < current.
        rejectSwap(
            m, true, sp, abi.encodeWithSelector(Pool.PriceLimitAlreadyExceeded.selector, sp, sp)
        );
        rejectSwap(
            m,
            true,
            sp + 1,
            abi.encodeWithSelector(Pool.PriceLimitAlreadyExceeded.selector, sp, sp + 1)
        );
        rejectSwap(
            m,
            true,
            TickMath.MIN_SQRT_PRICE,
            abi.encodeWithSelector(Pool.PriceLimitOutOfBounds.selector, TickMath.MIN_SQRT_PRICE)
        );
        // oneForZero needs current < limit < MAX.
        rejectSwap(
            m, false, sp, abi.encodeWithSelector(Pool.PriceLimitAlreadyExceeded.selector, sp, sp)
        );
        rejectSwap(
            m,
            false,
            sp - 1,
            abi.encodeWithSelector(Pool.PriceLimitAlreadyExceeded.selector, sp, sp - 1)
        );
        rejectSwap(
            m,
            false,
            TickMath.MAX_SQRT_PRICE,
            abi.encodeWithSelector(Pool.PriceLimitOutOfBounds.selector, TickMath.MAX_SQRT_PRICE)
        );
        check(fingerprint(m, trader) == fp, "invalid limits left no state change");
    }

    function rejectSwap(Market memory m, bool wethIn, uint160 limit, bytes memory expected)
        private
    {
        SwapParams memory p = swapParams(m, wethIn, wethIn ? 1 ether : 3000e6, limit);
        expectRevert(
            trader,
            address(swapRouter),
            abi.encodeCall(swapRouter.swap, (m.key, p, settings(), bytes(""))),
            expected,
            "invalid price limit"
        );
    }

    function testInsufficientAllowanceRollsBackSwapAtomically() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        vm.prank(trader);
        weth.approve(address(swapRouter), 1 ether - 1);
        bytes32 fp = fingerprint(m, trader);
        // PoolManager.swap already mutated price/fees inside unlock; settle's transferFrom then
        // fails and the whole unlock reverts.
        expectRevert(
            trader,
            address(swapRouter),
            abi.encodeCall(
                swapRouter.swap, (m.key, swapParams(m, true, 1 ether, 0), settings(), bytes(""))
            ),
            panicUnderflow(),
            "allowance 1 wei short"
        );
        check(fingerprint(m, trader) == fp, "price/fees/balances/allowance rolled back");
        assertNoOpenDeltas(address(swapRouter), m);
    }

    function testInsufficientBalanceRollsBackSwapAtomically() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        address poor = actor("poor");
        fund(poor, 0.5 ether, 0);
        vm.prank(poor);
        weth.approve(address(swapRouter), 1 ether);
        bytes32 fp = fingerprint(m, poor);
        expectRevert(
            poor,
            address(swapRouter),
            abi.encodeCall(
                swapRouter.swap, (m.key, swapParams(m, true, 1 ether, 0), settings(), bytes(""))
            ),
            panicUnderflow(),
            "balance short"
        );
        check(fingerprint(m, poor) == fp, "rolled back with sufficient allowance");
        assertNoOpenDeltas(address(swapRouter), m);
    }

    // ================================================================ settlement tests

    function runProbe(V4SettlementProbe.Mode mode, Market memory m, bool wethIn, uint256 amount)
        private
        returns (BalanceDelta)
    {
        return probe.run(mode, m.key, swapParams(m, wethIn, amount, 0), receiver);
    }

    function rejectProbe(
        V4SettlementProbe.Mode mode,
        Market memory m,
        bytes memory expected,
        string memory what
    ) private {
        bytes32 fp = fingerprint(m, address(probe));
        expectRevert(
            address(this),
            address(probe),
            abi.encodeCall(probe.run, (mode, m.key, swapParams(m, true, 1 ether, 0), receiver)),
            expected,
            what
        );
        check(fingerprint(m, address(probe)) == fp, what);
        assertNoOpenDeltas(address(probe), m);
    }

    function testExplicitSyncTransferSettleTakeSequence() public {
        Market memory a = market(true);
        Market memory b = market(false);
        addLiquidityAndVerify(a, lp, LIQ, SALT0);
        addLiquidityAndVerify(b, lp, LIQ, SALT0);
        IPoolManager pm = IPoolManager(address(manager));

        // WETH -> MockUSDC (WETH is currency0).
        uint256 probeWeth = weth.balanceOf(address(probe));
        BalanceDelta d = runProbe(V4SettlementProbe.Mode.Correct, a, true, 1 ether);
        V4SettlementProbe.Trace memory t = probe.lastTrace();
        eqi(d.amount0(), -1 ether, "delta0 owed");
        eqi(d.amount1(), SafeCast.toInt256(GOLD_OUT_1_WETH), "delta1 credit = golden");
        eqi(t.inputDeltaAfterSwap, -1 ether, "after swap: input debt");
        eqi(t.outputDeltaAfterSwap, SafeCast.toInt256(GOLD_OUT_1_WETH), "after swap: output credit");
        eq(t.openDeltasAfterSwap, 2, "after swap: two open deltas");
        check(t.syncedCurrency == address(weth), "sync selected input currency");
        eq(t.syncedReserves, t.managerInputBeforeTransfer, "sync snapshotted pre-transfer balance");
        eq(t.paid, 1 ether, "settle credited exactly the transfer");
        eqi(t.inputDeltaAfterSettle, 0, "after settle: input cleared");
        eq(t.openDeltasAfterSettle, 1, "after settle: only output credit open");
        eqi(t.outputDeltaAfterTake, 0, "after take: output cleared");
        eq(t.openDeltasAfterTake, 0, "after take: nothing open");
        eq(weth.balanceOf(address(probe)), probeWeth - 1 ether, "probe paid");
        eq(above.balanceOf(receiver), GOLD_OUT_1_WETH, "receiver got output");
        check(Currency.unwrap(pm.getSyncedCurrency()) == address(0), "sync slot reset");
        assertNoOpenDeltas(address(probe), a);

        // MockUSDC -> WETH (MockUSDC is currency0 in this pool).
        d = runProbe(V4SettlementProbe.Mode.Correct, b, false, 3000e6);
        t = probe.lastTrace();
        eqi(d.amount0(), -3000e6, "usdc owed");
        eqi(d.amount1(), SafeCast.toInt256(GOLD_OUT_3000_USDC), "weth credit = golden");
        check(t.syncedCurrency == address(below), "sync selected MockUSDC");
        eq(t.paid, 3000e6, "settled MockUSDC");
        eq(t.openDeltasAfterSwap, 2, "two open");
        eq(t.openDeltasAfterSettle, 1, "one open");
        eq(t.openDeltasAfterTake, 0, "none open");
        eq(weth.balanceOf(receiver), GOLD_OUT_3000_USDC, "receiver got WETH");
        assertNoOpenDeltas(address(probe), b);
    }

    function testUnsettledDeltasRevertWithCurrencyNotSettled() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        rejectProbe(V4SettlementProbe.Mode.NoSettle, m, notSettled(), "no settlement");
        rejectProbe(V4SettlementProbe.Mode.PayInputOnly, m, notSettled(), "credit never taken");
        rejectProbe(V4SettlementProbe.Mode.Underpay, m, notSettled(), "underpaid by 1 wei");
        rejectProbe(V4SettlementProbe.Mode.TakeExtraOutput, m, notSettled(), "took 1 unit extra");
    }

    function testIncorrectSettlementOrderIsRejected() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        // Without sync, settle() falls back to native-currency accounting: msg.value 0 => paid 0.
        rejectProbe(V4SettlementProbe.Mode.TransferWithoutSync, m, notSettled(), "transfer->settle");
        // Sync after the transfer snapshots the already-paid balance => paid 0.
        rejectProbe(V4SettlementProbe.Mode.SyncAfterTransfer, m, notSettled(), "transfer->sync");
    }

    function testDoubleSettlementCannotCreditTwice() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        rejectProbe(
            V4SettlementProbe.Mode.DoubleSettleThenTakeExtra, m, notSettled(), "re-withdraw payment"
        );
        uint256 probeWeth = weth.balanceOf(address(probe));
        runProbe(V4SettlementProbe.Mode.DoubleSettle, m, true, 1 ether);
        V4SettlementProbe.Trace memory t = probe.lastTrace();
        eq(t.paid, 1 ether, "first settle credits payment");
        eq(t.secondPaid, 0, "second settle credits nothing");
        eq(weth.balanceOf(address(probe)), probeWeth - 1 ether, "paid exactly once");
        eq(above.balanceOf(receiver), GOLD_OUT_1_WETH, "normal output only");
        assertNoOpenDeltas(address(probe), m);
    }

    function testTakeWithoutEntitlementReverts() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        check(above.balanceOf(address(manager)) > 1000e6, "manager holds LP MockUSDC");
        bytes32 fp = fingerprint(m, address(probe));
        expectRevert(
            address(this),
            address(probe),
            abi.encodeCall(
                probe.run,
                (
                    V4SettlementProbe.Mode.TakeWithoutEntitlement,
                    m.key,
                    swapParams(m, true, 1000e6, 0),
                    receiver
                )
            ),
            notSettled(),
            "take without credit"
        );
        check(fingerprint(m, address(probe)) == fp, "LP funds untouched");
    }

    function testCallbackAuthenticationAndLockState() public {
        Market memory m = market(true);
        addLiquidityAndVerify(m, lp, LIQ, SALT0);
        bytes memory raw = abi.encode(uint8(0), m.key, swapParams(m, true, 1 ether, 0), stranger);
        expectRevert(
            stranger,
            address(probe),
            abi.encodeCall(probe.unlockCallback, (raw)),
            abi.encodeWithSelector(V4SettlementProbe.NotPoolManager.selector, stranger),
            "probe callback auth"
        );
        expectRevert(
            stranger,
            address(swapRouter),
            abi.encodeCall(swapRouter.unlockCallback, (raw)),
            "",
            "official swap adapter callback auth"
        );
        expectRevert(
            stranger,
            address(liquidityRouter),
            abi.encodeCall(liquidityRouter.unlockCallback, (raw)),
            "",
            "official liquidity adapter callback auth"
        );
        expectRevert(
            stranger,
            address(probe),
            abi.encodeCall(
                probe.run,
                (V4SettlementProbe.Mode.Correct, m.key, swapParams(m, true, 1 ether, 0), stranger)
            ),
            abi.encodeWithSelector(V4SettlementProbe.NotOwner.selector, stranger),
            "probe owner gate"
        );
        bytes memory locked = abi.encodeWithSelector(IPoolManager.ManagerLocked.selector);
        expectRevert(
            stranger,
            address(manager),
            abi.encodeCall(manager.swap, (m.key, swapParams(m, true, 1 ether, 0), bytes(""))),
            locked,
            "swap outside unlock"
        );
        expectRevert(
            stranger,
            address(manager),
            abi.encodeCall(
                manager.modifyLiquidity, (m.key, liquidityParams(m, 1, SALT0), bytes(""))
            ),
            locked,
            "modifyLiquidity outside unlock"
        );
        expectRevert(
            stranger,
            address(manager),
            abi.encodeCall(manager.take, (m.key.currency1, stranger, 1)),
            locked,
            "take outside unlock"
        );
        expectRevert(
            stranger, address(manager), abi.encodeCall(manager.settle, ()), locked, "settle"
        );
        rejectProbe(
            V4SettlementProbe.Mode.NestedUnlock,
            m,
            abi.encodeWithSelector(IPoolManager.AlreadyUnlocked.selector),
            "nested unlock"
        );
        assertNoOpenDeltas(address(probe), m);
    }
}
