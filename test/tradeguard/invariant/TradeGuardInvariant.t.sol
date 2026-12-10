// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardLPFixture} from "../helpers/TradeGuardLPFixture.sol";
import {TradeGuardHandler} from "./TradeGuardHandler.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// P4-04 stateful invariants over ONE hooked pool (official PoolManager + PositionManager +
/// UniversalRouter + Permit2). A wide LP backstop (+/-60000 ticks) keeps every swap fillable.
///   (a) every executed fee (PoolManager Swap event) is 10/30/60 bps AND equals the ghost model
///       (p4-13 F-02: improving swaps pay 10 bps at any deviation);
///   (b) the hook never holds tokens or ETH;
///   (c) while the ghost oracle round is invalid, no swap on the hooked pool succeeds;
///   (d) a reverted swap changes no balance or pool state, and reverts with the modeled reason;
///   (e) LP exits (decrease + collect) never fail, including while the oracle is invalid.
/// p4-09: the handler can push the spot out of the bounded domain (TH-025); (a), (c), (d) then
/// also cover the saturated policy (model in TradeGuardHandler.predictOutside).
///   (f) p4-13: an exact-out swap bucketed as "unfillable" (V4ExactOutputUnfilled) is one the REAL
///       hook allows at the modeled fee — the bucket never hides a guard or oracle block.
interface TGAggregateVm {
    function setEnv(string calldata name, string calldata value) external;
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function toString(uint256 value) external pure returns (string memory);
}

abstract contract TradeGuardInvariantBase is TradeGuardLPFixture {
    TGAggregateVm private constant agg =
        TGAggregateVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    struct FuzzSelector {
        address addr;
        bytes4[] selectors;
    }

    TradeGuardHandler internal h;

    function wethIs0() internal pure virtual returns (bool);

    function aligned(int24 tick) private pure returns (int24 b) {
        b = tick / 60 * 60;
        if (tick < 0 && tick % 60 != 0) b -= 60;
    }

    function setUp() public override {
        super.setUp();
        Market memory m = hooked(wethIs0());
        (, int24 tick,,) = reader.getSlot0(m.id);
        m.lower = aligned(tick) - 60000;
        m.upper = aligned(tick) + 60000;
        uint256 id = mintChecked(m, lp, lp, 1.5e16);
        uint256 o = poolP18(m);
        setOracle18(m.wethIs0, o);
        TradeGuardHandler.Env memory env = TradeGuardHandler.Env({
            manager: IPoolManager(address(manager)),
            router: router,
            permit2: IPermit2(address(permit2)),
            posm: posm,
            hook: hookFor(m.wethIs0),
            oracle: oracleFor(m.wethIs0),
            updater: oracleUpdater,
            key: m.key,
            wethIs0: m.wethIs0,
            weth: ERC20(address(weth)),
            usdc: ERC20(address(m.usdc)),
            trader: other,
            lp: lp,
            lpId: id,
            maxAge: MAX_AGE,
            maxDev: MAX_DEV
        });
        h = new TradeGuardHandler(env, int256(o), 18, block.timestamp);
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(h);
    }

    function targetSelectors() public view returns (FuzzSelector[] memory t) {
        bytes4[] memory s = new bytes4[](9);
        s[0] = h.swap.selector;
        s[1] = h.swap.selector; // swaps weighted x3
        s[2] = h.swap.selector;
        s[3] = h.setOracle.selector;
        s[4] = h.breakOracle.selector;
        s[5] = h.warp.selector;
        s[6] = h.lpExit.selector;
        s[7] = h.pushToLimit.selector; // p4-09: TH-025 out-of-domain spot
        s[8] = h.swapUnfillable.selector; // p4-13: exact-out that can never be filled
        t = new FuzzSelector[](1);
        t[0] = FuzzSelector(address(h), s);
    }

    // ------------------------------------------------ coverage gate (pattern of P3-01R R1)
    // Each run starts from setUp, so counters are aggregated across runs through env vars. Once
    // COVERAGE_GATE_RUNS runs are aggregated, every outcome class must have occurred at least
    // once in handler calls; otherwise the campaign proves nothing about that class and fails.
    uint256 internal constant COVERAGE_GATE_RUNS = 32;
    uint256 private constant NC = 12;

    function counters() internal view returns (string[NC] memory n, uint256[NC] memory v) {
        n = [
            "swap ok",
            "swap blocked by guard (WorseningSwapBlocked)",
            "swap blocked by invalid oracle",
            "executed fee 10 bps",
            "executed fee 30 bps",
            "improving swap ok beyond M / saturated at 10 bps (F-02)",
            "swap attempted while oracle invalid",
            "LP exit",
            "LP exit while oracle invalid",
            "pushed out of domain (TH-025)",
            "swap ok while out of domain (saturated, toward oracle)",
            "exact-out unfillable (real hook verified: allowed)"
        ];
        v = [
            h.swapsOk(),
            h.swapsGuardBlocked(),
            h.swapsOracleBlocked(),
            h.fee10(),
            h.fee30(),
            h.improvingOutsideMOk(),
            h.swapsWhileOracleInvalid(),
            h.lpExits(),
            h.lpExitsWhileOracleInvalid(),
            h.pushesToLimit(),
            h.swapsOkOutsideDomain(),
            h.swapsUnfillable()
        ];
    }

    function afterInvariant() public {
        string memory pre = wethIs0() ? "TG_COV_W0_" : "TG_COV_W1_";
        (string[NC] memory n, uint256[NC] memory v) = counters();
        uint256 runs = agg.envOr(string.concat(pre, "RUNS"), uint256(0)) + 1;
        agg.setEnv(string.concat(pre, "RUNS"), agg.toString(runs));
        bool gate = runs == COVERAGE_GATE_RUNS;
        for (uint256 i; i < NC; ++i) {
            string memory key = string.concat(pre, agg.toString(i));
            uint256 total = agg.envOr(key, uint256(0)) + v[i];
            agg.setEnv(key, agg.toString(total));
            if (gate) {
                emit log_named_uint(n[i], total);
                if (total == 0) revert CheckFailed(string.concat("coverage gate: ", n[i]));
            }
        }
    }

    function invariant_a_executedFeeIsATierAndMatchesModel() public view {
        eq(h.feeOutsideTiers(), 0, "(a) executed fee outside {1000,3000,6000} or missing event");
        eq(h.feeModelMismatch(), 0, "(a) executed fee != ghost-model tier");
        eq(h.successWhenModelBlocked(), 0, "guard let a modeled-worsening swap through");
    }

    function invariant_b_hookHoldsNoTokens() public view {
        address hk = address(hookFor(wethIs0()));
        eq(weth.balanceOf(hk), 0, "(b) WETH");
        eq(market(wethIs0()).usdc.balanceOf(hk), 0, "(b) MockUSDC");
        eq(hk.balance, 0, "(b) ETH");
    }

    function invariant_c_invalidOracleBlocksEverySwap() public view {
        eq(h.successWhileOracleInvalid(), 0, "(c) swap succeeded with an invalid oracle");
    }

    function invariant_d_revertedSwapIsAtomicWithModeledReason() public view {
        eq(h.revertChangedState(), 0, "(d) reverted swap changed state");
        eq(h.revertModelMismatch(), 0, "(d) revert reason != model");
    }

    function invariant_f_unfillableNeverHidesAHookBlock() public view {
        eq(h.unfillableHookBlocked(), 0, "(f) 'unfillable' swap is one the real hook blocks");
        eq(h.unfillableHookFeeMismatch(), 0, "(f) 'unfillable' swap: real hook fee != model");
    }

    function invariant_e_lpExitNeverBlocked() public view {
        eq(h.lpExitFailed(), 0, "(e) LP exit failed");
    }
}

contract TradeGuardInvariantWethIs0Test is TradeGuardInvariantBase {
    function wethIs0() internal pure override returns (bool) {
        return true;
    }
}

contract TradeGuardInvariantWethIs1Test is TradeGuardInvariantBase {
    function wethIs0() internal pure override returns (bool) {
        return false;
    }
}
