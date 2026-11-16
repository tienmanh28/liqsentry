// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TradeGuardLPFixture} from "../helpers/TradeGuardLPFixture.sol";
import {LiqSentryHook} from "../../../src/tradeguard/LiqSentryHook.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

interface PocVm {
    function envOr(string calldata name, bool defaultValue) external view returns (bool);
    function skip(bool skipTest) external;
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
}

/// P4-08 — TH-025 proof-of-concept base (review finding F-01, 2026-11-17).
///
/// THESE TESTS ASSERT THE INTENDED (FIXED) BEHAVIOUR, so they FAIL on the unfixed hook: a single
/// allowed swap that reaches V4Router's MIN+1 / MAX-1 price limit leaves the pool outside
/// PriceMath's bounded domain, and every later swap (also the one that moves the price back toward
/// the oracle) reverts PriceDomainUnsupported. They are SKIPPED unless TG_POC=true, so the default
/// `forge test` / verify.sh stays green:
///     TG_POC=true forge test --match-path 'test/tradeguard/poc/*'
///
/// Intended behaviour (Owner decision 17/11/2026, option A): out-of-domain spot = saturated
/// deviation; the swap whose initial direction moves P toward the oracle is allowed at the top fee
/// tier, the other direction reverts WorseningSwapBlocked(p18Sentinel, o18).
abstract contract TradeGuardTH025Base is TradeGuardLPFixture {
    PocVm private constant POC = PocVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    /// canonical P below / above the representable domain (reported in WorseningSwapBlocked)
    uint256 internal constant P18_BELOW = 0;
    uint256 internal constant P18_ABOVE = type(uint256).max;

    function pocOnly() internal {
        if (!POC.envOr("TG_POC", false)) POC.skip(true);
    }

    /// Lean PosM mint (no post-checks; mintChecked's inlined checks hit stack-too-deep under viaIR).
    function mintLp(Market memory m, uint128 l) internal returns (uint256 id) {
        (uint256 a, uint256 b) = principal(m, l, true);
        id = posm.nextTokenId();
        approvePosm(lp);
        executePosition(
            lp, mintPlan(m, l, uint128(a + a / 100 + 1), uint128(b + b / 100 + 1), lp), deadline()
        );
    }

    function aligned(int24 tick) internal pure returns (int24 b) {
        b = tick / 60 * 60;
        if (tick < 0 && tick % 60 != 0) b -= 60;
    }

    /// Narrow LP range around the current tick (+/- `width` ticks, aligned to spacing 60).
    function narrow(Market memory m, int24 width) internal view returns (Market memory) {
        (, int24 tick,,) = reader.getSlot0(m.id);
        m.lower = aligned(tick) - width;
        m.upper = aligned(tick) + width;
        return m;
    }

    /// Sell `amountIn` WETH exact-in with SETTLE_ALL (pays only the real debt, so a partial fill
    /// that stops at the router's price limit settles cleanly).
    function sellWethToLimit(Market memory m, address who, uint256 amountIn) internal {
        (ERC20 tin,) = tokens(m, true);
        approveRouter(who, tin, amountIn, deadline());
        (bytes memory cmds, bytes[] memory inputs) = planExactIn(m, true, amountIn, 0, false);
        vm.prank(who);
        router.execute(cmds, inputs, deadline());
    }

    function assertAtSellLimit(Market memory m) internal view {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        // selling WETH lowers canonical P: WETH=c0 -> zeroForOne -> MIN+1; WETH=c1 -> MAX-1
        if (m.wethIs0) eq(sp, uint256(TickMath.MIN_SQRT_PRICE) + 1, "sqrtP at MIN+1");
        else eq(sp, uint256(TickMath.MAX_SQRT_PRICE) - 1, "sqrtP at MAX-1");
    }

    /// Exact-in swap through UniversalRouter (SETTLE_ALL), returns the executed LP fee.
    function swapIn(Market memory m, address who, bool wethIn, uint256 amountIn)
        internal
        returns (uint24 fee)
    {
        (ERC20 tin,) = tokens(m, wethIn);
        approveRouter(who, tin, amountIn, deadline());
        (bytes memory cmds, bytes[] memory inputs) = planExactIn(m, wethIn, amountIn, 0, false);
        vm.recordLogs();
        vm.prank(who);
        router.execute(cmds, inputs, deadline());
        (fee,,) = swapEvent(m);
    }

    /// Evidence only (state rolled back): does the toward-oracle buy execute right now? Logs 1/0
    /// and, on failure, the inner hook revert selector (0x3dfea902 = PriceDomainUnsupported).
    function probeRecovery(Market memory m, string memory what) internal {
        uint256 snap = POC.snapshotState();
        fund(other, 0, 1_000_000e6);
        (ERC20 tin,) = tokens(m, false);
        approveRouter(other, tin, 1_000e6, deadline());
        (bytes memory cmds, bytes[] memory inputs) = planExactIn(m, false, 1_000e6, 0, false);
        vm.prank(other);
        (bool ok, bytes memory ret) = address(router)
            .call(
                abi.encodeWithSignature("execute(bytes,bytes[],uint256)", cmds, inputs, deadline())
            );
        check(POC.revertToState(snap), "revertToState");
        emit log_named_int(
            string.concat(what, ": probe recovery buy ok"), ok ? int256(1) : int256(0)
        );
        if (!ok && ret.length >= 4 + 32 * 4 + 4) {
            // WrappedError(address,bytes4,bytes reason,bytes) -> first 4 bytes of `reason`
            uint256 off;
            assembly { off := mload(add(ret, 100)) } // 4 + 3 words: offset of `reason`
            bytes4 inner;
            assembly { inner := mload(add(add(ret, 36), add(off, 32))) }
            emit log_named_int(
                string.concat(what, ": probe inner selector"), int256(uint256(uint32(inner)))
            );
        }
    }

    /// Intended post-fix behaviour once the spot sits BELOW the domain after a WETH sell:
    /// selling more WETH (worsening) is blocked, buying WETH (toward the oracle) executes at the
    /// top tier and brings the spot back into the LP range.
    function assertRecoverableFromBelow(Market memory m, uint256 o18, string memory what) internal {
        probeRecovery(m, what);
        expectSwapRevert(
            m,
            true,
            true,
            1e15,
            abi.encodeWithSelector(LiqSentryHook.WorseningSwapBlocked.selector, P18_BELOW, o18),
            string.concat(what, ": worsening sell blocked")
        );
        fund(other, 0, 1_000_000e6);
        uint24 fee = swapIn(m, other, false, 1_000e6);
        eq(fee, 6000, string.concat(what, ": recovery buy executes at 60 bps"));
        (, int24 tick,,) = reader.getSlot0(m.id);
        check(tick >= m.lower && tick <= m.upper, string.concat(what, ": spot back in LP range"));
    }
}
