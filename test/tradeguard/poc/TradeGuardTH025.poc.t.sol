// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TradeGuardTH025Base} from "./TradeGuardTH025Base.sol";

/// P4-08 PoC (a): empty pool. Between initialize and the first mint anyone pushes the spot to the
/// router's limit for 1 wei and 0 tokens. Skipped unless TG_POC=true (see TradeGuardTH025Base).
contract TradeGuardTH025EmptyPoolPoC is TradeGuardTH025Base {
    function test_PoC_TH025_emptyPool_oneWeiPush_thenRecoverable_wethIs0() public {
        pocOnly();
        _case(true);
    }

    function test_PoC_TH025_emptyPool_oneWeiPush_thenRecoverable_wethIs1() public {
        pocOnly();
        _case(false);
    }

    function _case(bool w0) private {
        Market memory m = hooked(w0);
        eq(reader.getLiquidity(m.id), 0, "pool empty after initialize");
        uint256 o = poolP18(m);
        setOracle18(m.wethIs0, o);
        fund(stranger, 1 ether, 0);
        uint256 w = weth.balanceOf(stranger);
        sellWethToLimit(m, stranger, 1);
        eq(weth.balanceOf(stranger), w, "push cost 0 WETH");
        assertAtSellLimit(m);
        mintLp(m, LIQ); // LP arrives after the push
        assertRecoverableFromBelow(m, o, w0 ? "empty w0" : "empty w1");
    }
}

/// P4-08 PoC (a'): the last LP exits (never blocked, by design) and the pool is empty again.
contract TradeGuardTH025LastLpPoC is TradeGuardTH025Base {
    function test_PoC_TH025_lastLpExit_oneWeiPush_thenRecoverable_wethIs0() public {
        pocOnly();
        _case(true);
    }

    function test_PoC_TH025_lastLpExit_oneWeiPush_thenRecoverable_wethIs1() public {
        pocOnly();
        _case(false);
    }

    function _case(bool w0) private {
        Market memory m = hooked(w0);
        uint256 id = mintLp(m, LIQ);
        uint256 o = poolP18(m);
        setOracle18(m.wethIs0, o);
        executePosition(lp, burnPlan(m, id, 0, 0, lp), deadline());
        eq(reader.getLiquidity(m.id), 0, "no active liquidity left");
        sellWethToLimit(m, stranger, 1);
        assertAtSellLimit(m);
        mintLp(m, LIQ);
        assertRecoverableFromBelow(m, o, w0 ? "lastLp w0" : "lastLp w1");
    }
}

/// P4-08 PoC (b) NEW hypothesis: the pool HAS liquidity, concentrated in a narrow range (+/-600
/// ticks). One large sell crosses the whole range; with no liquidity beyond it the swap runs to the
/// router's MIN+1/MAX-1 limit. Hypothesis: afterwards every swap reverts (both token orders).
contract TradeGuardTH025NarrowRangePoC is TradeGuardTH025Base {
    function test_PoC_TH025_narrowRange_largeSellCrossesRange_thenRecoverable_wethIs0() public {
        pocOnly();
        _case(true);
    }

    function test_PoC_TH025_narrowRange_largeSellCrossesRange_thenRecoverable_wethIs1() public {
        pocOnly();
        _case(false);
    }

    function _case(bool w0) private {
        Market memory m = narrow(hooked(w0), 600);
        mintLp(m, LIQ);
        uint256 o = poolP18(m);
        setOracle18(m.wethIs0, o);
        fund(stranger, 1_000 ether, 0);
        uint256 w = weth.balanceOf(stranger);
        sellWethToLimit(m, stranger, 1_000 ether);
        emit log_named_int(
            w0 ? "narrow.w0.wethSpent" : "narrow.w1.wethSpent", int256(w - weth.balanceOf(stranger))
        );
        assertAtSellLimit(m);
        assertRecoverableFromBelow(m, o, w0 ? "narrow w0" : "narrow w1");
    }
}

/// P4-08 PoC (c): attacker IS the only LP. Mint narrow, sell through the own range to the limit,
/// burn. Net cost measured at the oracle price (fees are paid to the attacker's own position).
contract TradeGuardTH025AttackerIsLpPoC is TradeGuardTH025Base {
    function test_PoC_TH025_attackerIsSoleLp_nearZeroCost_thenRecoverable_wethIs0() public {
        pocOnly();
        _case(true);
    }

    function test_PoC_TH025_attackerIsSoleLp_nearZeroCost_thenRecoverable_wethIs1() public {
        pocOnly();
        _case(false);
    }

    function _value(Market memory m, uint256 o) private view returns (uint256) {
        return m.usdc.balanceOf(lp) + weth.balanceOf(lp) * o / 1e30;
    }

    function _case(bool w0) private {
        Market memory m = narrow(hooked(w0), 600);
        uint256 o = poolP18(m);
        setOracle18(m.wethIs0, o);
        uint256 v0 = _value(m, o);
        uint256 id = mintLp(m, LIQ);
        sellWethToLimit(m, lp, 1_000 ether);
        assertAtSellLimit(m);
        executePosition(lp, burnPlan(m, id, 0, 0, lp), deadline());
        uint256 v1 = _value(m, o);
        int256 cost = int256(v0) - int256(v1);
        emit log_named_int(
            w0 ? "attackerLp.w0.costAtOracle(raw6)" : "attackerLp.w1.costAtOracle(raw6)", cost
        );
        check(cost <= 1e6, "attacker-LP cost <= 1 MockUSDC");
        mintLp(m, LIQ); // an honest LP re-enters the same range
        assertRecoverableFromBelow(m, o, w0 ? "attackerLp w0" : "attackerLp w1");
    }
}
