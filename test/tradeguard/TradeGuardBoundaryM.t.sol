// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {DeviationMath} from "../../src/tradeguard/libraries/DeviationMath.sol";
import {TradeGuardVectors as V} from "./vectors/TradeGuardVectors.sol";

/// P4-12 — guard boundary exactly at M (ADR-0002 §8.2.2: within <=> delta*1e4 <= M*O18, equality
/// is WITHIN, so a worsening swap is blocked only when the deviation is STRICTLY above M).
/// Vectors come from the exact-rational Python reference (`boundaryCases`): deviation rounded up
/// = M-1, M, M+1 and M + one P18 unit, pool above / below the oracle, both token orders, both swap
/// directions; level M is an EXACT equality (pool at the reference equality S). Each vector runs through the live hook (official PoolManager + UniversalRouter +
/// Permit2) in exact-in AND exact-out; the executed fee is read from the Swap event.
contract TradeGuardBoundaryMTest is TradeGuardFixture {
    uint256 private constant WETH_AMT = 0.01 ether;
    uint256 private constant USDC_AMT = 30e6;

    /// The fixture pools sit at an S where no integer O18 gives delta*1e4 == M*O18 exactly, so the
    /// equality case could not be exercised. Replace both guards with fresh (mined) hooks and
    /// initialize their pools at the reference's equality S instead (same hook config, M = 200).
    function setUp() public override {
        super.setUp();
        V.BoundaryCase[] memory c = V.boundaryCases();
        for (uint256 k; k < 2; ++k) {
            bool w0 = k == 0;
            if (w0) (oracleW0, hookW0, minedIterationsW0) = deployGuard(true);
            else (oracleW1, hookW1, minedIterationsW1) = deployGuard(false);
            Market memory m = hooked(w0);
            uint160 s = w0 ? c[0].sqrtPriceX96 : c[c.length - 1].sqrtPriceX96;
            manager.initialize(m.key, s);
            seedHooked(m);
            setOracle18(w0, poolP18(m));
        }
    }

    function _amount(bool wethIn, bool exactIn) private pure returns (uint256) {
        bool wethAmount = exactIn ? wethIn : !wethIn;
        return wethAmount ? WETH_AMT : USDC_AMT;
    }

    /// The same vectors against the pure policy (DeviationMath.decide, inside the domain).
    function test_boundaryM_vectors_pureDecide() public pure {
        V.BoundaryCase[] memory c = V.boundaryCases();
        eq(c.length, 32, "2 orders x 2 sides x 4 levels x 2 directions");
        for (uint256 i; i < c.length; ++i) {
            eq(DeviationMath.deviationBps(c[i].p18, c[i].o18), c[i].ceilBps, c[i].label);
            (DeviationMath.Outcome o, uint24 fee) = DeviationMath.decide(
                PriceMath.Domain.Inside, c[i].p18, c[i].o18, MAX_DEV, c[i].decreases, 0, 0
            );
            eq(uint8(o), c[i].outcome, c[i].label);
            eq(fee, c[i].feePips, c[i].label);
        }
    }

    function test_boundaryM_vectors_liveHook_wethIsCurrency0() public {
        _runLive(true);
    }

    function test_boundaryM_vectors_liveHook_wethIsCurrency1() public {
        _runLive(false);
    }

    function _runLive(bool wethIs0) private {
        V.BoundaryCase[] memory c = V.boundaryCases();
        Market memory m = hooked(wethIs0);
        eq(hookFor(wethIs0).maxDeviationBps(), MAX_DEV, "fixture M = 200 bps");
        (uint160 sp,,,) = reader.getSlot0(m.id);
        uint256 ran;
        for (uint256 i; i < c.length; ++i) {
            if (c[i].wethIsCurrency0 != wethIs0) continue;
            // Anchor: the reference derived S and P18 itself; the live pool must match both.
            eq(sp, c[i].sqrtPriceX96, "slot0 S == reference fixture S");
            eq(poolP18(m), c[i].p18, "pool P18 == reference P18");
            setOracle18(wethIs0, c[i].o18);
            bool wethIn = c[i].decreases; // selling WETH lowers the canonical price
            for (uint256 mode; mode < 2; ++mode) {
                bool exactIn = mode == 0;
                string memory what = string.concat(c[i].label, exactIn ? " exact-in" : " exact-out");
                uint256 snap = vmSnapshot();
                if (c[i].outcome == 0) {
                    SwapResult memory r = routerSwap(m, wethIn, exactIn, _amount(wethIn, exactIn));
                    eq(r.fee, c[i].feePips, what);
                } else {
                    eq(c[i].outcome, 1, "inside the domain only Allow/Worsening exist");
                    expectSwapRevert(
                        m,
                        wethIn,
                        exactIn,
                        _amount(wethIn, exactIn),
                        abi.encodeWithSelector(
                            LiqSentryHook.WorseningSwapBlocked.selector, c[i].p18, c[i].o18
                        ),
                        what
                    );
                }
                vmRevertTo(snap);
                ++ran;
            }
        }
        eq(ran, 32, "16 vectors x 2 modes per token order");
    }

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
