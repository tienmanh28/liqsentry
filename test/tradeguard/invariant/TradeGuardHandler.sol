// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {FixturePrice} from "../../integration/v4/helpers/FixturePrice.sol";
import {LiqSentryHook} from "../../../src/tradeguard/LiqSentryHook.sol";
import {PriceMath} from "../../../src/tradeguard/libraries/PriceMath.sol";
import {
    MockPriceOracleAdapter as Oracle
} from "../../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";

interface TGWeth {
    function deposit() external payable;
}

interface TGMintable {
    function mint(address to, uint256 amount) external;
}

interface TGHandlerVm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }

    function prank(address sender) external;
    function warp(uint256 timestamp) external;
    function deal(address who, uint256 amount) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
}

/// @dev P4-04 stateful handler for ONE hooked pool. The trader swaps through the official
/// UniversalRouter + Permit2; the oracle is driven by the handler (valid, broken, stale via warp);
/// an LP exits through the official PositionManager.
///
/// Ghost model — expected outcomes are derived ONLY from the handler's own records, never from
/// the hook: the last oracle round written (answer, decimals, updatedAt), block.timestamp, and the
/// pre-swap pool price P18 computed by the P2 FixturePrice helper. From these the model predicts
/// the exact revert payload (oracle error -> guard error) or the exact executed fee tier, which is
/// then compared with the router call result and the PoolManager Swap event.
///
/// p4-09 (TH-025 fix): the pool can be pushed OUT of PriceMath's bounded domain (`pushToLimit`). The
/// model then classifies the spot itself (FixturePrice + the S cap, independent of PriceMath) and
/// predicts the saturated policy: only the swap moving P toward the oracle executes.
///
/// p4-13 (F-02): an initially-improving swap pays 10 bps at ANY deviation (inside beyond M, or
/// saturated); every other allowed swap pays the deviation tier. `swapsUnfillable` counts ONLY a
/// V4ExactOutputUnfilled revert of an exact-out swap the model predicted ALLOWED; each such swap is
/// re-checked against the REAL hook (beforeSwap pranked as the PoolManager on the unchanged
/// pre-state): if the hook would block it, or would charge another fee, a violation counter grows,
/// so the unfillable bucket can never hide a swap the hook actually blocks.
///
/// Counters back the invariants (a)-(d); a model mismatch is counted, not reverted, so the
/// invariant that owns it is the one that fails.
contract TradeGuardHandler {
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;

    TGHandlerVm private constant vm =
        TGHandlerVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    bytes32 private constant SWAP_SIG =
        keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)");

    struct Env {
        IPoolManager manager;
        UniversalRouter router;
        IPermit2 permit2;
        PositionManager posm;
        LiqSentryHook hook;
        Oracle oracle;
        address updater;
        PoolKey key;
        bool wethIs0;
        ERC20 weth;
        ERC20 usdc;
        address trader;
        address lp;
        uint256 lpId;
        uint256 maxAge;
        uint256 maxDev;
    }

    Env private e;
    PoolId private pid;

    // ghost oracle round (what the handler last wrote)
    int256 public gAnswer;
    uint8 public gDecimals;
    uint256 public gUpdatedAt;

    // ------------------------------------------------ counters (evidence + invariants)
    uint256 public swapsOk;
    uint256 public swapsOracleBlocked;
    uint256 public swapsGuardBlocked;
    uint256 public swapsWhileOracleInvalid;
    uint256 public lpExits;
    uint256 public lpExitsWhileOracleInvalid;
    uint256 public pushesToLimit;
    uint256 public swapsOkOutsideDomain;
    uint256 public swapsUnfillable; // exact-out the core could not fill (V4Router: V4ExactOutputUnfilled)
    uint256 public improvingOutsideMOk; // F-02: executed improving swap while beyond M / saturated
    uint256 public fee10;
    uint256 public fee30;
    uint256 public fee60;
    // violations (must stay 0)
    uint256 public feeOutsideTiers; // (a)
    uint256 public feeModelMismatch; // (a) stronger form
    uint256 public successWhileOracleInvalid; // (c)
    uint256 public revertChangedState; // (d)
    uint256 public revertModelMismatch; // wrong reason
    uint256 public successWhenModelBlocked;
    uint256 public unfillableHookBlocked; // real hook reverts on a swap bucketed as unfillable
    uint256 public unfillableHookFeeMismatch; // real hook fee != model fee for that swap
    uint256 public lpExitFailed;

    constructor(Env memory env, int256 answer, uint8 decimals, uint256 updatedAt) {
        e = env;
        pid = env.key.toId();
        gAnswer = answer;
        gDecimals = decimals;
        gUpdatedAt = updatedAt;
    }

    // ================================================================ model

    uint256 private constant P_MAX = type(uint192).max;

    /// Model side of the spot: 1 inside (p18 exact), 0 below / 2 above the bounded domain.
    /// Derived from the domain DEFINITION: S <= 2^128-1 and 1 <= P18 <= P_MAX; beyond the S cap
    /// canonical P is huge for WETH=c0 and tiny for WETH=c1 (P = f(S) rises with S iff WETH=c0).
    function classify() public view returns (uint8 side, uint256 p18) {
        (uint160 sp,,,) = e.manager.getSlot0(pid);
        if (sp > type(uint128).max) return (e.wethIs0 ? 2 : 0, 0);
        p18 = FixturePrice.canonicalPrice18(e.wethIs0, sp);
        if (p18 == 0) return (0, 0);
        if (p18 > P_MAX) return (2, 0);
        return (1, p18);
    }

    function poolP18() public view returns (uint256) {
        (uint8 side, uint256 p18) = classify();
        return side == 1 ? p18 : 3000e18; // out of domain: oracle rounds keep a sane reference
    }

    /// Exact oracle error the adapter must raise for the ghost round, or empty if valid.
    function oracleError() public view returns (bytes memory) {
        if (gAnswer <= 0) return abi.encodeWithSelector(Oracle.BadOraclePrice.selector, gAnswer);
        if (gUpdatedAt == 0) return abi.encodeWithSelector(Oracle.NoOracleTimestamp.selector);
        if (gUpdatedAt > block.timestamp) {
            return abi.encodeWithSelector(
                Oracle.FutureOracleTimestamp.selector, gUpdatedAt, block.timestamp
            );
        }
        if (block.timestamp - gUpdatedAt > e.maxAge) {
            return abi.encodeWithSelector(
                Oracle.StaleOraclePrice.selector, gUpdatedAt, block.timestamp, e.maxAge
            );
        }
        if (gDecimals != 18) {
            return
                abi.encodeWithSelector(Oracle.OracleDecimalsMismatch.selector, gDecimals, uint8(18));
        }
        return "";
    }

    function wrap(bytes memory inner) private view returns (bytes memory) {
        return abi.encodeWithSelector(
            CustomRevert.WrappedError.selector,
            address(e.hook),
            IHooks.beforeSwap.selector,
            inner,
            abi.encodePacked(Hooks.HookCallFailed.selector)
        );
    }

    /// (expectedRevert, expectedFee). expectedRevert empty => the swap must succeed.
    function predict(bool wethIn) public view returns (bytes memory rev, uint24 fee) {
        bytes memory oe = oracleError();
        if (oe.length != 0) return (wrap(oe), 0);
        (uint8 side, uint256 p) = classify();
        uint256 o = uint256(gAnswer); // 18 decimals => O18 == answer
        if (side != 1) return predictOutside(side, o, wethIn);
        uint256 delta = p > o ? p - o : o - p;
        bool within = delta * 10_000 <= e.maxDev * o;
        bool improving = wethIn ? p > o : p < o; // selling WETH lowers MockUSDC-per-WETH
        if (!within && !improving) {
            return
                (wrap(abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, p, o)), 0);
        }
        // F-02: improving -> 10 bps at any deviation; otherwise the deviation tier.
        if (improving) return ("", 1000);
        fee = delta * 10_000 <= 50 * o ? 1000 : (delta * 10_000 <= 200 * o ? 3000 : 6000);
    }

    /// Model: the swap is allowed only because it is improving (beyond M, or saturated outside).
    function improvingBeyondM(bool wethIn) public view returns (bool) {
        if (oracleError().length != 0) return false;
        (uint8 side, uint256 p) = classify();
        uint256 o = uint256(gAnswer);
        if (side != 1) return wethIn == (side == 2);
        uint256 delta = p > o ? p - o : o - p;
        return delta * 10_000 > e.maxDev * o && (wethIn ? p > o : p < o);
    }

    /// The REAL hook's verdict on this swap in the current state (pranked as the PoolManager).
    function hookVerdict(bool wethIn, bool exactIn, uint256 amount)
        private
        returns (bool allowed, uint24 fee)
    {
        bool zfo = wethIn == e.wethIs0;
        SwapParams memory sp = SwapParams({
            zeroForOne: zfo,
            amountSpecified: exactIn ? -int256(amount) : int256(amount),
            sqrtPriceLimitX96: zfo ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
        });
        vm.prank(address(e.manager));
        try e.hook.beforeSwap(address(e.router), e.key, sp, "") returns (
            bytes4, BeforeSwapDelta, uint24 f
        ) {
            return (true, f & ~LPFeeLibrary.OVERRIDE_FEE_FLAG);
        } catch {
            return (false, 0);
        }
    }

    /// Out of domain: the side is certain iff every out-of-domain canonical price on that side is
    /// strictly beyond O. For 18/6 the extreme attainable such price is at S = 2^128:
    /// WETH=c0 above: P*1e18 = (2^128)^2 * 1e30 / 2^192 = 2^64 * 1e30 -> need O18 < that;
    /// WETH=c1 below: P*1e18 = 2^192 * 1e30 / (2^128)^2 = 1e30 / 2^64 -> need O18 > that;
    /// the P18 == 0 / P18 > P_MAX regions are always beyond any O18 in [1, P_MAX].
    function predictOutside(uint8 side, uint256 o, bool wethIn)
        private
        view
        returns (bytes memory rev, uint24 fee)
    {
        bool certain = side == 2
            ? (!e.wethIs0 || o < (uint256(1) << 64) * 1e30)
            : (e.wethIs0 || o * (uint256(1) << 64) > 1e30);
        if (!certain) {
            (uint160 sp,,,) = e.manager.getSlot0(pid);
            return (wrap(abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, sp)), 0);
        }
        // selling WETH lowers P: toward O when the spot is above it
        if (wethIn == (side == 2)) return ("", 1000); // F-02: improving fee
        uint256 sentinel = side == 2 ? type(uint256).max : 0;
        return
            (
                wrap(
                    abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, sentinel, o)
                ),
                0
            );
    }

    function fingerprint() public view returns (bytes32) {
        (uint160 sp, int24 tick,,) = e.manager.getSlot0(pid);
        (uint256 g0, uint256 g1) = e.manager.getFeeGrowthGlobals(pid);
        return keccak256(
            abi.encode(
                sp,
                tick,
                e.manager.getLiquidity(pid),
                g0,
                g1,
                e.weth.balanceOf(e.trader),
                e.usdc.balanceOf(e.trader),
                e.weth.balanceOf(address(e.manager)),
                e.usdc.balanceOf(address(e.manager))
            )
        );
    }

    // ================================================================ actions

    function swap(uint256 dirSeed, uint256 modeSeed, uint256 amountSeed) external {
        bool wethIn = dirSeed % 2 == 0;
        bool exactIn = modeSeed % 2 == 0;
        bool wethAmount = exactIn ? wethIn : !wethIn;
        uint256 amount = wethAmount ? 1e15 + amountSeed % 1 ether : 1e6 + amountSeed % 3000e6;
        // exact-in pays only the real debt (SETTLE_ALL): after a TH-025 push the backstop can be
        // exhausted mid-swap, and a fixed SETTLE would revert CurrencyNotSettled (core partial fill).
        execSwap(wethIn, exactIn, amount, exactIn);
    }

    /// p4-13: an exact-out request larger than everything the PoolManager holds of the output
    /// token can never be filled (V4Router.sol:147 V4ExactOutputUnfilled) — when the guard allows
    /// it. Exercises the `swapsUnfillable` bucket and its real-hook re-check (invariant f).
    function swapUnfillable(uint256 dirSeed) external {
        bool wethIn = dirSeed % 2 == 0;
        ERC20 tout = wethIn ? e.usdc : e.weth;
        uint256 amount = tout.balanceOf(address(e.manager)) + 1;
        if (amount > type(uint128).max) return;
        execSwap(wethIn, false, amount, false);
    }

    /// TH-025: one huge exact-in swap that exhausts the LP backstop and stops at the router's
    /// MIN+1 / MAX-1 limit, leaving the spot outside the bounded domain (if the guard allows it).
    function pushToLimit(uint256 dirSeed) external {
        bool wethIn = dirSeed % 2 == 0;
        uint256 amount;
        if (wethIn) {
            amount = 100_000 ether;
            vm.deal(address(this), amount);
            TGWeth(address(e.weth)).deposit{value: amount}();
            e.weth.transfer(e.trader, amount);
        } else {
            amount = 1e15; // 1e9 MockUSDC
            TGMintable(address(e.usdc)).mint(e.trader, amount);
        }
        (uint8 before,) = classify();
        execSwap(wethIn, true, amount, true);
        (uint8 afterSide,) = classify();
        if (before == 1 && afterSide != 1) pushesToLimit++;
    }

    function execSwap(bool wethIn, bool exactIn, uint256 amount, bool settleAll) private {
        (bytes memory expectedRevert, uint24 expectedFee) = predict(wethIn);
        bool improvingOutside = improvingBeyondM(wethIn);
        bool oracleInvalid = oracleError().length != 0;
        if (oracleInvalid) swapsWhileOracleInvalid++;
        (uint8 side,) = classify();

        bytes memory call_ = buildSwap(wethIn, exactIn, amount, settleAll);
        bytes32 before = fingerprint();
        vm.recordLogs();
        vm.prank(e.trader);
        (bool ok, bytes memory ret) = address(e.router).call(call_);
        if (ok) {
            uint24 fee = swapFee();
            if (fee == 1000) fee10++;
            else if (fee == 3000) fee30++;
            else if (fee == 6000) fee60++;
            else feeOutsideTiers++;
            if (oracleInvalid) successWhileOracleInvalid++;
            if (expectedRevert.length != 0) successWhenModelBlocked++;
            else if (fee != expectedFee) feeModelMismatch++;
            if (side != 1) swapsOkOutsideDomain++;
            if (improvingOutside && fee == 1000) improvingOutsideMOk++;
            swapsOk++;
        } else {
            if (fingerprint() != before) revertChangedState++;
            bool unfillable = expectedRevert.length == 0 && !exactIn && ret.length >= 4
                && bytes4(ret) == IV4Router.V4ExactOutputUnfilled.selector;
            if (unfillable) {
                swapsUnfillable++;
                // Independent of the model: the pre-state is unchanged (fingerprint), so the real
                // hook must ALLOW this exact swap at the modeled fee.
                (bool hookAllows, uint24 hookFee) = hookVerdict(wethIn, exactIn, amount);
                if (!hookAllows) unfillableHookBlocked++;
                else if (hookFee != expectedFee) unfillableHookFeeMismatch++;
                return;
            }
            if (keccak256(ret) != keccak256(expectedRevert)) revertModelMismatch++;
            if (oracleInvalid) swapsOracleBlocked++;
            else swapsGuardBlocked++;
        }
    }

    function buildSwap(bool wethIn, bool exactIn, uint256 amount, bool settleAll)
        private
        returns (bytes memory)
    {
        bool zeroForOne = wethIn == e.wethIs0;
        Currency cin = zeroForOne ? e.key.currency0 : e.key.currency1;
        Currency cout = zeroForOne ? e.key.currency1 : e.key.currency0;
        ERC20 tin = ERC20(Currency.unwrap(cin));
        uint256 maxIn = exactIn ? amount : tin.balanceOf(e.trader);
        vm.prank(e.trader);
        tin.approve(address(e.permit2), maxIn);
        vm.prank(e.trader);
        e.permit2
            .approve(
                address(tin),
                address(e.router),
                SafeCast.toUint160(maxIn),
                uint48(block.timestamp + 600)
            );
        bytes[] memory ps = new bytes[](3);
        bytes memory actions;
        if (exactIn) {
            ps[0] = abi.encode(
                IV4Router.ExactInputSingleParams(
                    e.key, zeroForOne, SafeCast.toUint128(amount), 0, 0, ""
                )
            );
            ps[2] = abi.encode(cout, uint256(0));
            if (settleAll) {
                // pays only the real debt: a partial fill that stops at the price limit settles
                ps[1] = abi.encode(cin, amount);
                actions = abi.encodePacked(
                    uint8(Actions.SWAP_EXACT_IN_SINGLE),
                    uint8(Actions.SETTLE_ALL),
                    uint8(Actions.TAKE_ALL)
                );
            } else {
                ps[1] = abi.encode(cin, amount, true);
                actions = abi.encodePacked(
                    uint8(Actions.SWAP_EXACT_IN_SINGLE),
                    uint8(Actions.SETTLE),
                    uint8(Actions.TAKE_ALL)
                );
            }
        } else {
            ps[0] = abi.encode(
                IV4Router.ExactOutputSingleParams(
                    e.key, zeroForOne, SafeCast.toUint128(amount), SafeCast.toUint128(maxIn), 0, ""
                )
            );
            ps[1] = abi.encode(cin, maxIn);
            ps[2] = abi.encode(cout, amount);
            actions = abi.encodePacked(
                uint8(Actions.SWAP_EXACT_OUT_SINGLE),
                uint8(Actions.SETTLE_ALL),
                uint8(Actions.TAKE_ALL)
            );
        }
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(actions, ps);
        return abi.encodeWithSignature(
            "execute(bytes,bytes[],uint256)",
            abi.encodePacked(uint8(Commands.V4_SWAP)),
            inputs,
            block.timestamp + 600
        );
    }

    function swapFee() private returns (uint24 fee) {
        TGHandlerVm.Log[] memory logs = vm.getRecordedLogs();
        uint256 n;
        for (uint256 i; i < logs.length; ++i) {
            if (
                logs[i].emitter == address(e.manager) && logs[i].topics[0] == SWAP_SIG
                    && logs[i].topics[1] == PoolId.unwrap(pid)
            ) {
                (,,,,, fee) = abi.decode(
                    logs[i].data, (int128, int128, uint160, uint128, int24, uint24)
                );
                n++;
            }
        }
        if (n != 1) feeOutsideTiers++; // no/duplicate Swap event is a fee-evidence failure
    }

    /// Valid round: oracle within +/-5% of the current pool price, age 0..maxAge.
    function setOracle(uint256 offsetSeed, uint256 ageSeed) external {
        uint256 o = poolP18() * (9_500 + offsetSeed % 1_001) / 10_000; // 3000e18 base if outside
        uint256 age = ageSeed % (e.maxAge + 1);
        uint256 ts = block.timestamp > age ? block.timestamp - age : 1;
        write(int256(o), 18, ts);
    }

    /// Broken round of one kind: zero, negative, no timestamp, future, wrong decimals, stale.
    function breakOracle(uint256 kindSeed, uint256 xSeed) external {
        uint256 k = kindSeed % 6;
        int256 a = int256(poolP18());
        uint256 t = block.timestamp;
        if (k == 0) write(0, 18, t);
        else if (k == 1) write(-int256(1 + xSeed % 1e24), 18, t);
        else if (k == 2) write(a, 18, 0);
        else if (k == 3) write(a, 18, t + 1 + xSeed % 1 days);
        else if (k == 4) write(a / 1e10, 8, t);
        else write(a, 18, t - e.maxAge - 1 - xSeed % 1 days);
    }

    function write(int256 a, uint8 d, uint256 u) private {
        vm.prank(e.updater);
        e.oracle.setRound(a, d, u);
        (gAnswer, gDecimals, gUpdatedAt) = (a, d, u);
    }

    function warp(uint256 dtSeed) external {
        vm.warp(block.timestamp + dtSeed % (e.maxAge / 2 + 1));
    }

    /// LP exit through official PosM: decrease up to 1% of the position, then collect. It must
    /// ALWAYS succeed whatever the oracle state (OWN-D16-02: oracle never blocks LP exits).
    function lpExit(uint256 fracSeed) external {
        uint128 l = e.posm.getPositionLiquidity(e.lpId);
        uint256 dec = uint256(l) * (1 + fracSeed % 100) / 10_000;
        bool oracleInvalid = oracleError().length != 0;
        bytes[] memory ps = new bytes[](2);
        ps[0] = abi.encode(e.lpId, dec, uint128(0), uint128(0), bytes(""));
        ps[1] = abi.encode(e.key.currency0, e.key.currency1, e.lp);
        bytes memory payload = abi.encode(
            abi.encodePacked(uint8(Actions.DECREASE_LIQUIDITY), uint8(Actions.TAKE_PAIR)), ps
        );
        vm.prank(e.lp);
        (bool ok,) = address(e.posm)
            .call(abi.encodeCall(e.posm.modifyLiquidities, (payload, block.timestamp + 600)));
        if (!ok) {
            lpExitFailed++;
            return;
        }
        lpExits++;
        if (oracleInvalid) lpExitsWhileOracleInvalid++;
    }
}
