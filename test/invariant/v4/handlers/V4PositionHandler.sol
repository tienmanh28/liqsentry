// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IERC721Permit_v4} from "@uniswap/v4-periphery/src/interfaces/IERC721Permit_v4.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {PositionInfo} from "@uniswap/v4-periphery/src/libraries/PositionInfoLibrary.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {V4SettlementProbe} from "../../../integration/v4/helpers/V4SettlementProbe.sol";
import {V4ReferenceMath as RM} from "../../../integration/v4/helpers/V4ReferenceMath.sol";

interface HandlerVm {
    function prank(address sender) external;
}

/// @dev P3-01/P3-01R stateful handler over the OFFICIAL PositionManager/PoolManager/Permit2/Router.
///
/// Ghost model (updated ONLY after a verified success; expected outcomes come from it, never from
/// the contract under test): owner, token approval, operator flags, liquidity, range, live/burned
/// ids, next id, and (P3-01R) per-pool token ledgers and per-position independent fee growth.
///
/// Evidence classes, kept distinct on purpose:
///  - independent model: ownership/approval/operator/L/active-L sums; principal (V4ReferenceMath);
///    swap fees and fee growth for single-step swaps (V4ReferenceMath, pinned SwapMath semantics,
///    inputs = swap amount, ghost L, observed prices); per-pool token ledgers built from
///    counterparty balance deltas (never from PoolManager balances).
///  - official read-back: feesOf() (core fee growth) — used for payout checks of positions whose
///    independent fee ghost was invalidated by a multi-step swap.
///  - conservation: PoolManager balance == sum of both pools' ledgers (exact); closed holder set.
///  - harness sanity only: the snapshot equality after an expected revert (EVM rollback already
///    guarantees it for a reverted top-level call; it guards against handler-side mistakes).
///
/// Every expected revert must match its exact reason; anything else reverts the handler, which
/// fails the campaign (fail_on_revert = true).
contract V4PositionHandler {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    using TransientStateLibrary for IPoolManager;

    HandlerVm private constant vm =
        HandlerVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint24 private constant FEE_PIPS = 3000;
    int24 private constant WORD_TICKS = 256 * 60; // one tick-bitmap word at spacing 60

    struct Env {
        address manager;
        address posm;
        address router;
        address permit2;
        PoolKey key;
        bool wethIs0;
        address[4] actors;
        address trader;
        int24[4] lowers;
        int24[4] uppers;
        uint256 backstopId;
        int24 backLower;
        int24 backUpper;
        uint128 backL;
        address[] holders;
        // P3-01R: second pool on the same singleton PoolManager (shares WETH), and the token
        // amounts paid into each pool during setUp (backstop / other-pool position).
        PoolKey otherKey;
        uint256 otherId;
        int24 otherLower;
        int24 otherUpper;
        uint128 otherL;
        uint256 seedPool0;
        uint256 seedPool1;
        uint256 seedOther0;
        uint256 seedOther1;
    }

    IPoolManager public immutable manager;
    PositionManager public immutable posm;
    UniversalRouter public immutable router;
    IPermit2 public immutable permit2;
    PoolKey internal key;
    PoolId internal pid;
    bool internal wethIs0;
    ERC20 internal t0;
    ERC20 internal t1;
    address[4] public actors;
    address public trader;
    int24[4] internal lowers;
    int24[4] internal uppers;
    uint256 public backstopId;
    int24 internal backLower;
    int24 internal backUpper;
    uint128 internal backL;
    address[] internal holders;
    /// Test-only swapper for exact price-limit swaps (the router has no sqrtPriceLimit). It is
    /// deployed and owned by this handler and pays from its own funded inventory.
    V4SettlementProbe public immutable probe;

    PoolKey internal otherKey;
    PoolId internal otherPid;
    uint256 internal otherId;
    int24 internal otherLower;
    int24 internal otherUpper;
    uint128 internal otherL;

    // ---- ghost model
    uint256[] public allIds;
    uint256[] public liveIds;
    uint256[] public burnedIds;
    mapping(uint256 => bool) public live;
    mapping(uint256 => address) public gOwner;
    mapping(uint256 => address) public gApproved;
    mapping(uint256 => uint128) public gL;
    mapping(uint256 => uint8) public gRange;
    mapping(address => mapping(address => bool)) public gOperator;
    uint256 public gNextId;
    // R3: net tokens each pool holds in the singleton, from counterparty deltas (signed).
    mapping(address => int256) public poolLedger;
    mapping(address => int256) public otherLedger;
    address[] internal ledgerTokens;
    // R4: independent fee growth accumulated per position since its last fee settlement, and
    // whether it is still exact (cleared by any multi-step swap whose path touches the range).
    mapping(uint256 => uint256) public gCum0;
    mapping(uint256 => uint256) public gCum1;
    mapping(uint256 => bool) public gExact;

    // ---- counters (successes only, classified expected reverts, eligibility skips)
    uint256 public mints;
    uint256 public increases;
    uint256 public decreases;
    uint256 public collects;
    uint256 public transfers;
    uint256 public approvals;
    uint256 public operatorSets;
    uint256 public revokes;
    uint256 public swaps;
    uint256 public burns;
    uint256 public crossings;
    uint256 public boundaryHits;
    uint256 public modeledSwaps;
    uint256 public oracleSettlements;
    uint256 public otherSwaps;
    uint256 public revNotApproved;
    uint256 public revNotAuthorizedTransfer;
    uint256 public revUnauthorizedApprove;
    uint256 public revNotMinted;
    uint256 public revEmptyPosition;
    uint256 public ineligible;
    uint256 public attempts;
    uint256 public ops;
    uint256 public otherOps;

    error Violation(string what);
    error UnexpectedRevert(string what, bytes reason, bytes expected);

    constructor(Env memory e) {
        manager = IPoolManager(e.manager);
        posm = PositionManager(payable(e.posm));
        router = UniversalRouter(payable(e.router));
        permit2 = IPermit2(e.permit2);
        key = e.key;
        pid = e.key.toId();
        wethIs0 = e.wethIs0;
        t0 = ERC20(Currency.unwrap(e.key.currency0));
        t1 = ERC20(Currency.unwrap(e.key.currency1));
        actors = e.actors;
        trader = e.trader;
        lowers = e.lowers;
        uppers = e.uppers;
        backstopId = e.backstopId;
        backLower = e.backLower;
        backUpper = e.backUpper;
        backL = e.backL;
        holders = e.holders;
        probe = new V4SettlementProbe(IPoolManager(e.manager));
        holders.push(address(probe));
        gNextId = posm.nextTokenId();
        otherKey = e.otherKey;
        otherPid = e.otherKey.toId();
        otherId = e.otherId;
        otherLower = e.otherLower;
        otherUpper = e.otherUpper;
        otherL = e.otherL;
        poolLedger[address(t0)] = SafeCast.toInt256(e.seedPool0);
        poolLedger[address(t1)] = SafeCast.toInt256(e.seedPool1);
        otherLedger[Currency.unwrap(e.otherKey.currency0)] += SafeCast.toInt256(e.seedOther0);
        otherLedger[Currency.unwrap(e.otherKey.currency1)] += SafeCast.toInt256(e.seedOther1);
        address[4] memory ts = [
            address(t0),
            address(t1),
            Currency.unwrap(e.otherKey.currency0),
            Currency.unwrap(e.otherKey.currency1)
        ];
        for (uint256 i; i < 4; ++i) {
            bool seen;
            for (uint256 j; j < ledgerTokens.length; ++j) {
                if (ledgerTokens[j] == ts[i]) seen = true;
            }
            if (!seen) ledgerTokens.push(ts[i]);
        }
    }

    // ================================================================ helpers

    function need(bool ok, string memory what) internal pure {
        if (!ok) revert Violation(what);
    }

    function b1(uint256 x) internal pure returns (bytes1) {
        need(x <= type(uint8).max, "byte");
        // forge-lint: disable-next-line(unsafe-typecast)
        return bytes1(uint8(x)); // bounded above
    }

    function u48(uint256 x) internal pure returns (uint48) {
        need(x <= type(uint48).max, "u48");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint48(x); // bounded above
    }

    function i256(uint256 x) internal pure returns (int256) {
        return SafeCast.toInt256(x);
    }

    function authorized(address caller, uint256 id) internal view returns (bool) {
        address o = gOwner[id];
        return caller == o || gApproved[id] == caller || gOperator[o][caller];
    }

    function pickLive(uint256 seed) internal returns (uint256 id, bool ok) {
        if (liveIds.length == 0) {
            ineligible++;
            return (0, false);
        }
        return (liveIds[seed % liveIds.length], true);
    }

    function range(uint256 id) internal view returns (int24 lo, int24 up) {
        if (id == backstopId) return (backLower, backUpper);
        uint8 r = gRange[id];
        return (lowers[r], uppers[r]);
    }

    function sqrtAt(int24 t) internal pure returns (uint256) {
        return TickMath.getSqrtPriceAtTick(t);
    }

    function price() internal view returns (uint160 sp) {
        (sp,,,) = manager.getSlot0(pid);
    }

    /// Independent principal (shared V4ReferenceMath, deposit = ceil, withdrawal = floor).
    function principal(int24 lo, int24 up, uint128 l, bool roundUp)
        public
        view
        returns (uint256 a0, uint256 a1)
    {
        return RM.principal(l, price(), sqrtAt(lo), sqrtAt(up), roundUp);
    }

    /// Official read-back: floor((inside - last) * L / 2^128) from core fee growth.
    function feesOf(uint256 id) public view returns (uint256 f0, uint256 f1) {
        (int24 lo, int24 up) = range(id);
        (uint128 l, uint256 last0, uint256 last1) =
            manager.getPositionInfo(pid, address(posm), lo, up, bytes32(id));
        (uint256 g0, uint256 g1) = manager.getFeeGrowthInside(pid, lo, up);
        unchecked {
            f0 = FullMath.mulDiv(g0 - last0, l, RM.Q128);
            f1 = FullMath.mulDiv(g1 - last1, l, RM.Q128);
        }
    }

    /// R4 independent owed fees from the ghost growth accumulator.
    function oracleFees(uint256 id) public view returns (uint256 f0, uint256 f1) {
        f0 = RM.owed(gCum0[id], gL[id]);
        f1 = RM.owed(gCum1[id], gL[id]);
    }

    /// Before a fee settlement: if the independent ghost is exact, the official owed amount (which
    /// the payout check then pins to the tokens actually received) must equal it.
    function verifyOracle(uint256 id, uint256 f0, uint256 f1) internal {
        if (!gExact[id]) return;
        (uint256 o0, uint256 o1) = oracleFees(id);
        need(f0 == o0 && f1 == o1, "R4 owed fees != independent oracle");
        if (o0 + o1 > 0) oracleSettlements++;
    }

    function settleOracle(uint256 id) internal {
        gCum0[id] = 0;
        gCum1[id] = 0;
        gExact[id] = true;
    }

    function coreL(uint256 id) internal view returns (uint128 l) {
        (int24 lo, int24 up) = range(id);
        (l,,) = manager.getPositionInfo(pid, address(posm), lo, up, bytes32(id));
    }

    function settled() public view {
        need(manager.getNonzeroDeltaCount() == 0, "open currency delta");
        need(!manager.isUnlocked(), "manager left unlocked");
        need(posm.msgSender() == address(0), "PosM locker not cleared");
        need(t0.balanceOf(address(posm)) == 0 && t1.balanceOf(address(posm)) == 0, "PosM residue");
        need(
            t0.balanceOf(address(router)) == 0 && t1.balanceOf(address(router)) == 0,
            "router residue"
        );
    }

    function snapshot() public view returns (bytes32 h) {
        (uint160 sp, int24 tick,,) = manager.getSlot0(pid);
        (uint256 g0, uint256 g1) = manager.getFeeGrowthGlobals(pid);
        h = keccak256(abi.encode(sp, tick, manager.getLiquidity(pid), g0, g1, posm.nextTokenId()));
        for (uint256 i; i < holders.length; ++i) {
            h = keccak256(
                abi.encode(
                    h,
                    t0.balanceOf(holders[i]),
                    t1.balanceOf(holders[i]),
                    posm.balanceOf(holders[i])
                )
            );
        }
        for (uint256 i; i < liveIds.length; ++i) {
            uint256 id = liveIds[i];
            (int24 lo, int24 up) = range(id);
            (uint128 l, uint256 last0, uint256 last1) =
                manager.getPositionInfo(pid, address(posm), lo, up, bytes32(id));
            h = keccak256(abi.encode(h, posm.ownerOf(id), posm.getApproved(id), l, last0, last1));
        }
        for (uint256 i; i < 4; ++i) {
            for (uint256 j; j < 4; ++j) {
                h = keccak256(abi.encode(h, posm.isApprovedForAll(actors[i], actors[j])));
            }
        }
    }

    /// The call MUST revert with exactly `expected`. The snapshot comparison is a harness sanity
    /// check (a reverted top-level call is rolled back by the EVM), not atomicity evidence.
    function expectFailure(
        address caller,
        bytes memory data,
        bytes memory expected,
        string memory what
    ) internal {
        bytes32 before = snapshot();
        vm.prank(caller);
        (bool ok, bytes memory reason) = address(posm).call(data);
        if (ok) revert Violation(string.concat("unauthorized/invalid call succeeded: ", what));
        if (keccak256(reason) != keccak256(expected)) {
            revert UnexpectedRevert(what, reason, expected);
        }
        need(snapshot() == before, "failed call changed state");
        settled();
    }

    function modify(bytes memory actions, bytes[] memory params)
        internal
        view
        returns (bytes memory)
    {
        return abi.encodeCall(
            posm.modifyLiquidities, (abi.encode(actions, params), block.timestamp + 60)
        );
    }

    function takePairPlan(uint256 action, bytes memory p, address recipient)
        internal
        view
        returns (bytes memory)
    {
        bytes[] memory ps = new bytes[](2);
        ps[0] = p;
        ps[1] = abi.encode(key.currency0, key.currency1, recipient);
        return modify(abi.encodePacked(b1(action), b1(Actions.TAKE_PAIR)), ps);
    }

    function notApproved(address who) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(IPositionManager.NotApproved.selector, who);
    }

    function removeLive(uint256 id) internal {
        for (uint256 i; i < liveIds.length; ++i) {
            if (liveIds[i] == id) {
                liveIds[i] = liveIds[liveIds.length - 1];
                liveIds.pop();
                return;
            }
        }
        revert Violation("live id missing");
    }

    // ---------------------------------------------------------------- R4 swap-step model

    /// Every tick at which Pool.swap can end a step near the path: all configured range bounds
    /// (initialized or not — conservative), the backstop bounds, and tick-bitmap word edges
    /// (downward steps stop at k*WORD, upward steps at k*WORD - 60).
    function stepBoundaryStrictlyInside(uint256 pLo, uint256 pHi) internal view returns (bool) {
        for (uint256 i; i < 4; ++i) {
            if (strictlyInside(lowers[i], pLo, pHi) || strictlyInside(uppers[i], pLo, pHi)) {
                return true;
            }
        }
        if (strictlyInside(backLower, pLo, pHi) || strictlyInside(backUpper, pLo, pHi)) {
            return true;
        }
        int24 tLo = TickMath.getTickAtSqrtPrice(SafeCast.toUint160(pLo));
        int24 tHi = TickMath.getTickAtSqrtPrice(SafeCast.toUint160(pHi));
        int24 k = tLo / WORD_TICKS - 1;
        for (; k * WORD_TICKS - 60 <= tHi + WORD_TICKS; ++k) {
            if (strictlyInside(k * WORD_TICKS, pLo, pHi)) return true;
            if (strictlyInside(k * WORD_TICKS - 60, pLo, pHi)) return true;
        }
        return false;
    }

    function strictlyInside(int24 t, uint256 pLo, uint256 pHi) internal pure returns (bool) {
        if (t <= TickMath.MIN_TICK || t >= TickMath.MAX_TICK) return false;
        uint256 s = sqrtAt(t);
        return s > pLo && s < pHi;
    }

    function onWordEdge(uint256 p) internal pure returns (bool) {
        int24 t = TickMath.getTickAtSqrtPrice(SafeCast.toUint160(p));
        int24 k = t / WORD_TICKS;
        for (int24 d = -1; d <= 1; ++d) {
            int24 edge = (k + d) * WORD_TICKS;
            if (sqrtAt(edge) == p || sqrtAt(edge - 60) == p) return true;
        }
        return false;
    }

    /// Direction-aware activity of [lo, up] during a single step from p0 to p1 (including a
    /// zero-length crossing when p0 sits exactly on an initialized bound): upward needs
    /// sqrt(lo) <= p0 < sqrt(up) and p1 <= sqrt(up); downward needs sqrt(lo) < p0 <= sqrt(up)
    /// and sqrt(lo) <= p1.
    /// The direction comes from the swap itself (a tiny swap may not move the price at all).
    function activeDuring(int24 lo, int24 up, uint256 p0, uint256 p1, bool upward)
        internal
        pure
        returns (bool)
    {
        uint256 sl = sqrtAt(lo);
        uint256 su = sqrtAt(up);
        return upward ? (sl <= p0 && p0 < su && p1 <= su) : (sl < p0 && p0 <= su && sl <= p1);
    }

    function ghostActiveL(uint256 p0, uint256 p1, bool upward) internal view returns (uint256 l) {
        if (activeDuring(backLower, backUpper, p0, p1, upward)) l = backL;
        for (uint256 i; i < liveIds.length; ++i) {
            (int24 lo, int24 up) = range(liveIds[i]);
            if (gL[liveIds[i]] > 0 && activeDuring(lo, up, p0, p1, upward)) l += gL[liveIds[i]];
        }
    }

    /// Applies an observed single-step swap to the independent model: exact global growth check
    /// and per-position accumulation.
    function applyModeledStep(uint256 p0, uint256 p1, bool zeroForOne, uint256 fee) internal {
        uint256 l = ghostActiveL(p0, p1, !zeroForOne);
        uint256 dg = RM.growthDelta(fee, l);
        for (uint256 i; i < liveIds.length; ++i) {
            uint256 id = liveIds[i];
            (int24 lo, int24 up) = range(id);
            if (gL[id] > 0 && activeDuring(lo, up, p0, p1, !zeroForOne)) {
                unchecked {
                    if (zeroForOne) gCum0[id] += dg;
                    else gCum1[id] += dg;
                }
            }
        }
        modeledSwaps++;
        lastDg = dg;
    }

    uint256 internal lastDg;

    /// A multi-step swap: positions whose range touches the price path lose exactness.
    function invalidateAlong(uint256 pLo, uint256 pHi) internal {
        for (uint256 i; i < liveIds.length; ++i) {
            (int24 lo, int24 up) = range(liveIds[i]);
            if (sqrtAt(lo) <= pHi && sqrtAt(up) >= pLo) gExact[liveIds[i]] = false;
        }
    }

    // ================================================================ actions

    function mint(uint256 payerSeed, uint256 rangeSeed, uint256 liqSeed, uint256 recipientSeed)
        external
    {
        attempts++;
        address payer = actors[payerSeed % 4];
        address recipient = actors[recipientSeed % 4];
        // forge-lint: disable-next-line(unsafe-typecast)
        uint8 r = uint8(rangeSeed % 4); // < 4 by construction
        uint128 l = SafeCast.toUint128(1e12 + liqSeed % 1e15);
        (uint256 a0, uint256 a1) = principal(lowers[r], uppers[r], l, true);
        uint256 id = posm.nextTokenId();
        need(id == gNextId, "next token id drift");
        uint256 p0 = t0.balanceOf(payer);
        uint256 p1 = t1.balanceOf(payer);
        bytes[] memory ps = new bytes[](2);
        ps[0] = abi.encode(
            key,
            lowers[r],
            uppers[r],
            uint256(l),
            SafeCast.toUint128(a0),
            SafeCast.toUint128(a1),
            recipient,
            bytes("")
        );
        ps[1] = abi.encode(key.currency0, key.currency1);
        bytes memory data =
            modify(abi.encodePacked(b1(Actions.MINT_POSITION), b1(Actions.SETTLE_PAIR)), ps);
        vm.prank(payer);
        (bool ok, bytes memory reason) = address(posm).call(data);
        if (!ok) revert UnexpectedRevert("mint", reason, "");
        need(
            p0 - t0.balanceOf(payer) == a0 && p1 - t1.balanceOf(payer) == a1,
            "mint paid != ceil principal"
        );
        need(posm.ownerOf(id) == recipient, "mint owner");
        gRange[id] = r; // range lookup for coreL() below (ghost range is static per id)
        need(posm.getPositionLiquidity(id) == l && coreL(id) == l, "mint liquidity");
        settled();
        poolLedger[address(t0)] += i256(a0);
        poolLedger[address(t1)] += i256(a1);
        allIds.push(id);
        liveIds.push(id);
        live[id] = true;
        gOwner[id] = recipient;
        gL[id] = l;
        settleOracle(id);
        gNextId++;
        mints++;
        ops++;
    }

    function increase(uint256 idSeed, uint256 callerSeed, uint256 liqSeed) external {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        address caller = actors[callerSeed % 4];
        uint128 l = SafeCast.toUint128(1e12 + liqSeed % 1e15);
        (int24 lo, int24 up) = range(id);
        (uint256 q0, uint256 q1) = principal(lo, up, l, true);
        bytes[] memory ps = new bytes[](3);
        ps[0] =
            abi.encode(id, uint256(l), SafeCast.toUint128(q0), SafeCast.toUint128(q1), bytes(""));
        ps[1] = abi.encode(key.currency0);
        ps[2] = abi.encode(key.currency1);
        bytes memory data = modify(
            abi.encodePacked(
                b1(Actions.INCREASE_LIQUIDITY),
                b1(Actions.CLOSE_CURRENCY),
                b1(Actions.CLOSE_CURRENCY)
            ),
            ps
        );
        if (!authorized(caller, id)) {
            expectFailure(caller, data, notApproved(caller), "increase");
            revNotApproved++;
            return;
        }
        (uint256 f0, uint256 f1) = feesOf(id);
        verifyOracle(id, f0, f1);
        int256 c0 = i256(t0.balanceOf(caller));
        int256 c1 = i256(t1.balanceOf(caller));
        vm.prank(caller);
        (bool success, bytes memory reason) = address(posm).call(data);
        if (!success) revert UnexpectedRevert("increase", reason, "");
        int256 d0 = i256(t0.balanceOf(caller)) - c0;
        int256 d1 = i256(t1.balanceOf(caller)) - c1;
        // CLOSE_CURRENCY nets accrued fees (credit) against principal (debt) for the caller.
        need(d0 == i256(f0) - i256(q0) && d1 == i256(f1) - i256(q1), "increase net settlement");
        gL[id] += l;
        need(posm.getPositionLiquidity(id) == gL[id] && coreL(id) == gL[id], "increase liquidity");
        settled();
        poolLedger[address(t0)] -= d0;
        poolLedger[address(t1)] -= d1;
        settleOracle(id);
        increases++;
        ops++;
    }

    function _withdraw(uint256 id, address caller, address recipient, uint128 amount, bool isBurn)
        internal
        returns (bool done)
    {
        (int24 lo, int24 up) = range(id);
        (uint256 m0, uint256 m1) = principal(lo, up, amount, false);
        bytes memory data = isBurn
            ? takePairPlan(
                Actions.BURN_POSITION,
                abi.encode(id, SafeCast.toUint128(m0), SafeCast.toUint128(m1), bytes("")),
                recipient
            )
            : takePairPlan(
                Actions.DECREASE_LIQUIDITY,
                abi.encode(
                    id, uint256(amount), SafeCast.toUint128(m0), SafeCast.toUint128(m1), bytes("")
                ),
                recipient
            );
        if (!authorized(caller, id)) {
            expectFailure(caller, data, notApproved(caller), isBurn ? "burn" : "decrease");
            revNotApproved++;
            return false;
        }
        // Official core semantics: a zero-delta "poke" (DECREASE 0 / collect) of an L=0 position
        // reverts CannotUpdateEmptyPosition. Fees were paid out by the full decrease and an L=0
        // position accrues nothing, so no value is stranded; only INCREASE or BURN remain valid.
        if (!isBurn && amount == 0 && gL[id] == 0) {
            expectFailure(
                caller,
                data,
                abi.encodeWithSignature("CannotUpdateEmptyPosition()"),
                "poke of empty position"
            );
            revEmptyPosition++;
            return false;
        }
        (uint256 f0, uint256 f1) = feesOf(id);
        verifyOracle(id, f0, f1);
        uint256 r0 = t0.balanceOf(recipient);
        uint256 r1 = t1.balanceOf(recipient);
        vm.prank(caller);
        (bool ok, bytes memory reason) = address(posm).call(data);
        if (!ok) revert UnexpectedRevert(isBurn ? "burn" : "decrease", reason, "");
        uint256 g0 = t0.balanceOf(recipient) - r0;
        uint256 g1 = t1.balanceOf(recipient) - r1;
        need(g0 == m0 + f0 && g1 == m1 + f1, "withdrawal != floor principal + fees");
        settled();
        poolLedger[address(t0)] -= i256(g0);
        poolLedger[address(t1)] -= i256(g1);
        settleOracle(id);
        ops++;
        return true;
    }

    function decrease(uint256 idSeed, uint256 callerSeed, uint256 fracSeed, uint256 recipientSeed)
        external
    {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        uint128 amount = SafeCast.toUint128(uint256(gL[id]) * (1 + fracSeed % 100) / 100);
        if (!_withdraw(id, actors[callerSeed % 4], actors[recipientSeed % 4], amount, false)) {
            return;
        }
        gL[id] -= amount;
        need(posm.getPositionLiquidity(id) == gL[id] && coreL(id) == gL[id], "decrease liquidity");
        decreases++;
    }

    /// Collect = DECREASE(0) + TAKE_PAIR; an immediate second collect must pay exactly nothing.
    function collect(uint256 idSeed, uint256 callerSeed, uint256 recipientSeed) external {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        address caller = actors[callerSeed % 4];
        address recipient = actors[recipientSeed % 4];
        if (!_withdraw(id, caller, recipient, 0, false)) return;
        (uint256 f0, uint256 f1) = feesOf(id);
        need(f0 == 0 && f1 == 0, "fees remain after collect");
        uint256 r0 = t0.balanceOf(recipient);
        uint256 r1 = t1.balanceOf(recipient);
        _withdraw(id, caller, recipient, 0, false);
        need(t0.balanceOf(recipient) == r0 && t1.balanceOf(recipient) == r1, "double fee claim");
        need(posm.getPositionLiquidity(id) == gL[id], "collect changed liquidity");
        collects++;
    }

    function transfer(uint256 idSeed, uint256 callerSeed, uint256 toSeed) external {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        address caller = actors[callerSeed % 4];
        address to = actors[toSeed % 4];
        address owner = gOwner[id];
        bytes memory data =
            abi.encodeWithSignature("transferFrom(address,address,uint256)", owner, to, id);
        if (!authorized(caller, id)) {
            expectFailure(
                caller, data, abi.encodeWithSignature("Error(string)", "NOT_AUTHORIZED"), "transfer"
            );
            revNotAuthorizedTransfer++;
            return;
        }
        (uint256 f0, uint256 f1) = feesOf(id);
        (, PositionInfo infoBefore) = posm.getPoolAndPositionInfo(id);
        vm.prank(caller);
        (bool success, bytes memory reason) = address(posm).call(data);
        if (!success) revert UnexpectedRevert("transfer", reason, "");
        need(
            posm.ownerOf(id) == to && posm.getApproved(id) == address(0), "transfer owner/approval"
        );
        (, PositionInfo infoAfter) = posm.getPoolAndPositionInfo(id);
        need(
            PositionInfo.unwrap(infoAfter) == PositionInfo.unwrap(infoBefore),
            "transfer changed PositionInfo"
        );
        need(posm.getPositionLiquidity(id) == gL[id] && coreL(id) == gL[id], "transfer changed L");
        (uint256 g0, uint256 g1) = feesOf(id);
        need(g0 == f0 && g1 == f1, "fee rights must move with the NFT unchanged");
        if (gExact[id]) {
            (uint256 o0, uint256 o1) = oracleFees(id);
            need(g0 == o0 && g1 == o1, "R4 entitlement after transfer != oracle");
        }
        settled();
        gOwner[id] = to;
        gApproved[id] = address(0);
        transfers++;
        ops++;
    }

    function approveToken(uint256 idSeed, uint256 callerSeed, uint256 spenderSeed) external {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        address caller = actors[callerSeed % 4];
        address spender = actors[spenderSeed % 4];
        address owner = gOwner[id];
        bytes memory data = abi.encodeWithSignature("approve(address,uint256)", spender, id);
        if (caller != owner && !gOperator[owner][caller]) {
            expectFailure(
                caller,
                data,
                abi.encodeWithSelector(IERC721Permit_v4.Unauthorized.selector),
                "approve"
            );
            revUnauthorizedApprove++;
            return;
        }
        vm.prank(caller);
        (bool success, bytes memory reason) = address(posm).call(data);
        if (!success) revert UnexpectedRevert("approve", reason, "");
        need(posm.getApproved(id) == spender, "approve");
        gApproved[id] = spender;
        approvals++;
    }

    function setOperator(uint256 ownerSeed, uint256 operatorSeed, bool approved) external {
        attempts++;
        address owner = actors[ownerSeed % 4];
        address op = actors[operatorSeed % 4];
        vm.prank(owner);
        posm.setApprovalForAll(op, approved);
        need(posm.isApprovedForAll(owner, op) == approved, "setApprovalForAll");
        gOperator[owner][op] = approved;
        operatorSets++;
    }

    function revoke(uint256 idSeed) external {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        vm.prank(gOwner[id]);
        posm.approve(address(0), id);
        need(posm.getApproved(id) == address(0), "revoke");
        gApproved[id] = address(0);
        revokes++;
    }

    /// Router exact-input swap by `trader` in pool `k`; returns gross input paid and output got.
    function routerSwap(PoolKey memory k, bool zeroForOne, uint256 amount)
        internal
        returns (uint256 paid, uint256 got)
    {
        ERC20 tin = ERC20(Currency.unwrap(zeroForOne ? k.currency0 : k.currency1));
        ERC20 tout = ERC20(Currency.unwrap(zeroForOne ? k.currency1 : k.currency0));
        vm.prank(trader);
        tin.approve(address(permit2), amount);
        vm.prank(trader);
        permit2.approve(
            address(tin), address(router), SafeCast.toUint160(amount), u48(block.timestamp + 60)
        );
        bytes[] memory ps = new bytes[](3);
        ps[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: k,
                zeroForOne: zeroForOne,
                amountIn: SafeCast.toUint128(amount),
                amountOutMinimum: 0,
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        ps[1] = abi.encode(zeroForOne ? k.currency0 : k.currency1, amount, true);
        ps[2] = abi.encode(zeroForOne ? k.currency1 : k.currency0, uint256(0));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(
            abi.encodePacked(
                b1(Actions.SWAP_EXACT_IN_SINGLE), b1(Actions.SETTLE), b1(Actions.TAKE_ALL)
            ),
            ps
        );
        uint256 inBefore = tin.balanceOf(trader);
        uint256 outBefore = tout.balanceOf(trader);
        vm.prank(trader);
        router.execute(abi.encodePacked(b1(Commands.V4_SWAP)), inputs, block.timestamp + 60);
        paid = inBefore - tin.balanceOf(trader);
        got = tout.balanceOf(trader) - outBefore;
        need(paid == amount, "full gross input consumed (policy A)");
    }

    function swap(uint256 dirSeed, uint256 amountSeed) external {
        attempts++;
        bool zeroForOne = dirSeed % 2 == 0;
        bool inIsWeth = zeroForOne == wethIs0;
        uint256 amount = inIsWeth ? 1e12 + amountSeed % 5 ether : 1e3 + amountSeed % 15_000e6;
        uint128 activeBefore = manager.getLiquidity(pid);
        uint256 p0 = price();
        (uint256 g0Before, uint256 g1Before) = manager.getFeeGrowthGlobals(pid);
        (uint256 paid, uint256 got) = routerSwap(key, zeroForOne, amount);
        settled();
        uint256 p1 = price();
        (uint256 pLo, uint256 pHi) = p0 < p1 ? (p0, p1) : (p1, p0);
        if (!stepBoundaryStrictlyInside(pLo, pHi) && !onWordEdge(p0) && !isBoundaryPrice(p1)) {
            applyModeledStep(p0, p1, zeroForOne, RM.exactInFee(amount, FEE_PIPS));
            checkGlobalGrowth(zeroForOne, g0Before, g1Before);
        } else {
            invalidateAlong(pLo, pHi);
        }
        ERC20 tin = zeroForOne ? t0 : t1;
        poolLedger[address(tin)] += i256(paid);
        poolLedger[address(zeroForOne ? t1 : t0)] -= i256(got);
        if (manager.getLiquidity(pid) != activeBefore) crossings++;
        swaps++;
        ops++;
    }

    function isBoundaryPrice(uint256 p) internal view returns (bool) {
        for (uint256 i; i < 4; ++i) {
            if (sqrtAt(lowers[i]) == p || sqrtAt(uppers[i]) == p) return true;
        }
        return onWordEdge(p);
    }

    function checkGlobalGrowth(bool zeroForOne, uint256 g0Before, uint256 g1Before) internal view {
        (uint256 g0, uint256 g1) = manager.getFeeGrowthGlobals(pid);
        unchecked {
            uint256 dIn = zeroForOne ? g0 - g0Before : g1 - g1Before;
            uint256 dOut = zeroForOne ? g1 - g1Before : g0 - g0Before;
            need(dIn == lastDg, "R4 global fee growth != floor(fee * 2^128 / L_active)");
            need(dOut == 0, "R4 output-token fee growth changed");
        }
    }

    /// Ghost view: a boundary tick is initialized iff some live position with L > 0 uses it.
    function initializedByGhost(int24 b) internal view returns (bool) {
        if (backLower == b || backUpper == b) return true;
        for (uint256 i; i < liveIds.length; ++i) {
            (int24 lo, int24 up) = range(liveIds[i]);
            if (gL[liveIds[i]] > 0 && (lo == b || up == b)) return true;
        }
        return false;
    }

    /// Exact-input swap that stops EXACTLY at a range boundary price (random walks essentially
    /// never land on one). Pinned Pool.swap semantics: landing upward gives tick == B; landing
    /// downward on an initialized B gives tick == B - 1 although sqrtPrice == sqrtPrice(B). The
    /// invariant's active-liquidity check (lower <= tick < upper) is then evaluated on the edge.
    /// When the path is one step, the reached-target fee and the probe's payment are checked
    /// against the independent model as well.
    function swapToBoundary(uint256 rangeSeed, bool upperSide) external {
        attempts++;
        uint256 r = rangeSeed % 4;
        int24 b = upperSide ? uppers[r] : lowers[r];
        uint160 target = TickMath.getSqrtPriceAtTick(b);
        uint256 p0 = price();
        if (p0 == target) {
            ineligible++; // already on it; a limit equal to the price reverts by design
            return;
        }
        bool zeroForOne = target < p0;
        bool init = initializedByGhost(b);
        uint128 activeBefore = manager.getLiquidity(pid);
        (uint256 g0Before, uint256 g1Before) = manager.getFeeGrowthGlobals(pid);
        ERC20 tin = zeroForOne ? t0 : t1;
        ERC20 tout = zeroForOne ? t1 : t0;
        uint256 inBefore = tin.balanceOf(address(probe));
        uint256 outBefore = tout.balanceOf(address(probe));
        // Input far larger than any boundary distance needs; the swap stops at the limit.
        int256 amountIn = zeroForOne == wethIs0 ? int256(1e22) : int256(1e15);
        probe.run(
            V4SettlementProbe.Mode.Correct,
            key,
            SwapParams({
                zeroForOne: zeroForOne, amountSpecified: -amountIn, sqrtPriceLimitX96: target
            }),
            address(probe)
        );
        (uint160 landed, int24 tick,,) = manager.getSlot0(pid);
        need(landed == target, "boundary swap must stop exactly at the limit");
        if (!zeroForOne) {
            need(tick == b, "upward landing: tick == boundary");
        } else if (init) {
            need(tick == b - 1, "downward landing on initialized boundary: tick == B - 1");
        } else {
            need(tick == b - 1 || tick == b, "downward landing on empty boundary");
        }
        settled();
        uint256 paid = inBefore - tin.balanceOf(address(probe));
        uint256 got = tout.balanceOf(address(probe)) - outBefore;
        (uint256 pLo, uint256 pHi) = p0 < target ? (p0, uint256(target)) : (uint256(target), p0);
        if (!stepBoundaryStrictlyInside(pLo, pHi) && !onWordEdge(p0)) {
            uint256 stepIn = RM.stepInput(ghostActiveL(p0, target, !zeroForOne), p0, target);
            uint256 fee = RM.targetFee(stepIn, FEE_PIPS);
            need(paid == stepIn + fee, "R4 reached-target payment != principal + ceil fee");
            applyModeledStep(p0, target, zeroForOne, fee);
            checkGlobalGrowth(zeroForOne, g0Before, g1Before);
        } else {
            invalidateAlong(pLo, pHi);
        }
        poolLedger[address(tin)] += i256(paid);
        poolLedger[address(tout)] -= i256(got);
        if (manager.getLiquidity(pid) != activeBefore) crossings++;
        boundaryHits++;
        ops++;
    }

    /// R3: activity in the OTHER pool on the same singleton (it shares WETH with this pool). It
    /// must not change this pool's state, and is tracked in its own ledger.
    function swapOther(uint256 dirSeed, uint256 amountSeed) external {
        attempts++;
        bool zeroForOne = dirSeed % 2 == 0;
        bool otherWethIs0 = !wethIs0;
        bool inIsWeth = zeroForOne == otherWethIs0;
        uint256 amount = inIsWeth ? 1e12 + amountSeed % 5 ether : 1e3 + amountSeed % 15_000e6;
        (uint160 sp, int24 tick,,) = manager.getSlot0(pid);
        (uint256 g0, uint256 g1) = manager.getFeeGrowthGlobals(pid);
        bytes32 before = keccak256(abi.encode(sp, tick, manager.getLiquidity(pid), g0, g1));
        (uint256 paid, uint256 got) = routerSwap(otherKey, zeroForOne, amount);
        settled();
        (sp, tick,,) = manager.getSlot0(pid);
        (g0, g1) = manager.getFeeGrowthGlobals(pid);
        need(
            keccak256(abi.encode(sp, tick, manager.getLiquidity(pid), g0, g1)) == before,
            "other-pool swap changed this pool"
        );
        otherLedger[
            Currency.unwrap(zeroForOne ? otherKey.currency0 : otherKey.currency1)
        ] += i256(paid);
        otherLedger[
            Currency.unwrap(zeroForOne ? otherKey.currency1 : otherKey.currency0)
        ] -= i256(got);
        otherSwaps++;
        otherOps++;
    }

    function burn(uint256 idSeed, uint256 callerSeed, uint256 recipientSeed) external {
        attempts++;
        (uint256 id, bool ok) = pickLive(idSeed);
        if (!ok) return;
        if (!_withdraw(id, actors[callerSeed % 4], actors[recipientSeed % 4], gL[id], true)) {
            return;
        }
        (bool exists,) = address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
        need(!exists && coreL(id) == 0, "burned position still active");
        removeLive(id);
        burnedIds.push(id);
        live[id] = false;
        gApproved[id] = address(0);
        gL[id] = 0;
        burns++;
    }

    /// Any management attempt on a burned id must fail as NOT_MINTED, even by its last owner.
    function touchBurned(uint256 idSeed, uint256 callerSeed) external {
        attempts++;
        if (burnedIds.length == 0) {
            ineligible++;
            return;
        }
        uint256 id = burnedIds[idSeed % burnedIds.length];
        address caller = callerSeed % 2 == 0 ? gOwner[id] : actors[callerSeed % 4];
        expectFailure(
            caller,
            takePairPlan(
                Actions.DECREASE_LIQUIDITY,
                abi.encode(id, uint256(0), uint128(0), uint128(0), bytes("")),
                caller
            ),
            abi.encodeWithSignature("Error(string)", "NOT_MINTED"),
            "burned id"
        );
        revNotMinted++;
    }

    // ================================================================ invariants

    function liveCount() external view returns (uint256) {
        return liveIds.length;
    }

    function burnedCount() external view returns (uint256) {
        return burnedIds.length;
    }

    function check() external view {
        // A/INV1, C/INV4, B/INV5, F/INV6: ownership, approvals, operators, L, range, burn lifecycle.
        need(posm.nextTokenId() == gNextId, "INV1 next id");
        for (uint256 i; i < allIds.length; ++i) {
            uint256 id = allIds[i];
            (int24 lo, int24 up) = range(id);
            (PoolKey memory k, PositionInfo info) = posm.getPoolAndPositionInfo(id);
            if (live[id]) {
                need(posm.ownerOf(id) == gOwner[id], "INV1 owner");
                need(posm.getApproved(id) == gApproved[id], "INV4 token approval");
                need(
                    posm.getPositionLiquidity(id) == gL[id] && coreL(id) == gL[id], "INV2 liquidity"
                );
                need(info.tickLower() == lo && info.tickUpper() == up, "INV5 range");
                need(PoolId.unwrap(k.toId()) == PoolId.unwrap(pid), "INV5 pool");
                if (gExact[id]) {
                    // G/INV9 (R4): official owed fees == independent model, every call.
                    (uint256 f0, uint256 f1) = feesOf(id);
                    (uint256 o0, uint256 o1) = oracleFees(id);
                    need(f0 == o0 && f1 == o1, "INV9 owed fees != independent oracle");
                }
            } else {
                (bool exists,) =
                    address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
                need(!exists, "INV6 burned id has an owner");
                need(PositionInfo.unwrap(info) == 0, "INV6 burned PositionInfo");
                need(coreL(id) == 0 && posm.getApproved(id) == address(0), "INV6 burned leftovers");
            }
        }
        for (uint256 i; i < 4; ++i) {
            for (uint256 j; j < 4; ++j) {
                need(
                    posm.isApprovedForAll(actors[i], actors[j]) == gOperator[actors[i]][actors[j]],
                    "INV4 operator"
                );
            }
        }
        // B/INV2: active liquidity = independent sum over ranges containing the current tick.
        (, int24 tick,,) = manager.getSlot0(pid);
        uint256 active = backLower <= tick && tick < backUpper ? backL : 0;
        for (uint256 i; i < liveIds.length; ++i) {
            (int24 lo, int24 up) = range(liveIds[i]);
            if (lo <= tick && tick < up) active += gL[liveIds[i]];
        }
        need(manager.getLiquidity(pid) == active, "INV2 active liquidity");
        need(
            posm.getPositionLiquidity(backstopId) == backL && coreL(backstopId) == backL,
            "backstop L"
        );
        // D/INV3: settlement.
        settled();
        // INV7a (R3) singleton conservation: the PoolManager holds EXACTLY what both pools'
        // independent ledgers say (WETH is shared by the two pools).
        for (uint256 i; i < ledgerTokens.length; ++i) {
            address t = ledgerTokens[i];
            need(
                i256(ERC20(t).balanceOf(address(manager))) == poolLedger[t] + otherLedger[t],
                "INV7a PoolManager balance != sum of pool ledgers"
            );
        }
        // INV7b (R3) pool-local solvency: THIS pool's ledger covers every live position's floor
        // principal + owed fees (and the backstop's); the slack is rounding dust only.
        (uint256 e0, uint256 e1) = entitlement(backstopId);
        for (uint256 i; i < liveIds.length; ++i) {
            (uint256 a, uint256 b) = entitlement(liveIds[i]);
            e0 += a;
            e1 += b;
        }
        solvent(poolLedger[address(t0)], e0, 16 * ops + 64, "INV7b pool0");
        solvent(poolLedger[address(t1)], e1, 16 * ops + 64, "INV7b pool1");
        // INV7c (R3) the other pool is solvent on its own ledger too.
        (uint256 x0, uint256 x1) = otherEntitlement();
        solvent(
            otherLedger[Currency.unwrap(otherKey.currency0)], x0, 16 * otherOps + 64, "INV7c other0"
        );
        solvent(
            otherLedger[Currency.unwrap(otherKey.currency1)], x1, 16 * otherOps + 64, "INV7c other1"
        );
        // INV8 closed-set token conservation (no tokens leak to unknown addresses).
        uint256 s0;
        uint256 s1;
        for (uint256 i; i < holders.length; ++i) {
            s0 += t0.balanceOf(holders[i]);
            s1 += t1.balanceOf(holders[i]);
        }
        need(s0 == t0.totalSupply() && s1 == t1.totalSupply(), "INV8 token conservation");
    }

    function solvent(int256 ledger, uint256 owedTotal, uint256 dust, string memory what)
        internal
        pure
    {
        need(ledger >= i256(owedTotal), string.concat(what, ": ledger cannot cover entitlements"));
        need(
            ledger - i256(owedTotal) <= i256(dust),
            string.concat(what, ": unexplained surplus beyond rounding dust")
        );
    }

    function entitlement(uint256 id) internal view returns (uint256 a, uint256 b) {
        (int24 lo, int24 up) = range(id);
        uint128 l = id == backstopId ? backL : gL[id];
        (a, b) = principal(lo, up, l, false);
        (uint256 f0, uint256 f1) = feesOf(id);
        a += f0;
        b += f1;
    }

    function otherEntitlement() internal view returns (uint256 a, uint256 b) {
        (uint160 sp,,,) = manager.getSlot0(otherPid);
        (a, b) = RM.principal(otherL, sp, sqrtAt(otherLower), sqrtAt(otherUpper), false);
        (uint128 l, uint256 last0, uint256 last1) = manager.getPositionInfo(
            otherPid, address(posm), otherLower, otherUpper, bytes32(otherId)
        );
        (uint256 g0, uint256 g1) = manager.getFeeGrowthInside(otherPid, otherLower, otherUpper);
        unchecked {
            a += FullMath.mulDiv(g0 - last0, l, RM.Q128);
            b += FullMath.mulDiv(g1 - last1, l, RM.Q128);
        }
    }
}
