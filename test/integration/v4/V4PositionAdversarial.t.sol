// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4PositionActors, RecoverableReceiver, InertContract} from "./helpers/V4PositionActors.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IERC721Permit_v4} from "@uniswap/v4-periphery/src/interfaces/IERC721Permit_v4.sol";
import {BaseActionsRouter} from "@uniswap/v4-periphery/src/base/BaseActionsRouter.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {CalldataDecoder} from "@uniswap/v4-periphery/src/libraries/CalldataDecoder.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// P3-01 deterministic adversarial suite on the OFFICIAL PositionManager/PoolManager/Permit2/
/// UniversalRouter: multi-actor lifecycle, operator scope, receiver custody and cross-tick
/// liquidity/fee accounting. Expected values come from the independent principal formula
/// (V4PositionFixture.principal) and official fee-growth read-back; multi-tick fee totals are
/// BOUNDED checks, not an exact multi-step fee oracle.
contract V4PositionAdversarialTest is V4PositionActors {
    using StateLibrary for IPoolManager;

    uint128 private constant SMALL = 1e15;

    // ================================================================ helpers

    function notApproved(address who) private pure returns (bytes memory) {
        return abi.encodeWithSelector(IPositionManager.NotApproved.selector, who);
    }

    function increaseChecked(Market memory m, uint256 id, address caller, uint128 l) private {
        (uint256 a, uint256 b) = principal(m, l, true);
        uint256 c0 = token0(m).balanceOf(caller);
        uint256 c1 = token1(m).balanceOf(caller);
        uint128 before = posm.getPositionLiquidity(id);
        executePosition(
            caller,
            changePlan(m, id, l, true, SafeCast.toUint128(a), SafeCast.toUint128(b), caller),
            deadline()
        );
        eq(c0 - token0(m).balanceOf(caller), a, "increase payer0");
        eq(c1 - token1(m).balanceOf(caller), b, "increase payer1");
        eq(posm.getPositionLiquidity(id), before + l, "increase L");
        cleanPosition(m);
    }

    function holders() private view returns (address[10] memory h) {
        h = [
            user,
            stranger,
            other,
            bob,
            carol,
            lp,
            address(manager),
            address(posm),
            address(router),
            address(this)
        ];
    }

    /// No token leaves the closed set of known holders (plus explicitly listed extra holders).
    function conserved(Market memory m, address extra1, address extra2) private view {
        ERC20[2] memory ts = [token0(m), token1(m)];
        address[10] memory h = holders();
        for (uint256 t; t < 2; ++t) {
            uint256 sum = ts[t].balanceOf(extra1) + (extra2 == extra1 ? 0 : ts[t].balanceOf(extra2));
            for (uint256 i; i < h.length; ++i) {
                sum += ts[t].balanceOf(h[i]);
            }
            eq(sum, ts[t].totalSupply(), "token conservation over known holders");
        }
    }

    function ownerOfReverts(uint256 id) private view returns (bool) {
        (bool ok,) = address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
        return !ok;
    }

    // ================================================================ multi-actor lifecycle

    function testLifecycleAliceToBobChecksEveryStepBothOrders() public {
        lifecycle(true);
        lifecycle(false);
    }

    function lifecycle(bool wethIs0) private {
        {
            Market memory m = market(wethIs0);
            uint256 id = mintChecked(m, alice, alice, LIQ);
            increaseChecked(m, id, alice, LIQ / 2);
            uint128 l = LIQ + LIQ / 2;
            swapFees(m, false, 30_000e6);
            swapFees(m, true, 10 ether);
            (uint256 f0, uint256 f1) = withdrawChecked(m, id, alice, alice, 0, false);
            check(f0 > 0 && f1 > 0, "fees accrued in both currencies");
            (f0, f1) = withdrawChecked(m, id, alice, alice, 0, false);
            check(f0 == 0 && f1 == 0, "second collect yields nothing");
            vm.prank(alice);
            posm.transferFrom(alice, bob, id);
            verifyPosition(m, id, bob, l);
            rejectPosition(m, id, alice, collectPlan(m, id, alice), deadline(), notApproved(alice));
            swapFees(m, true, 5 ether); // fees accrued after the transfer belong to Bob
            withdrawChecked(m, id, bob, bob, l / 2, false);
            verifyPosition(m, id, bob, l - l / 2);
            withdrawChecked(m, id, bob, bob, l - l / 2, true);
            check(ownerOfReverts(id), "burned NFT has no owner");
            (uint128 raw,,) = IPoolManager(address(manager))
                .getPositionInfo(m.id, address(posm), m.lower, m.upper, bytes32(id));
            eq(raw, 0, "burned core liquidity");
            rejectPosition(
                m, id, bob, collectPlan(m, id, bob), deadline(), stringError("NOT_MINTED")
            );
            conserved(m, address(0), address(0));
        }
    }

    // ================================================================ operator scope (P300-O1)

    function testSingleTokenApprovalScopeRedelegationAndRevoke() public {
        Market memory m = market(true);
        uint256 id1 = mintChecked(m, alice, alice, LIQ);
        uint256 id2 = mintChecked(m, alice, alice, LIQ);
        vm.prank(alice);
        posm.approve(carol, id1);
        // H: an approved spender may route value to a recipient of its choice (itself here).
        withdrawChecked(m, id1, carol, carol, LIQ / 4, false);
        verifyPosition(m, id1, alice, LIQ - LIQ / 4);
        rejectPosition(m, id2, carol, collectPlan(m, id2, carol), deadline(), notApproved(carol));
        // A single-token approvee cannot re-delegate (only owner / ApprovalForAll operator).
        expectRevert(
            carol,
            address(posm),
            abi.encodeWithSignature("approve(address,uint256)", mallory, id1),
            abi.encodeWithSelector(IERC721Permit_v4.Unauthorized.selector),
            "approvee cannot re-approve"
        );
        vm.prank(alice);
        posm.approve(address(0), id1);
        check(posm.getApproved(id1) == address(0), "revoked");
        rejectPosition(m, id1, carol, collectPlan(m, id1, carol), deadline(), notApproved(carol));
        verifyPosition(m, id2, alice, LIQ);
    }

    function testApprovalForAllIsPerOwnerAndDoesNotFollowTheNft() public {
        Market memory m = market(false);
        uint256 id1 = mintChecked(m, alice, alice, LIQ);
        uint256 id2 = mintChecked(m, alice, alice, LIQ);
        uint256 id3 = mintChecked(m, alice, alice, SMALL);
        vm.prank(alice);
        posm.setApprovalForAll(carol, true);
        withdrawChecked(m, id1, carol, carol, LIQ / 10, false);
        withdrawChecked(m, id2, carol, carol, LIQ / 10, false);
        // An ApprovalForAll operator may set single-token approvals on the owner's NFTs.
        vm.prank(carol);
        posm.approve(bob, id3);
        check(posm.getApproved(id3) == bob, "operator re-delegated id3");
        // Transfer clears the token approval (ERC721) and moves id1 out of Alice's operator scope.
        vm.prank(alice);
        posm.transferFrom(alice, bob, id1);
        vm.prank(alice);
        posm.transferFrom(alice, bob, id3);
        check(posm.getApproved(id3) == address(0), "transfer cleared token approval");
        rejectPosition(m, id1, carol, burnPlan(m, id1, 0, 0, carol), deadline(), notApproved(carol));
        withdrawChecked(m, id2, carol, carol, 0, false); // still Alice's: operator keeps control
        // Returning the NFT to Alice silently re-activates her standing operator grant.
        vm.prank(bob);
        posm.transferFrom(bob, alice, id1);
        uint128 l1 = posm.getPositionLiquidity(id1);
        withdrawChecked(m, id1, carol, carol, l1, true); // operator burns to itself: full value
        check(ownerOfReverts(id1), "operator burned Alice's NFT");
        vm.prank(alice);
        posm.setApprovalForAll(carol, false);
        rejectPosition(m, id2, carol, collectPlan(m, id2, carol), deadline(), notApproved(carol));
        verifyPosition(m, id3, bob, SMALL);
        conserved(m, address(0), address(0));
    }

    function testMalloryCannotManageTransferOrDelegateAnyPosition() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        vm.prank(alice);
        posm.setApprovalForAll(carol, true);
        vm.prank(alice);
        posm.approve(bob, id);
        swapFees(m, false, 30_000e6);
        (uint256 a, uint256 b) = principal(m, SMALL, true);
        bytes[5] memory plans = [
            collectPlan(m, id, mallory),
            changePlan(m, id, SMALL, false, 0, 0, mallory),
            burnPlan(m, id, 0, 0, mallory),
            changePlan(m, id, SMALL, true, SafeCast.toUint128(a), SafeCast.toUint128(b), mallory),
            increaseClosePlan(m, id, SMALL, SafeCast.toUint128(a), SafeCast.toUint128(b))
        ];
        for (uint256 i; i < plans.length; ++i) {
            rejectPosition(m, id, mallory, plans[i], deadline(), notApproved(mallory));
        }
        bytes32 before = positionSnapshot(m, id);
        expectRevert(
            mallory,
            address(posm),
            abi.encodeWithSignature("transferFrom(address,address,uint256)", alice, mallory, id),
            stringError("NOT_AUTHORIZED"),
            "transfer"
        );
        expectRevert(
            mallory,
            address(posm),
            abi.encodeWithSignature("approve(address,uint256)", mallory, id),
            abi.encodeWithSelector(IERC721Permit_v4.Unauthorized.selector),
            "approve"
        );
        check(positionSnapshot(m, id) == before, "nothing changed");
        verifyPosition(m, id, alice, LIQ);
        check(posm.getApproved(id) == bob && posm.isApprovedForAll(alice, carol), "grants intact");
    }

    // ================================================================ malformed / overdrawing batches

    /// Mallory owns a real position of her own, so every rejection below is about the batch shape
    /// or about value she is not entitled to, not about a missing position. Each rejection is
    /// checked for its exact pinned reason and for an unchanged snapshot of Alice's position.
    function testMalformedOrOverdrawingActionBatchesRevertAtomically() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        uint256 mid = mintChecked(m, mallory, mallory, SMALL);
        swapFees(m, false, 30_000e6);
        bytes memory slice = abi.encodeWithSelector(CalldataDecoder.SliceOutOfBounds.selector);
        bytes[] memory one = new bytes[](1);
        one[0] = abi.encode(mid, uint256(0), uint128(0), uint128(0), bytes(""));

        rejectPosition(
            m,
            id,
            mallory,
            abi.encode(
                abi.encodePacked(b1(Actions.DECREASE_LIQUIDITY), b1(Actions.TAKE_PAIR)), one
            ),
            deadline(),
            abi.encodeWithSelector(BaseActionsRouter.InputLengthMismatch.selector)
        );
        rejectPosition(
            m,
            id,
            mallory,
            abi.encode(abi.encodePacked(b1(Actions.SWAP_EXACT_IN_SINGLE)), one),
            deadline(),
            abi.encodeWithSelector(
                    BaseActionsRouter.UnsupportedAction.selector, Actions.SWAP_EXACT_IN_SINGLE
                )
        );
        // Strict ABI head: the decoder rejects a non-canonical offset and a truncated tail.
        bytes memory good = collectPlan(m, mid, mallory);
        bytes memory nonStrict = bytes.concat(good);
        nonStrict[31] = bytes1(uint8(0x60));
        rejectPosition(m, id, mallory, nonStrict, deadline(), slice);
        bytes memory cut = new bytes(good.length - 32);
        for (uint256 i; i < cut.length; ++i) {
            cut[i] = good[i];
        }
        rejectPosition(m, id, mallory, cut, deadline(), slice);
        // A 32-byte DECREASE param naming Alice's id is never decoded into a usable action.
        bytes[] memory shortParam = new bytes[](2);
        shortParam[0] = abi.encode(id);
        shortParam[1] = abi.encode(m.key.currency0, m.key.currency1, mallory);
        rejectPosition(
            m,
            id,
            mallory,
            abi.encode(
                abi.encodePacked(b1(Actions.DECREASE_LIQUIDITY), b1(Actions.TAKE_PAIR)), shortParam
            ),
            deadline(),
            slice
        );
        // Overdraw: her own legitimate collect + an extra TAKE of pooled (Alice's) tokens.
        bytes[] memory over = new bytes[](3);
        over[0] = one[0];
        over[1] = abi.encode(m.key.currency0, m.key.currency1, mallory);
        over[2] = abi.encode(m.key.currency0, mallory, uint256(1000));
        rejectPosition(
            m,
            id,
            mallory,
            abi.encode(
                abi.encodePacked(
                    b1(Actions.DECREASE_LIQUIDITY), b1(Actions.TAKE_PAIR), b1(Actions.TAKE)
                ),
                over
            ),
            deadline(),
            abi.encodeWithSelector(IPoolManager.CurrencyNotSettled.selector)
        );
        // The no-unlock entry point checks authorization first, then needs an open unlock.
        bytes memory dec = abi.encodePacked(b1(Actions.DECREASE_LIQUIDITY));
        bytes[] memory onAlice = new bytes[](1);
        onAlice[0] = abi.encode(id, uint256(LIQ), uint128(0), uint128(0), bytes(""));
        bytes32 before = positionSnapshot(m, id);
        expectRevert(
            mallory,
            address(posm),
            abi.encodeCall(posm.modifyLiquiditiesWithoutUnlock, (dec, onAlice)),
            notApproved(mallory),
            "no-unlock entry on Alice's id"
        );
        expectRevert(
            mallory,
            address(posm),
            abi.encodeCall(posm.modifyLiquiditiesWithoutUnlock, (dec, one)),
            abi.encodeWithSelector(IPoolManager.ManagerLocked.selector),
            "no-unlock entry outside an unlock"
        );
        check(positionSnapshot(m, id) == before, "no-unlock rejections rolled back");
        cleanPosition(m);
        verifyPosition(m, id, alice, LIQ);
        // Control: the well-formed version of her own collect still succeeds and pays her fees.
        (uint256 f0, uint256 f1) = withdrawChecked(m, mid, mallory, mallory, 0, false);
        check(f0 > 0 || f1 > 0, "control collect paid Mallory's own fees");
        conserved(m, address(0), address(0));
    }

    function testZeroLiquidityNftPersistsStaysProtectedAndBurns() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        uint256 bobId = mintChecked(m, bob, bob, LIQ); // keeps the pool liquid after Alice exits
        swapFees(m, true, 3 ether);
        withdrawChecked(m, id, alice, alice, LIQ, false);
        verifyPosition(m, id, alice, 0);
        (uint256 f0, uint256 f1) = fees(m, id);
        check(f0 == 0 && f1 == 0, "no fees remain after full decrease");
        swapFees(m, false, 9_000e6);
        (f0, f1) = fees(m, id);
        check(f0 == 0 && f1 == 0, "L=0 position accrues nothing");
        rejectPosition(
            m, id, mallory, burnPlan(m, id, 0, 0, mallory), deadline(), notApproved(mallory)
        );
        // Official core semantics (found by the P3-01 campaign): a zero-delta poke / collect of an
        // L=0 position reverts CannotUpdateEmptyPosition; nothing is stranded (fees were paid out).
        rejectPosition(
            m,
            id,
            alice,
            collectPlan(m, id, alice),
            deadline(),
            abi.encodeWithSignature("CannotUpdateEmptyPosition()")
        );
        vm.prank(alice);
        posm.transferFrom(alice, bob, id);
        verifyPosition(m, id, bob, 0);
        uint256 next = posm.nextTokenId();
        withdrawChecked(m, id, bob, bob, 0, true);
        check(ownerOfReverts(id), "empty burn removed NFT");
        eq(posm.nextTokenId(), next, "id counter unaffected by burn");
        eq(mintChecked(m, alice, alice, SMALL), next, "burned id never reused");
        verifyPosition(m, bobId, bob, LIQ);
    }

    function testFeeRightsFollowTheNftRegardlessOfTransferTiming() public {
        Market memory m = market(false);
        uint256 early = mintChecked(m, alice, alice, LIQ);
        uint256 late = mintChecked(m, alice, alice, LIQ);
        vm.prank(alice);
        posm.transferFrom(alice, bob, early); // before any fee accrual
        swapFees(m, false, 30_000e6);
        swapFees(m, true, 10 ether);
        (uint256 e0, uint256 e1) = fees(m, early);
        (uint256 l0, uint256 l1) = fees(m, late);
        check(e0 == l0 && e1 == l1 && e0 > 0 && e1 > 0, "identical L/range accrue identically");
        vm.prank(alice);
        posm.transferFrom(alice, bob, late); // after accrual: uncollected fees move with it
        rejectPosition(m, late, alice, collectPlan(m, late, alice), deadline(), notApproved(alice));
        uint256 aliceWeth = weth.balanceOf(alice);
        (uint256 c0, uint256 c1) = withdrawChecked(m, late, bob, bob, 0, false);
        check(c0 == l0 && c1 == l1, "Bob collects fees accrued while Alice owned it");
        withdrawChecked(m, early, bob, bob, 0, false);
        eq(weth.balanceOf(alice), aliceWeth, "old owner received nothing");
    }

    // ================================================================ NFT receiver custody (P300-O2)

    function testReceiverSemanticsMintVsSafeTransferAndRecoverability() public {
        Market memory m = market(true);
        mintChecked(m, alice, bob, SMALL); // EOA recipient
        RecoverableReceiver good = new RecoverableReceiver(alice);
        uint256 viaMint = mintChecked(m, alice, address(good), SMALL);
        vm.prank(alice);
        good.rescue(posm, alice, viaMint);
        verifyPosition(m, viaMint, alice, SMALL);

        // _mint (not _safeMint): minting to a contract with no receiver hook SUCCEEDS ...
        InertContract inert = new InertContract();
        uint256 stuck = mintChecked(m, alice, address(inert), SMALL);
        // ... and the position is then unrecoverable: the holder has no code path and nobody else
        // is authorized. Principal stays in the PoolManager, attributed to an unusable NFT.
        rejectPosition(
            m, stuck, alice, burnPlan(m, stuck, 0, 0, alice), deadline(), notApproved(alice)
        );
        rejectPosition(
            m, stuck, mallory, collectPlan(m, stuck, mallory), deadline(), notApproved(mallory)
        );
        expectRevert(
            alice,
            address(posm),
            abi.encodeWithSignature(
                "transferFrom(address,address,uint256)", address(inert), alice, stuck
            ),
            stringError("NOT_AUTHORIZED"),
            "payer cannot reclaim gifted NFT"
        );
        verifyPosition(m, stuck, address(inert), SMALL);

        // safeTransferFrom enforces the hook: valid receiver OK, inert target reverts atomically.
        uint256 id = mintChecked(m, alice, alice, SMALL);
        vm.prank(alice);
        posm.safeTransferFrom(alice, address(good), id);
        eq(good.received(), id, "safe transfer to receiver");
        vm.prank(alice);
        good.rescue(posm, alice, id);
        bytes32 before = positionSnapshot(m, id);
        expectRevert(
            alice,
            address(posm),
            abi.encodeWithSignature(
                "safeTransferFrom(address,address,uint256)", alice, address(inert), id
            ),
            bytes(""),
            "inert contract has no onERC721Received"
        );
        check(positionSnapshot(m, id) == before, "failed safe transfer rolled back");
        // The unsafe transferFrom bypasses the hook and strands the NFT the same way as _mint.
        vm.prank(alice);
        posm.transferFrom(alice, address(inert), id);
        verifyPosition(m, id, address(inert), SMALL);
        conserved(m, address(good), address(inert));
    }

    // ================================================================ cross-tick stress

    struct Range {
        int24 lower;
        int24 upper;
        uint128 l;
        uint256 id;
        address owner;
    }

    struct Tally {
        uint256 in0;
        uint256 in1;
        uint256 swaps;
        uint256 crossings;
        uint256 collected0;
        uint256 collected1;
    }

    function at(Market memory m, Range memory r) private pure returns (Market memory x) {
        x = m;
        x.lower = r.lower;
        x.upper = r.upper;
    }

    function tickNow(Market memory m) private view returns (int24 t) {
        (, t,,) = reader.getSlot0(m.id);
    }

    function expectedActive(Range[4] memory rs, int24 tick) private pure returns (uint128 sum) {
        for (uint256 i; i < 4; ++i) {
            if (rs[i].lower <= tick && tick < rs[i].upper) sum += rs[i].l;
        }
    }

    /// One bounded swap of token1 (price/tick up) or token0 (down); verifies active liquidity
    /// equals the independent sum over ranges containing the current tick, and that no position
    /// liquidity changed.
    function step(Market memory m, Range[4] memory rs, bool token1In, Tally memory t) private {
        bool wethIn = token1In != m.wethIs0;
        uint256 amount = wethIn ? 2 ether : 6_000e6;
        uint128 activeBefore = reader.getLiquidity(m.id);
        swapFees(m, wethIn, amount);
        if (token1In) t.in1 += amount;
        else t.in0 += amount;
        t.swaps++;
        uint128 active = reader.getLiquidity(m.id);
        if (active != activeBefore) t.crossings++;
        eq(active, expectedActive(rs, tickNow(m)), "active liquidity = independent range sum");
        for (uint256 i; i < 4; ++i) {
            eq(posm.getPositionLiquidity(rs[i].id), rs[i].l, "swaps never change position L");
        }
    }

    function owedTotal(Market memory m, Range[4] memory rs)
        private
        view
        returns (uint256 s0, uint256 s1)
    {
        for (uint256 i; i < 4; ++i) {
            (uint256 a, uint256 b) = fees(at(m, rs[i]), rs[i].id);
            s0 += a;
            s1 += b;
        }
    }

    /// Bounded total-fee property: each exact-input swap charges 0.30% of its input up to
    /// per-step rounding; distributed+collected fees can never exceed that and lose at most
    /// per-swap/per-position rounding dust.
    function assertFeeBounds(Market memory m, Range[4] memory rs, Tally memory t) private view {
        (uint256 s0, uint256 s1) = owedTotal(m, rs);
        s0 += t.collected0;
        s1 += t.collected1;
        uint256 tol = 8 * t.swaps + 8;
        uint256[2] memory gross = [t.in0 * 3000 / 1e6, t.in1 * 3000 / 1e6];
        uint256[2] memory got = [s0, s1];
        for (uint256 i; i < 2; ++i) {
            check(got[i] <= gross[i] + tol, "fees distributed <= fees charged");
            check(got[i] + tol >= gross[i], "fees distributed ~= fees charged (bounded dust)");
        }
    }

    function crossTickScenario(bool wethIs0) private {
        Market memory m = market(wethIs0);
        int24 t0 = tickNow(m);
        int24 base = t0 / 60 * 60;
        if (t0 < 0 && t0 % 60 != 0) base -= 60;
        Range[4] memory rs;
        rs[0] = Range(base - 1740, base + 1860, 2e16, 0, alice); // A wide, in range
        rs[1] = Range(base - 540, base + 660, 1e16, 0, bob); // B narrow, overlaps A
        rs[2] = Range(base + 1260, base + 1860, 1e16, 0, carol); // C above, disjoint from B
        rs[3] = Range(base - 3540, base - 2940, 5e15, 0, alice); // D below, disjoint from all
        for (uint256 i; i < 4; ++i) {
            rs[i].id = mintChecked(at(m, rs[i]), rs[i].owner, rs[i].owner, rs[i].l);
        }
        eq(reader.getLiquidity(m.id), expectedActive(rs, t0), "initial active = A+B");
        Tally memory t;

        // Stage 1: tick up through B's upper bound into C.
        for (uint256 i; i < 80 && tickNow(m) < base + 1320; ++i) {
            step(m, rs, true, t);
        }
        check(tickNow(m) >= base + 1320 && tickNow(m) < base + 1860, "price inside C, B exited");
        eq(reader.getLiquidity(m.id), rs[0].l + rs[2].l, "active = A+C");
        assertFeeBounds(m, rs, t);

        // Stage 2: tick down through C and B into the A-only region.
        for (uint256 i; i < 120 && tickNow(m) >= base - 600; ++i) {
            step(m, rs, false, t);
        }
        check(tickNow(m) < base - 540 && tickNow(m) > base - 1740, "A-only region");
        eq(reader.getLiquidity(m.id), rs[0].l, "active = A only");
        check(t.crossings >= 4, "crossed B/C boundaries both ways");
        assertFeeBounds(m, rs, t);
        (uint256 d0, uint256 d1) = fees(at(m, rs[3]), rs[3].id);
        check(d0 == 0 && d1 == 0, "never-in-range D earned exactly nothing");

        // Attribution where only A is active: an in-range exact-input swap charges
        // fee = x - floor(x*997000/1e6); all of it accrues to A. Tolerance 2: difference of two
        // floored fee reads (+/-1) and a possible extra bitmap-word step (+/-1).
        uint256[4] memory b0;
        uint256[4] memory b1;
        for (uint256 i; i < 4; ++i) {
            (b0[i], b1[i]) = fees(at(m, rs[i]), rs[i].id);
        }
        uint256 x = m.wethIs0 ? 1 ether : 3_000e6; // token0 in
        swapFees(m, m.wethIs0, x); // token0 is WETH iff wethIs0
        t.in0 += x;
        t.swaps++;
        check(tickNow(m) > base - 1740 && tickNow(m) < base - 540, "still A-only");
        uint256 fee = x - x * 997000 / 1e6;
        for (uint256 i; i < 4; ++i) {
            (uint256 a, uint256 b) = fees(at(m, rs[i]), rs[i].id);
            eq(b - b1[i], 0, "no token1 fees in a token0-in swap");
            if (i == 0) {
                check(a - b0[0] <= fee + 2 && a - b0[0] + 2 >= fee, "A gets the whole fee");
            } else {
                eq(a - b0[i], 0, "inactive ranges get nothing");
            }
        }

        // Stage 3: manage positions after crossings.
        (uint256 c0, uint256 c1) = withdrawChecked(at(m, rs[2]), rs[2].id, carol, carol, 0, false);
        t.collected0 += c0;
        t.collected1 += c1;
        // B is below its range now: a partial decrease is one-sided in token0 (+ its fees).
        (c0, c1) = fees(at(m, rs[1]), rs[1].id);
        (uint256 w0, uint256 w1) =
            withdrawChecked(at(m, rs[1]), rs[1].id, bob, bob, rs[1].l / 2, false);
        (uint256 p0, uint256 p1) = principal(at(m, rs[1]), rs[1].l / 2, false);
        check(p1 == 0 && p0 > 0, "out-of-range principal is one-sided token0");
        eq(w0, p0 + c0, "B token0 = principal + fees");
        eq(w1, c1, "B token1 = fees only");
        t.collected0 += c0;
        t.collected1 += c1;
        rs[1].l -= rs[1].l / 2;
        // Cannot withdraw beyond entitlement.
        rejectPosition(
            at(m, rs[1]),
            rs[1].id,
            bob,
            changePlan(at(m, rs[1]), rs[1].id, uint256(rs[1].l) + 1, false, 0, 0, bob),
            deadline(),
            abi.encodeWithSelector(SafeCast.SafeCastOverflow.selector)
        );
        // Increase A after accrual with net settlement (fee credit vs principal debt).
        {
            Market memory ma = at(m, rs[0]);
            (uint256 f0, uint256 f1) = fees(ma, rs[0].id);
            (uint256 q0, uint256 q1) = principal(ma, 1e15, true);
            int256 n0 = SafeCast.toInt256(token0(m).balanceOf(alice));
            int256 n1 = SafeCast.toInt256(token1(m).balanceOf(alice));
            executePosition(
                alice,
                increaseClosePlan(
                    ma, rs[0].id, 1e15, SafeCast.toUint128(q0), SafeCast.toUint128(q1)
                ),
                deadline()
            );
            eqi(
                SafeCast.toInt256(token0(m).balanceOf(alice)) - n0,
                SafeCast.toInt256(f0) - SafeCast.toInt256(q0),
                "net0 = fees - principal"
            );
            eqi(
                SafeCast.toInt256(token1(m).balanceOf(alice)) - n1,
                SafeCast.toInt256(f1) - SafeCast.toInt256(q1),
                "net1 = fees - principal"
            );
            t.collected0 += f0;
            t.collected1 += f1;
            rs[0].l += 1e15;
            cleanPosition(m);
        }
        assertFeeBounds(m, rs, t);
        eq(reader.getLiquidity(m.id), expectedActive(rs, tickNow(m)), "active after manage");

        // Stage 4: more swaps across B again, then full exit of every position.
        for (uint256 i; i < 120 && tickNow(m) < base; ++i) {
            step(m, rs, true, t);
        }
        assertFeeBounds(m, rs, t);
        for (uint256 i; i < 4; ++i) {
            withdrawChecked(at(m, rs[i]), rs[i].id, rs[i].owner, rs[i].owner, rs[i].l, true);
            check(ownerOfReverts(rs[i].id), "burned");
        }
        eq(reader.getLiquidity(m.id), 0, "no active liquidity after full exit");
        uint256 dust0 = token0(m).balanceOf(address(manager));
        uint256 dust1 = token1(m).balanceOf(address(manager));
        uint256 bound = 4 * t.swaps + 64;
        check(dust0 <= bound && dust1 <= bound, "only rounding dust remains in PoolManager");
        emit log_named_uint("cross-tick swaps", t.swaps);
        emit log_named_uint("active-liquidity changes", t.crossings);
        emit log_named_uint("manager dust token0", dust0);
        emit log_named_uint("manager dust token1", dust1);
        conserved(m, address(0), address(0));
    }

    function testCrossTickOverlappingRangesFeeAttributionAndFullExitWethToken0() public {
        crossTickScenario(true);
    }

    function testCrossTickOverlappingRangesFeeAttributionAndFullExitWethToken1() public {
        crossTickScenario(false);
    }
}
