// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4RouterFixture} from "../../integration/v4/helpers/V4RouterFixture.sol";
import {V4PositionFixture} from "../../integration/v4/helpers/V4PositionFixture.sol";
import {FixturePrice} from "../../integration/v4/helpers/FixturePrice.sol";
import {TradeGuardBase} from "../helpers/TradeGuardFixture.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

interface A02SnapVm {
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
}

/// PRE-P7-A gate 5 (pp7-06) — A-02 / R2-L3 PoC, MEASUREMENT ONLY (no hook change, no mitigation
/// chosen). Question: what does it cost to move the single hooked PoolKey to a price far from the
/// oracle when the pool is EMPTY (L = 0) or holds only DUST liquidity, and what does it cost to
/// move it back?
///
/// Primitive (Review A, A-02): a direct PoolManager.unlock -> swap with a caller-chosen
/// sqrtPriceLimitX96 (not the UniversalRouter). The hook judges the PRE-swap state only: at the
/// oracle (deviation 0, inside M) both directions are allowed, so ONE swap may end anywhere
/// (overshoot, TH-021 / TH-049, A-07: pushFeePips 1000). With no liquidity on the path the core
/// moves the price to the limit with a zero delta: gas only.
///
/// Scenarios, both token orders, oracle O = 3000 MockUSDC/WETH, M = 200 bps, far = 9000 (3x O):
///   S1 re-pin   empty pool at O      -> far          (anyone, A-02 part 2)
///   S2 recover  empty pool at far    -> O            (anyone, A-02 part 1 / R2-L3)
///   S3 recover  pool initialized at far by an attacker who also minted DUST liquidity L_d on the
///               fixture range (~1650..~5470 MockUSDC/WETH, so the recovery path crosses it) -> O
///   S4 re-pin   pool at O holding L_d of SOMEONE ELSE's liquidity (e.g. a leftover after LP exits)
///               -> far, attacker is not an LP (A-07 measured the 100%-LP attacker: cost 0)
/// Each swap is measured as: gas of the whole unlock (swap + settlement, warm test tx, not a
/// budget) and the swapper's token deltas valued at O in raw MockUSDC (6 decimals):
///   valueAtO = usdcDelta + wethDelta * 3000e6 / 1e18   (> 0: swapper gained vs the oracle).
/// Numbers are emitted (-vv); assertions only pin the qualitative claims (exact landing price,
/// zero delta on empty pools, recoverer never loses on S3, S4 cost grows with L_d).
contract TradeGuardA02RepinPoC is V4PositionFixture, TradeGuardBase, IUnlockCallback {
    uint256 internal constant O = 3000;
    uint256 internal constant FAR = 9000;
    int256 internal constant O_RAW = 3000e6; // MockUSDC raw per 1 WETH

    struct Measured {
        uint256 gas;
        int256 weth;
        int256 usdc;
        int256 valueAtO;
    }

    function setUp() public override(V4RouterFixture, V4PositionFixture) {
        V4PositionFixture.setUp();
        vm.warp(T0);
        (oracleW0, hookW0, minedIterationsW0) = deployGuard(true);
        (oracleW1, hookW1, minedIterationsW1) = deployGuard(false);
        fund(lp, 2000 ether, 10_000_000e6);
        approvePosm(lp);
        fund(address(this), 2000 ether, 10_000_000e6);
    }

    // ------------------------------------------------------------ unlock primitive

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(manager), "only manager");
        (PoolKey memory k, bool zfo, uint160 lim) = abi.decode(data, (PoolKey, bool, uint160));
        // exact-in far larger than any path needs: the core stops at `lim` and charges only that.
        BalanceDelta d = manager.swap(
            k, SwapParams({zeroForOne: zfo, amountSpecified: -1000e18, sqrtPriceLimitX96: lim}), ""
        );
        _settle(k.currency0, d.amount0());
        _settle(k.currency1, d.amount1());
        return abi.encode(d.amount0(), d.amount1());
    }

    function _settle(Currency c, int128 a) private {
        if (a < 0) {
            manager.sync(c);
            ERC20(Currency.unwrap(c)).transfer(address(manager), uint256(uint128(-a)));
            manager.settle();
        } else if (a > 0) {
            manager.take(c, address(this), uint256(uint128(a)));
        }
    }

    /// Moves the hooked pool to `target` in one direct swap and measures it.
    function _moveTo(Market memory m, uint160 target) private returns (Measured memory r) {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        bool zfo = target < sp;
        uint256 g = gasleft();
        bytes memory ret = manager.unlock(abi.encode(m.key, zfo, target));
        r.gas = g - gasleft();
        (int128 a0, int128 a1) = abi.decode(ret, (int128, int128));
        (r.weth, r.usdc) = m.wethIs0 ? (int256(a0), int256(a1)) : (int256(a1), int256(a0));
        r.valueAtO = r.usdc + r.weth * O_RAW / 1e18;
        (uint160 after_,,,) = reader.getSlot0(m.id);
        eq(after_, target, "landed exactly on the chosen price");
    }

    function _log(string memory tag, Market memory m, Measured memory r) private {
        string memory p = string.concat(m.wethIs0 ? "w0." : "w1.", tag);
        emit log_named_int(string.concat(p, ".gas"), int256(r.gas));
        emit log_named_int(string.concat(p, ".wethRaw"), r.weth);
        emit log_named_int(string.concat(p, ".usdcRaw"), r.usdc);
        emit log_named_int(string.concat(p, ".valueAtO.usdcRaw"), r.valueAtO);
    }

    /// Maxima are loose on purpose (both tokens, either order): only the amount pulled matters.
    function _dust(Market memory m, uint128 l) private {
        vm.prank(lp);
        posm.modifyLiquidities(mintPlan(m, l, 1000 ether, 1000 ether, lp), deadline());
    }

    function _prep(bool w0) private returns (Market memory m, uint160 atO, uint160 far) {
        m = hooked(w0);
        atO = FixturePrice.encode(w0, O);
        far = FixturePrice.encode(w0, FAR);
        setOracle18(w0, poolP18AtInit(w0, atO));
    }

    /// Oracle placed exactly at the canonical P18 of the `atO` sqrt price (deviation 0 there).
    function poolP18AtInit(bool w0, uint160 sp) private pure returns (uint256) {
        return FixturePrice.canonicalPrice18(w0, sp);
    }

    // ------------------------------------------------------------ S1 / S2: empty pool

    function test_poc_A02_S1_emptyPool_rePinFromOracle_gasOnly_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            (Market memory m, uint160 atO, uint160 far) = _prep(i == 0);
            manager.initialize(m.key, atO);
            Measured memory r = _moveTo(m, far);
            _log("S1.empty.rePin", m, r);
            check(r.weth == 0 && r.usdc == 0, "S1: zero token delta (gas only)");
            eq(reader.getLiquidity(m.id), 0, "S1: still empty");
        }
    }

    function test_poc_A02_S2_emptyPool_recoverFromAttackerInit_gasOnly_bothOrders() public {
        for (uint256 i; i < 2; ++i) {
            (Market memory m, uint160 atO, uint160 far) = _prep(i == 0);
            manager.initialize(m.key, far); // attacker front-runs initialize (R2-L3)
            Measured memory r = _moveTo(m, atO);
            _log("S2.empty.recover", m, r);
            check(r.weth == 0 && r.usdc == 0, "S2: zero token delta (gas only)");
        }
    }

    // ------------------------------------------------------------ S3: attacker init + dust

    function _s3(bool w0, uint128 ld, string memory tag) private returns (Measured memory r) {
        (Market memory m, uint160 atO, uint160 far) = _prep(w0);
        manager.initialize(m.key, far);
        _dust(m, ld);
        r = _moveTo(m, atO);
        _log(tag, m, r);
        check(r.valueAtO >= 0, "S3: the recoverer does not lose vs the oracle");
    }

    function test_poc_A02_S3_attackerDust_recoveryIsNotCostlyForRecoverer_bothOrders() public {
        uint128[3] memory ls = [uint128(1e6), uint128(1e12), LIQ];
        string[3] memory tags = ["S3.dust1e6.recover", "S3.dust1e12.recover", "S3.dustLIQ.recover"];
        for (uint256 i; i < 2; ++i) {
            for (uint256 j; j < 3; ++j) {
                uint256 snap = A02SnapVm(address(vm)).snapshotState();
                _s3(i == 0, ls[j], tags[j]);
                check(A02SnapVm(address(vm)).revertToState(snap), "revertToState");
            }
        }
    }

    // ------------------------------------------------------------ S4: dust of a third party

    function _s4(bool w0, uint128 ld, string memory tag) private returns (Measured memory r) {
        (Market memory m, uint160 atO, uint160 far) = _prep(w0);
        manager.initialize(m.key, atO);
        if (ld > 0) _dust(m, ld);
        r = _moveTo(m, far);
        _log(tag, m, r);
    }

    function test_poc_A02_S4_thirdPartyDust_rePinCostGrowsWithLiquidity_bothOrders() public {
        uint128[4] memory ls = [uint128(0), uint128(1e6), uint128(1e12), LIQ];
        string[4] memory tags =
            ["S4.dust0.rePin", "S4.dust1e6.rePin", "S4.dust1e12.rePin", "S4.dustLIQ.rePin"];
        for (uint256 i; i < 2; ++i) {
            int256 prev = 1;
            for (uint256 j; j < 4; ++j) {
                uint256 snap = A02SnapVm(address(vm)).snapshotState();
                Measured memory r = _s4(i == 0, ls[j], tags[j]);
                check(A02SnapVm(address(vm)).revertToState(snap), "revertToState");
                check(r.valueAtO <= 0, "S4: re-pinning never pays the attacker");
                check(r.valueAtO <= prev, "S4: cost (=-valueAtO) does not shrink as L_d grows");
                prev = r.valueAtO;
            }
        }
    }
}
