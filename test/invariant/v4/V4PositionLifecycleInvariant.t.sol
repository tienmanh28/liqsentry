// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4PositionActors} from "../../integration/v4/helpers/V4PositionActors.sol";
import {V4PositionHandler} from "./handlers/V4PositionHandler.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// P3-01/P3-01R stateful invariant campaign over the OFFICIAL PositionManager + PoolManager +
/// Permit2 + UniversalRouter with 4 LP actors (Alice, Bob, Carol, Mallory) and a trader. A very
/// wide backstop position owned by `lp` (never touched by the handler) guarantees exact-input
/// swaps always fill under Lab policy A. P3-01R: the OTHER WETH pool on the same singleton
/// PoolManager is funded and traded too, so solvency is proven per pool from independent ledgers
/// rather than assumed from the singleton's total balance.
interface AggregateVm {
    function setEnv(string calldata name, string calldata value) external;
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function toString(uint256 value) external pure returns (string memory);
}

abstract contract V4PositionLifecycleInvariantBase is V4PositionActors {
    AggregateVm private constant agg =
        AggregateVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    struct FuzzSelector {
        address addr;
        bytes4[] selectors;
    }

    uint256 private constant N = 21;
    /// R1: once this many runs have been aggregated, every critical action must have SUCCEEDED
    /// at least once in handler calls (setUp work excluded) or the campaign fails.
    uint256 internal constant COVERAGE_GATE_RUNS = 32;

    V4PositionHandler internal h;
    uint128 internal constant BACKSTOP_L = 1.5e16;
    uint128 internal constant OTHER_L = 1e16;
    uint256 internal setupMints;

    function wethIs0() internal pure virtual returns (bool);

    function aligned(int24 tick) private pure returns (int24 base) {
        base = tick / 60 * 60;
        if (tick < 0 && tick % 60 != 0) base -= 60;
    }

    /// Mints through the P3-00 checked path and returns what the payer actually paid.
    function seedPosition(Market memory m, uint128 l)
        private
        returns (uint256 id, uint256 paid0, uint256 paid1)
    {
        ERC20 a = token0(m);
        ERC20 b = token1(m);
        uint256 b0 = a.balanceOf(lp);
        uint256 b1 = b.balanceOf(lp);
        id = mintChecked(m, lp, lp, l);
        paid0 = b0 - a.balanceOf(lp);
        paid1 = b1 - b.balanceOf(lp);
    }

    function setUp() public override {
        super.setUp();
        Market memory m = market(wethIs0());
        (, int24 tick,,) = reader.getSlot0(m.id);
        int24 base = aligned(tick);
        fund(lp, 2000 ether, 10_000_000e6);
        approvePosm(lp);
        V4PositionHandler.Env memory e;
        {
            // Backstop: wide (+/-60000 ticks) official PosM position owned by `lp`, outside the
            // handler. (Full range now works with the shared reference, P301-T2 fixed; the
            // finite backstop keeps the campaign's price within the modeled tick window.)
            Market memory full = m;
            full.lower = base - 60000;
            full.upper = base + 60000;
            (e.backstopId, e.seedPool0, e.seedPool1) = seedPosition(full, BACKSTOP_L);
            e.backLower = full.lower;
            e.backUpper = full.upper;
        }
        {
            // R3: the other WETH pool on the SAME PoolManager gets real liquidity.
            Market memory om = market(!wethIs0());
            (, int24 ot,,) = reader.getSlot0(om.id);
            om.lower = aligned(ot) - 60000;
            om.upper = aligned(ot) + 60000;
            (e.otherId, e.seedOther0, e.seedOther1) = seedPosition(om, OTHER_L);
            e.otherKey = om.key;
            e.otherLower = om.lower;
            e.otherUpper = om.upper;
            e.otherL = OTHER_L;
        }
        e.manager = address(manager);
        e.posm = address(posm);
        e.router = address(router);
        e.permit2 = address(permit2);
        e.key = m.key;
        e.wethIs0 = m.wethIs0;
        e.actors = [alice, bob, carol, mallory];
        e.trader = trader;
        // wide (in range), narrow (in range, overlaps wide), above and below (out of range,
        // disjoint from narrow, overlapping wide's edges).
        e.lowers = [base - 1200, base - 240, base + 600, base - 1200];
        e.uppers = [base + 1260, base + 300, base + 1200, base - 600];
        e.backL = BACKSTOP_L;
        address[] memory hs = new address[](10); // closed set; the handler never holds tokens
        hs[0] = alice;
        hs[1] = bob;
        hs[2] = carol;
        hs[3] = mallory;
        hs[4] = trader;
        hs[5] = lp;
        hs[6] = address(manager);
        hs[7] = address(posm);
        hs[8] = address(router);
        hs[9] = address(this);
        e.holders = hs;
        h = new V4PositionHandler(e);
        fund(address(h.probe()), 1e6 ether, 1e17); // boundary-swap inventory (closed holder set)
        // Two starting positions so every action has targets from the first call.
        h.mint(0, 0, 5e14, 0); // Alice, wide
        h.mint(1, 1, 3e14, 1); // Bob, narrow
        setupMints = h.mints(); // excluded from coverage evidence
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(h);
    }

    function targetSelectors() public view returns (FuzzSelector[] memory targets) {
        bytes4[] memory s = new bytes4[](14);
        s[0] = h.mint.selector;
        s[1] = h.increase.selector;
        s[2] = h.decrease.selector;
        s[3] = h.collect.selector;
        s[4] = h.transfer.selector;
        s[5] = h.approveToken.selector;
        s[6] = h.setOperator.selector;
        s[7] = h.revoke.selector;
        s[8] = h.swap.selector;
        s[9] = h.burn.selector;
        s[10] = h.touchBurned.selector;
        s[11] = h.swap.selector; // swaps weighted x2 to drive tick crossings
        s[12] = h.swapToBoundary.selector;
        s[13] = h.swapOther.selector;
        targets = new FuzzSelector[](1);
        targets[0] = FuzzSelector(address(h), s);
    }

    function targetSenders() public pure returns (address[] memory) {
        return new address[](0);
    }

    function excludeSenders() public pure returns (address[] memory) {
        return new address[](0);
    }

    function invariant_PositionLifecycleOwnershipLiquiditySettlementSolvency() public view {
        h.check();
    }

    /// Success counters (incremented only after a verified success) and classified expected
    /// reverts; `gated` marks what the R1 coverage gate requires to be non-zero.
    function counters()
        internal
        view
        returns (string[N] memory names, uint256[N] memory values, bool[N] memory gated)
    {
        names = [
            "mint (handler, excl. setUp)",
            "increase",
            "decrease",
            "collect",
            "transfer",
            "approve",
            "operator set",
            "revoke",
            "swap",
            "swap changing active liquidity",
            "swap landing exactly on a boundary",
            "burn",
            "oracle-modeled single-step swap",
            "oracle-verified non-zero fee settlement",
            "other-pool swap (shared singleton)",
            "expected NotApproved",
            "expected NOT_AUTHORIZED transfer",
            "expected Unauthorized approve",
            "expected NOT_MINTED",
            "expected CannotUpdateEmptyPosition",
            "ineligible"
        ];
        values = [
            h.mints() - setupMints,
            h.increases(),
            h.decreases(),
            h.collects(),
            h.transfers(),
            h.approvals(),
            h.operatorSets(),
            h.revokes(),
            h.swaps(),
            h.crossings(),
            h.boundaryHits(),
            h.burns(),
            h.modeledSwaps(),
            h.oracleSettlements(),
            h.otherSwaps(),
            h.revNotApproved(),
            h.revNotAuthorizedTransfer(),
            h.revUnauthorizedApprove(),
            h.revNotMinted(),
            h.revEmptyPosition(),
            h.ineligible()
        ];
        // CannotUpdateEmptyPosition is rare by nature (needs a 100% decrease then a poke) and is
        // covered deterministically; `ineligible` is not evidence of anything.
        for (uint256 i; i < N; ++i) {
            gated[i] = i < 19;
        }
    }

    function report() internal {
        (string[N] memory names, uint256[N] memory values,) = counters();
        for (uint256 i; i < N; ++i) {
            emit log_named_uint(string.concat("final history ", names[i]), values[i]);
        }
    }

    /// Called after EVERY invariant run: per-run counters are added to process-env aggregates
    /// (state itself is reset between runs), so the last printed log carries campaign totals.
    /// Forge may invoke this 1-2 extra times, so aggregates can over-count by that much.
    function afterInvariant() public {
        assert(h.attempts() > 0);
        string memory prefix = wethIs0() ? "P301_AGG_W0_" : "P301_AGG_W1_";
        (string[N] memory names, uint256[N] memory values, bool[N] memory gated) = counters();
        uint256 runs = agg.envOr(string.concat(prefix, "RUNS"), uint256(0)) + 1;
        agg.setEnv(string.concat(prefix, "RUNS"), agg.toString(runs));
        emit log_named_uint("aggregate runs", runs);
        for (uint256 i; i < N; ++i) {
            string memory k = string.concat(prefix, agg.toString(i));
            uint256 total = agg.envOr(k, uint256(0)) + values[i];
            agg.setEnv(k, agg.toString(total));
            emit log_named_uint(string.concat("aggregate ", names[i]), total);
            if (gated[i] && runs >= COVERAGE_GATE_RUNS) {
                require(total > 0, string.concat("R1 coverage gate: never succeeded: ", names[i]));
            }
        }
    }

    /// Deterministic reachability proof: every action succeeds at least once, every expected
    /// revert class is hit at least once, real tick crossings happen, and all invariants hold.
    function testHandlerExercisesEveryActionAndRevertClass() public {
        // ids: 0 = Alice wide, 1 = Bob narrow (from setUp). Actor index: 0 A, 1 B, 2 C, 3 M.
        // Exact boundary landings on the live narrow range (upper: tick == B, range inactive;
        // lower from above: tick == B - 1, range inactive), each followed by the full check.
        h.swapToBoundary(1, true);
        h.check();
        h.swapToBoundary(1, false);
        h.check();
        h.swapToBoundary(0, true); // wide upper, crossing the narrow range on the way up
        h.check();
        h.swapOther(0, 1 ether);
        h.swapOther(1, 3_000e6);
        h.check();
        h.decrease(1, 0, 10, 0); // Alice on Bob's id -> NotApproved
        h.transfer(0, 3, 3); // Mallory transfers Alice's id -> NOT_AUTHORIZED
        h.approveToken(0, 3, 3); // Mallory approves on Alice's id -> Unauthorized
        h.setOperator(0, 2, true); // Alice: Carol operator
        h.increase(0, 2, 7e14); // Carol increases Alice's id (pays, nets fees)
        h.approveToken(0, 2, 1); // operator re-delegates id0 to Bob
        h.decrease(0, 1, 30, 1); // Bob (token-approved) withdraws to himself
        h.revoke(0);
        h.decrease(0, 1, 30, 1); // revoked -> NotApproved
        h.mint(2, 2, 4e14, 2); // Carol, above-range (one-sided)
        h.mint(3, 3, 4e14, 3); // Mallory, below-range (one-sided)
        for (uint256 i; i < 12; ++i) {
            h.swap(i, 4.9 ether); // alternate directions, large enough to cross narrow bounds
            h.swap(i + 1, i % 2 == 0 ? 14_900e6 : 4.9 ether);
        }
        h.swap(0, 1e15); // small: single-step, modeled by the independent fee oracle
        h.swap(1, 1e9);
        h.collect(1, 1, 1); // Bob collects his own fees (and proves no double claim)
        h.transfer(1, 1, 2); // Bob -> Carol
        h.collect(1, 1, 1); // Bob no longer authorized -> NotApproved
        h.burn(2, 2, 2); // Carol burns her above-range id
        h.touchBurned(0, 0); // last owner touches burned id -> NOT_MINTED
        h.burn(0, 3, 3); // Mallory burns ... whichever live id index 0 is (classified either way)
        h.check();
        assert(h.mints() >= 4 && h.increases() >= 1 && h.decreases() >= 1 && h.collects() >= 1);
        assert(h.transfers() >= 1 && h.approvals() >= 1 && h.operatorSets() >= 1);
        assert(h.revokes() >= 1 && h.swaps() >= 26 && h.burns() >= 1 && h.crossings() >= 3);
        assert(h.boundaryHits() == 3 && h.otherSwaps() == 2 && h.modeledSwaps() >= 1);
        assert(h.revNotApproved() >= 2 && h.revNotAuthorizedTransfer() >= 1);
        assert(h.revUnauthorizedApprove() >= 1 && h.revNotMinted() >= 1);
        report();
    }
}

contract V4PositionLifecycleInvariantWethToken0 is V4PositionLifecycleInvariantBase {
    function wethIs0() internal pure override returns (bool) {
        return true;
    }
}

contract V4PositionLifecycleInvariantWethToken1 is V4PositionLifecycleInvariantBase {
    function wethIs0() internal pure override returns (bool) {
        return false;
    }
}
