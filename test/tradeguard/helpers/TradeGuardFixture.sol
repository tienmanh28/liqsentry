// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4RouterFixture, RouterVm} from "../../integration/v4/helpers/V4RouterFixture.sol";
import {FixturePrice} from "../../integration/v4/helpers/FixturePrice.sol";
import {V4SwapReference} from "../../integration/v4/helpers/V4SwapReference.sol";
import {LiqSentryHook} from "../../../src/tradeguard/LiqSentryHook.sol";
import {MockPriceOracleAdapter} from "../../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";
import {IPriceOracle} from "../../../src/tradeguard/interfaces/IPriceOracle.sol";
import {HookMiner} from "@uniswap/v4-periphery/test/shared/HookMiner.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// @dev P4 fixture on top of the P2-02 official stack (PoolManager, Permit2, UniversalRouter).
/// Adds, per token order, one MockPriceOracleAdapter (18-decimal answers, so tests can place the
/// reference price on exact P18 boundaries) and one LiqSentryHook mined with the pinned
/// test-only HookMiner. Hooked pools are NEW keys (fee = DYNAMIC_FEE_FLAG, hooks = hook); the
/// baseline unhooked pools from V4RouterFixture are untouched.
abstract contract TradeGuardBase is V4RouterFixture {
    using PoolIdLibrary for PoolKey;

    uint256 internal constant MAX_AGE = 3600; // OWN-D16-02 fixture
    uint256 internal constant MAX_DEV = 200; // OWN-D16-02 fixture (bps)
    uint256 internal constant T0 = 100_000;
    uint8 internal constant ORACLE_DECIMALS = 18;

    event log_named_int(string key, int256 value);

    address internal immutable oracleUpdater = actor("oracle-updater");
    LiqSentryHook internal hookW0; // pool where WETH = currency0
    LiqSentryHook internal hookW1; // pool where WETH = currency1
    MockPriceOracleAdapter internal oracleW0;
    MockPriceOracleAdapter internal oracleW1;
    uint256 internal minedIterationsW0;
    uint256 internal minedIterationsW1;

    /// Deploys both oracles + mined hooks and initializes both hooked pools at 3000 MockUSDC/WETH.
    /// `seed`: add LIQ through the P2-01 test adapter (router fixture) or leave the pool empty
    /// for official PositionManager mints (LP fixture). Oracle starts exactly at the pool price.
    function deployGuardsAndPools(bool seed) internal {
        vm.warp(T0);
        (oracleW0, hookW0, minedIterationsW0) = deployGuard(true);
        (oracleW1, hookW1, minedIterationsW1) = deployGuard(false);
        for (uint256 i; i < 2; ++i) {
            Market memory m = hooked(i == 0);
            manager.initialize(m.key, FixturePrice.encode(m.wethIs0, 3000));
            if (seed) seedHooked(m);
            setOracle18(m.wethIs0, poolP18(m));
        }
    }

    // ------------------------------------------------------------ deployment

    function guardArgs(bool wethIs0, MockPriceOracleAdapter o)
        internal
        view
        returns (bytes memory)
    {
        return abi.encode(
            IPoolManager(address(manager)),
            IPriceOracle(address(o)),
            address(weth),
            address(wethIs0 ? above : below),
            SPACING,
            MAX_AGE,
            MAX_DEV
        );
    }

    function deployGuard(bool wethIs0)
        internal
        returns (MockPriceOracleAdapter o, LiqSentryHook h, uint256 iterations)
    {
        o = new MockPriceOracleAdapter(
            address(weth), address(wethIs0 ? above : below), ORACLE_DECIMALS, oracleUpdater
        );
        bytes memory args = guardArgs(wethIs0, o);
        (address predicted, bytes32 salt) = HookMiner.find(
            address(this), uint160(Hooks.BEFORE_SWAP_FLAG), type(LiqSentryHook).creationCode, args
        );
        iterations = uint256(salt) + 1; // HookMiner tries salt = 0, 1, 2, ...
        emit log_named_int(
            wethIs0 ? "hookmine.iterations.wethIs0" : "hookmine.iterations.wethIs1",
            int256(iterations)
        );
        h = new LiqSentryHook{salt: salt}(
            IPoolManager(address(manager)),
            IPriceOracle(address(o)),
            address(weth),
            address(wethIs0 ? above : below),
            SPACING,
            MAX_AGE,
            MAX_DEV
        );
        check(address(h) == predicted, "CREATE2 address == HookMiner prediction");
    }

    /// Account that trades on hooked pools. LP fixtures override it so swap approvals
    /// (ERC-20 -> Permit2 is a single allowance per token) never clobber the LP's PosM allowance.
    function swapper() internal view virtual returns (address) {
        return user;
    }

    function hookFor(bool wethIs0) internal view returns (LiqSentryHook) {
        return wethIs0 ? hookW0 : hookW1;
    }

    function oracleFor(bool wethIs0) internal view returns (MockPriceOracleAdapter) {
        return wethIs0 ? oracleW0 : oracleW1;
    }

    /// Same Market shape as the baseline, but the hooked key.
    function hooked(bool wethIs0) internal view returns (Market memory m) {
        m = market(wethIs0);
        m.key.fee = LPFeeLibrary.DYNAMIC_FEE_FLAG;
        m.key.hooks = IHooks(address(hookFor(wethIs0)));
        m.id = m.key.toId();
    }

    function seedHooked(Market memory m) internal {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        (uint256 e0, uint256 e1) = V4SwapReference.depositInRange(
            sp, TickMath.getSqrtPriceAtTick(m.lower), TickMath.getSqrtPriceAtTick(m.upper), LIQ
        );
        vm.prank(lp);
        token0(m).approve(address(liquidityAdapter), e0);
        vm.prank(lp);
        token1(m).approve(address(liquidityAdapter), e1);
        vm.prank(lp);
        liquidityAdapter.modifyLiquidity(
            m.key, ModifyLiquidityParams(m.lower, m.upper, int256(uint256(LIQ)), bytes32(0)), ""
        );
        eq(reader.getLiquidity(m.id), LIQ, "hooked pool seeded");
    }

    // ------------------------------------------------------------ oracle control

    function setOracle18(bool wethIs0, uint256 o18) internal {
        setRound(wethIs0, int256(o18), ORACLE_DECIMALS, block.timestamp);
    }

    function setRound(bool wethIs0, int256 answer, uint8 decimals, uint256 updatedAt) internal {
        vm.prank(oracleUpdater);
        oracleFor(wethIs0).setRound(answer, decimals, updatedAt);
    }

    /// Pool P18 through the P2 fixture helper (independent of the hook's PriceMath call path).
    function poolP18(Market memory m) internal view returns (uint256) {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        return FixturePrice.canonicalPrice18(m.wethIs0, sp);
    }

    // ------------------------------------------------------------ swaps via UniversalRouter

    struct SwapResult {
        uint24 fee;
        int128 amount0;
        int128 amount1;
        uint256 p18Before;
        uint256 p18After;
    }

    function routerSwap(Market memory m, bool wethIn, bool exactIn, uint256 amount)
        internal
        returns (SwapResult memory r)
    {
        (bytes memory cmds, bytes[] memory inputs) = plan(m, wethIn, exactIn, amount);
        r.p18Before = poolP18(m);
        vm.recordLogs();
        vm.prank(swapper());
        router.execute(cmds, inputs, deadline());
        (r.fee, r.amount0, r.amount1) = swapEvent(m);
        r.p18After = poolP18(m);
        assertRouterClean(m);
    }

    function plan(Market memory m, bool wethIn, bool exactIn, uint256 amount)
        internal
        returns (bytes memory cmds, bytes[] memory inputs)
    {
        (ERC20 tin,) = tokens(m, wethIn);
        // exact-out: allow a generous input ceiling; settlement still pays only the actual debt.
        uint256 maxIn = exactIn ? amount : tin.balanceOf(swapper());
        approveRouter(swapper(), tin, maxIn, deadline());
        (cmds, inputs) = exactIn
            ? planExactIn(m, wethIn, amount, 0, true)
            : planExactOut(m, wethIn, amount, maxIn);
    }

    /// The executed fee is read from PoolManager's Swap event (not from the hook's return value).
    function swapEvent(Market memory m) internal returns (uint24 fee, int128 a0, int128 a1) {
        RouterVm.Log[] memory logs = vm.getRecordedLogs();
        uint256 found;
        for (uint256 i; i < logs.length; ++i) {
            if (
                logs[i].emitter == address(manager) && logs[i].topics[0] == SWAP_SIG
                    && logs[i].topics[1] == bytes32(abi.encode(m.id))
            ) {
                (a0, a1,,,, fee) = abi.decode(
                    logs[i].data, (int128, int128, uint160, uint128, int24, uint24)
                );
                ++found;
            }
        }
        eq(found, 1, "exactly one Swap event for the hooked pool");
    }

    /// Router -> PoolManager -> hook revert, as it reaches the trader. V4_SWAP calls
    /// _executeActions directly (ur/base/Dispatcher.sol:273-275), so UniversalRouter does NOT add
    /// ExecutionFailed; the trader sees the manager's ERC-7751 wrapper unchanged:
    /// WrappedError(hook, beforeSwap.selector, reason, HookCallFailed).
    function hookRevert(Market memory m, bytes memory reason) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(
            CustomRevert.WrappedError.selector,
            address(m.key.hooks),
            IHooks.beforeSwap.selector,
            reason,
            abi.encodePacked(Hooks.HookCallFailed.selector)
        );
    }

    function expectSwapRevert(
        Market memory m,
        bool wethIn,
        bool exactIn,
        uint256 amount,
        bytes memory reason,
        string memory what
    ) internal {
        (bytes memory cmds, bytes[] memory inputs) = plan(m, wethIn, exactIn, amount);
        bytes32 before = fingerprint(m, swapper());
        expectRouterRevert(swapper(), cmds, inputs, deadline(), hookRevert(m, reason), what);
        check(fingerprint(m, swapper()) == before, "reverted swap changed nothing");
    }

    /// Oracle price that puts the CURRENT pool exactly `num/den` away: o = p * den / num, rounded.
    function oracleAt(uint256 p18, uint256 num, uint256 den, bool roundUp)
        internal
        pure
        returns (uint256)
    {
        uint256 x = p18 * den;
        return x / num + (roundUp && x % num != 0 ? 1 : 0);
    }
}

/// Router-level fixture (G6): baseline P2 stack + hooked pools seeded through the test adapter.
abstract contract TradeGuardFixture is TradeGuardBase {
    function setUp() public virtual override {
        super.setUp();
        deployGuardsAndPools(true);
    }
}
