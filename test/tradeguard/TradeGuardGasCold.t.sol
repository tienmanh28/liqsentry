// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {MockPriceOracleAdapter} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";

/// Foundry cheatcode not declared by the project's minimal RouterVm interface.
interface GasVm {
    /// Marks the storage slots of `target` cold (EIP-2929). Measured on forge 1.7.1: the ACCOUNT
    /// itself stays warm (cold-vs-warm differs by exactly 2000 per slot, no 2500 per account).
    function cool(address target) external;
}

/// Runs ONE PoolManager.swap inside unlock and reverts with the gas it used, so nothing has to be
/// settled and every measurement starts from the same committed state. `warm` first touches what
/// beforeSwap reads (oracle round slots, hook account, pool slot0) in the same transaction.
contract GasSwapLocker is IUnlockCallback {
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;

    IPoolManager internal immutable manager;

    error GasMeasured(uint256 used, bool ok, bytes reason);
    error NoMeasurement();

    constructor(IPoolManager manager_) {
        manager = manager_;
    }

    function measure(PoolKey calldata key, SwapParams calldata sp, address oracle, bool warm)
        external
        returns (uint256 used, bool ok, bytes memory reason)
    {
        try manager.unlock(abi.encode(key, sp, oracle, warm)) {
            revert NoMeasurement();
        } catch (bytes memory r) {
            if (bytes4(r) != GasMeasured.selector) revert NoMeasurement();
            (used, ok, reason) = abi.decode(GasProbe.args(r), (uint256, bool, bytes));
        }
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(manager)) revert NoMeasurement();
        (PoolKey memory key, SwapParams memory sp, address oracle, bool warm) =
            abi.decode(data, (PoolKey, SwapParams, address, bool));
        if (warm) GasProbe.touch(manager, key, oracle);
        uint256 used;
        bool ok;
        bytes memory reason;
        uint256 g = gasleft();
        try manager.swap(key, sp, "") {
            used = g - gasleft();
            ok = true;
        } catch (bytes memory r) {
            used = g - gasleft();
            reason = r;
        }
        revert GasMeasured(used, ok, reason);
    }
}

library GasProbe {
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;

    /// Public getters, not latestPrice18: a reverting read would roll its warm marks back.
    function touch(IPoolManager manager, PoolKey memory key, address oracle) internal view {
        MockPriceOracleAdapter o = MockPriceOracleAdapter(oracle);
        o.answer();
        o.reportedDecimals();
        o.updatedAt();
        LiqSentryHook(address(key.hooks)).maxAge();
        manager.getSlot0(key.toId());
    }

    /// Revert data without its 4-byte selector.
    function args(bytes memory r) internal pure returns (bytes memory out) {
        out = new bytes(r.length - 4);
        for (uint256 i; i < out.length; ++i) {
            out[i] = r[i + 4];
        }
    }
}

/// PRE-P7-A gate 2 (pp7-02): COLD vs WARM gas of LiqSentryHook.beforeSwap on THIS fixture only.
/// A measurement file, not a budget: numbers are emitted (`-vv`), only correctness is asserted
/// (expected fee / revert reason) plus cold >= warm. Two views per scenario:
///   direct  — beforeSwap called straight, pranked as the PoolManager. gas = CALL + hook body.
///             cold: storage slots of hook, oracle and manager cooled (vm.cool).
///   manager — one real PoolManager.swap (unlock, no settlement: the callback reverts with the
///             number). gas = whole swap (hook call + AMM math), hook included.
///             cold: same vm.cool; note the manager reads slot0 itself
///             (checkPoolInitialized) BEFORE calling the hook, so the hook's slot0 read is warm
///             there, as on a real first swap of a transaction.
/// warm = the oracle round slots, hook account and pool slot0 were touched earlier in the tx.
/// TRUE cold (accounts too, = first swap of a transaction): run with `forge test --isolate`, which
/// makes every top-level call its own transaction. Under --isolate the manager view is the
/// realistic number; `direct.warm` is then cold as well (its warm-up calls are separate txs).
/// Scenarios (M = 200 bps fixture): T10 = dev 0, sell WETH (10 bps tier); T30 = pool 100 bps
/// above oracle, buy WETH (worsening inside M, 30 bps tier); BLOCK = 300 bps above, buy WETH
/// (WorseningSwapBlocked); STALE = oracle round older than maxAge (StaleOraclePrice, fail-closed).
contract TradeGuardGasColdTest is TradeGuardFixture {
    GasVm internal constant gvm = GasVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    event log_named_uint(string key, uint256 value);

    enum Scenario {
        T10,
        T30,
        BLOCK,
        STALE
    }

    struct Probe {
        uint256 used;
        bool ok;
        uint24 fee;
        bytes reason;
    }

    GasSwapLocker internal locker;

    function setUp() public override {
        super.setUp();
        locker = new GasSwapLocker(IPoolManager(address(manager)));
    }

    function _arrange(bool wethIs0, Scenario s)
        private
        returns (Market memory m, SwapParams memory sp)
    {
        m = hooked(wethIs0);
        uint256 p = poolP18(m);
        bool sellWeth = s == Scenario.T10 || s == Scenario.STALE;
        if (s == Scenario.T10) setOracle18(wethIs0, p);
        if (s == Scenario.T30) setOracle18(wethIs0, p * 10_000 / 10_100);
        if (s == Scenario.BLOCK) setOracle18(wethIs0, p * 10_000 / 10_300);
        if (s == Scenario.STALE) {
            setRound(wethIs0, int256(p), ORACLE_DECIMALS, block.timestamp - MAX_AGE - 1);
        }
        bool zfo = wethIs0 ? sellWeth : !sellWeth;
        sp = SwapParams({
            zeroForOne: zfo,
            amountSpecified: sellWeth ? -1e16 : -30e6, // exact in: 0.01 WETH or 30 USDC
            sqrtPriceLimitX96: zfo ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
        });
    }

    function _cool(LiqSentryHook h, bool wethIs0) private {
        gvm.cool(address(h));
        gvm.cool(address(oracleFor(wethIs0)));
        gvm.cool(address(manager));
    }

    function _direct(bool wethIs0, Market memory m, SwapParams memory sp, bool cold)
        private
        returns (Probe memory r)
    {
        LiqSentryHook h = hookFor(wethIs0);
        if (cold) _cool(h, wethIs0);
        else GasProbe.touch(IPoolManager(address(manager)), m.key, address(oracleFor(wethIs0)));
        vm.prank(address(manager));
        uint256 g = gasleft();
        try h.beforeSwap(address(0), m.key, sp, "") returns (bytes4, BeforeSwapDelta, uint24 f) {
            r.used = g - gasleft();
            r.ok = true;
            r.fee = f;
        } catch (bytes memory reason) {
            r.used = g - gasleft();
            r.reason = reason;
        }
    }

    function _viaManager(bool wethIs0, Market memory m, SwapParams memory sp, bool cold)
        private
        returns (Probe memory r)
    {
        if (cold) _cool(hookFor(wethIs0), wethIs0);
        (r.used, r.ok, r.reason) = locker.measure(m.key, sp, address(oracleFor(wethIs0)), !cold);
    }

    function _expectedReason(Scenario s) private pure returns (bytes4) {
        if (s == Scenario.BLOCK) return LiqSentryHook.WorseningSwapBlocked.selector;
        if (s == Scenario.STALE) return MockPriceOracleAdapter.StaleOraclePrice.selector;
        return bytes4(0);
    }

    function _checkDirect(Scenario s, Probe memory r) private pure {
        if (s == Scenario.T10 || s == Scenario.T30) {
            check(r.ok, "direct: allowed swap");
            eq(r.fee & ~uint24(0x400000), s == Scenario.T10 ? 1_000 : 3_000, "direct: tier fee");
        } else {
            check(!r.ok, "direct: hook reverts");
            check(bytes4(r.reason) == _expectedReason(s), "direct: revert reason");
        }
    }

    function _checkManager(Scenario s, Probe memory r) private view {
        if (s == Scenario.T10 || s == Scenario.T30) {
            check(r.ok, "manager: swap executes");
        } else {
            check(!r.ok, "manager: swap reverts");
            check(bytes4(r.reason) == CustomRevert.WrappedError.selector, "manager: WrappedError");
            (address target,, bytes memory inner,) =
                abi.decode(GasProbe.args(r.reason), (address, bytes4, bytes, bytes));
            check(target == address(hookFor(true)) || target == address(hookFor(false)), "target");
            check(bytes4(inner) == _expectedReason(s), "manager: inner reason");
        }
    }

    function _run(bool wethIs0, Scenario s, string memory name) private {
        (Market memory m, SwapParams memory sp) = _arrange(wethIs0, s);
        Probe memory dc = _direct(wethIs0, m, sp, true);
        Probe memory dw = _direct(wethIs0, m, sp, false);
        Probe memory mc = _viaManager(wethIs0, m, sp, true);
        Probe memory mw = _viaManager(wethIs0, m, sp, false);
        _checkDirect(s, dc);
        _checkDirect(s, dw);
        _checkManager(s, mc);
        _checkManager(s, mw);
        check(dc.used >= dw.used, "direct: cold >= warm");
        check(mc.used > mw.used, "manager: cold > warm");
        emit log_named_uint(string.concat(name, ".direct.cold"), dc.used);
        emit log_named_uint(string.concat(name, ".direct.warm"), dw.used);
        emit log_named_uint(string.concat(name, ".manager.cold"), mc.used);
        emit log_named_uint(string.concat(name, ".manager.warm"), mw.used);
    }

    function test_gasCold_w0_T10() public {
        _run(true, Scenario.T10, "w0.T10");
    }

    function test_gasCold_w1_T10() public {
        _run(false, Scenario.T10, "w1.T10");
    }

    function test_gasCold_w0_T30() public {
        _run(true, Scenario.T30, "w0.T30");
    }

    function test_gasCold_w1_T30() public {
        _run(false, Scenario.T30, "w1.T30");
    }

    function test_gasCold_w0_BLOCK() public {
        _run(true, Scenario.BLOCK, "w0.BLOCK");
    }

    function test_gasCold_w1_BLOCK() public {
        _run(false, Scenario.BLOCK, "w1.BLOCK");
    }

    function test_gasCold_w0_STALE() public {
        _run(true, Scenario.STALE, "w0.STALE");
    }

    function test_gasCold_w1_STALE() public {
        _run(false, Scenario.STALE, "w1.STALE");
    }
}
