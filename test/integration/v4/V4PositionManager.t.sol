// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {RouterVm} from "./helpers/V4RouterFixture.sol";
import {V4PositionFixture, PositionTestUSDC} from "./helpers/V4PositionFixture.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {TickBitmap} from "@uniswap/v4-core/src/libraries/TickBitmap.sol";
import {Pool} from "@uniswap/v4-core/src/libraries/Pool.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {PositionInfo} from "@uniswap/v4-periphery/src/libraries/PositionInfoLibrary.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {SlippageCheck} from "@uniswap/v4-periphery/src/libraries/SlippageCheck.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {ReentrancyLock} from "@uniswap/v4-periphery/src/base/ReentrancyLock.sol";

contract LPReceiver {
    uint256 public received;

    function onERC721Received(address, address, uint256 id, bytes calldata)
        external
        returns (bytes4)
    {
        received = id;
        return this.onERC721Received.selector;
    }
}

contract V4PositionManagerTest is V4PositionFixture {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;

    function testOfficialConstructorLinksAndMetadata() public {
        check(address(posm.poolManager()) == address(manager), "manager link");
        check(address(posm.permit2()) == address(permit2), "Permit2 link");
        check(address(posm.WETH9()) == address(weth), "WETH link");
        check(address(posm.tokenDescriptor()) == address(descriptor), "descriptor link");
        eq(posm.unsubscribeGasLimit(), 100000, "notification bound");
        check(
            address(posm).code.length <= 24576 && address(descriptor).code.length <= 24576, "EIP170"
        );
        uint256 id = mintChecked(market(true), user, user, LIQ);
        bytes memory uri = bytes(posm.tokenURI(id));
        check(uri.length > 1000 && uri[0] == 0x64, "official descriptor URI");
    }

    function testMintBothOrdersRealNftAndCoreEvents() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = market(i == 0);
            vm.recordLogs();
            uint256 id = mintChecked(m, user, user, LIQ);
            eq(id, i + 1, "monotonic tokenId");
            RouterVm.Log[] memory logs = vm.getRecordedLogs();
            bool nft;
            bool raw;
            bool position;
            for (uint256 j; j < logs.length; ++j) {
                if (logs[j].emitter == address(posm) && logs[j].topics[0] == TRANSFER_SIG) {
                    check(
                        logs[j].topics[1] == bytes32(0)
                            && address(uint160(uint256(logs[j].topics[2]))) == user,
                        "mint Transfer owner"
                    );
                    eq(uint256(logs[j].topics[3]), id, "Transfer id");
                    nft = true;
                }
                if (
                    logs[j].topics[0]
                        == keccak256("ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)")
                ) {
                    (int24 lo, int24 hi, int256 l, bytes32 salt) =
                        abi.decode(logs[j].data, (int24, int24, int256, bytes32));
                    address owner = address(uint160(uint256(logs[j].topics[2])));
                    check(
                        logs[j].emitter == address(manager) && owner == address(posm)
                            && salt == bytes32(id),
                        "core owner and salt event"
                    );
                    eqi(lo, m.lower, "event lower");
                    eqi(hi, m.upper, "event upper");
                    eqi(l, int256(uint256(LIQ)), "event L");
                    raw = true;
                }
                if (
                    logs[j].emitter == address(posm)
                        && logs[j].topics[0]
                            == keccak256(
                                "ModifyPosition(bytes32,address,int24,int24,int256,bytes32)"
                            )
                ) {
                    check(address(uint160(uint256(logs[j].topics[2]))) == user, "PosM event actor");
                    position = true;
                }
            }
            check(nft && raw && position, "all liquidity events");
        }
    }

    function increaseChecked(Market memory m, uint256 id, address caller, uint128 l) private {
        (uint256 a, uint256 b) = principal(m, l, true);
        uint256 before0 = token0(m).balanceOf(caller);
        uint256 before1 = token1(m).balanceOf(caller);
        uint128 old = posm.getPositionLiquidity(id);
        (uint160 allowed0,,) = permit2.allowance(caller, address(token0(m)), address(posm));
        (uint160 allowed1,,) = permit2.allowance(caller, address(token1(m)), address(posm));
        executePosition(
            caller,
            changePlan(m, id, l, true, SafeCast.toUint128(a), SafeCast.toUint128(b), caller),
            deadline()
        );
        eq(before0 - token0(m).balanceOf(caller), a, "increase0");
        eq(before1 - token1(m).balanceOf(caller), b, "increase1");
        (uint160 after0,,) = permit2.allowance(caller, address(token0(m)), address(posm));
        (uint160 after1,,) = permit2.allowance(caller, address(token1(m)), address(posm));
        eq(allowed0 - after0, a, "increase allowance0");
        eq(allowed1 - after1, b, "increase allowance1");
        verifyPosition(m, id, posm.ownerOf(id), old + l);
    }

    function testIncreaseBothOrdersAndPartialDecrease() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = market(i == 0);
            uint256 id = mintChecked(m, user, user, LIQ);
            increaseChecked(m, id, user, LIQ / 2);
            withdrawChecked(m, id, user, stranger, LIQ / 3, false);
            verifyPosition(m, id, user, LIQ + LIQ / 2 - LIQ / 3);
        }
    }

    function testFeesMultiLpZeroDecreaseAndNoDuplicateClaim() public {
        Market memory m = market(true);
        uint256 alice = mintChecked(m, user, user, LIQ);
        uint256 bob = mintChecked(m, stranger, stranger, LIQ / 2);
        swapFees(m, true, 1e16);
        swapFees(m, false, 30e6);
        (uint256 a0, uint256 a1) = fees(m, alice);
        (uint256 b0, uint256 b1) = fees(m, bob);
        check(a0 > 0 && a1 > 0 && b0 > 0 && b1 > 0, "both-direction fees");
        check(a0 + b0 <= 3e13 && 3e13 - a0 - b0 <= 3, "WETH fee rounding");
        check(a1 + b1 <= 90000 && 90000 - a1 - b1 <= 3, "USDC fee rounding");
        withdrawChecked(m, alice, user, user, 0, false);
        verifyPosition(m, alice, user, LIQ);
        (uint256 f0, uint256 f1) = fees(m, alice);
        eq(f0 + f1, 0, "fees checkpoint reset");
        (uint256 x, uint256 y) = withdrawChecked(m, alice, user, user, 0, false);
        eq(x + y, 0, "no duplicate collect");
        (f0, f1) = fees(m, bob);
        eq(f0, b0, "Bob fee0 isolated");
        eq(f1, b1, "Bob fee1 isolated");
        withdrawChecked(m, bob, stranger, stranger, 0, false);
    }

    function testZeroIncreaseCanCollectUsingTakePair() public {
        Market memory m = market(false);
        uint256 id = mintChecked(m, user, user, LIQ);
        swapFees(m, true, 1e16);
        (uint256 f0, uint256 f1) = fees(m, id);
        uint256 a = token0(m).balanceOf(user);
        uint256 b = token1(m).balanceOf(user);
        bytes memory payload = paired(
            Actions.INCREASE_LIQUIDITY,
            abi.encode(id, uint256(0), uint128(0), uint128(0), bytes("")),
            m,
            false,
            user
        );
        executePosition(user, payload, deadline());
        eq(token0(m).balanceOf(user) - a, f0, "zero increase fee0");
        eq(token1(m).balanceOf(user) - b, f1, "zero increase fee1");
        verifyPosition(m, id, user, LIQ);
    }

    function testIncreaseSlippageUsesPrincipalNotNetFeeCredit() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        swapFees(m, true, 1e16);
        (uint256 f0, uint256 f1) = fees(m, id);
        (uint256 a, uint256 b) = principal(m, 1e8, true);
        check(f0 > a && f1 == 0, "positive net credit despite principal input");
        bytes[] memory ps = new bytes[](3);
        ps[0] = abi.encode(id, uint256(1e8), uint128(0), SafeCast.toUint128(b), bytes(""));
        ps[1] = abi.encode(m.key.currency0);
        ps[2] = abi.encode(m.key.currency1);
        bytes memory actions =
            actionBytes(Actions.INCREASE_LIQUIDITY, Actions.CLOSE_CURRENCY, Actions.CLOSE_CURRENCY);
        rejectPosition(
            m,
            id,
            user,
            abi.encode(actions, ps),
            deadline(),
            abi.encodeWithSelector(
                SlippageCheck.MaximumAmountExceeded.selector, uint128(0), SafeCast.toUint128(a)
            )
        );
        ps[0] =
            abi.encode(id, uint256(1e8), SafeCast.toUint128(a), SafeCast.toUint128(b), bytes(""));
        uint256 before0 = token0(m).balanceOf(user);
        uint256 before1 = token1(m).balanceOf(user);
        executePosition(user, abi.encode(actions, ps), deadline());
        eq(token0(m).balanceOf(user) - before0, f0 - a, "net fee credit");
        eq(before1 - token1(m).balanceOf(user), b, "other token debt");
        verifyPosition(m, id, user, LIQ + 1e8);
        // Full requested ordering: mint -> swap -> increase -> decrease -> collect.
        withdrawChecked(m, id, user, user, LIQ / 10, false);
        swapFees(m, false, 30e6);
        withdrawChecked(m, id, user, user, 0, false);
        verifyPosition(m, id, user, LIQ + 1e8 - LIQ / 10);
    }

    function testTransferClearsApprovalAndChangesControl() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        swapFees(m, true, 1e16);
        vm.prank(user);
        posm.approve(other, id);
        vm.prank(other);
        posm.transferFrom(user, stranger, id);
        check(posm.getApproved(id) == address(0), "approval cleared");
        verifyPosition(m, id, stranger, LIQ);
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, 0, false, 0, 0, user),
            deadline(),
            abi.encodeWithSelector(IPositionManager.NotApproved.selector, user)
        );
        rejectPosition(
            m,
            id,
            other,
            burnPlan(m, id, 0, 0, other),
            deadline(),
            abi.encodeWithSelector(IPositionManager.NotApproved.selector, other)
        );
        (uint256 f0, uint256 f1) = withdrawChecked(m, id, stranger, stranger, 0, false);
        check(f0 + f1 > 0, "uncollected fees follow NFT to new owner");
        increaseChecked(m, id, stranger, LIQ / 10);
        withdrawChecked(m, id, stranger, stranger, LIQ + LIQ / 10, true);
        expectBurned(id);
    }

    function testApprovedOperatorCanChooseRecipientAndRevocationStopsIt() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        vm.prank(user);
        posm.setApprovalForAll(other, true);
        increaseChecked(m, id, other, LIQ / 2); // Operator funds itself, owner stays Alice.
        withdrawChecked(m, id, other, other, LIQ / 3, false); // Official approval grants value movement to chosen recipient.
        vm.prank(user);
        posm.setApprovalForAll(other, false);
        rejectPosition(
            m,
            id,
            other,
            burnPlan(m, id, 0, 0, other),
            deadline(),
            abi.encodeWithSelector(IPositionManager.NotApproved.selector, other)
        );
        verifyPosition(m, id, user, LIQ + LIQ / 2 - LIQ / 3);
    }

    function testSafeTransferAndUnsafeRecipientRollback() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        bytes32 before = positionSnapshot(m, id);
        expectRevert(
            user,
            address(posm),
            abi.encodeWithSignature(
                "safeTransferFrom(address,address,uint256)", user, address(this), id
            ),
            bytes(""),
            "unsafe receiver without callback"
        );
        check(positionSnapshot(m, id) == before, "safe transfer rollback");
        LPReceiver receiver = new LPReceiver();
        vm.prank(user);
        posm.safeTransferFrom(user, address(receiver), id);
        eq(receiver.received(), id, "receiver id");
        verifyPosition(m, id, address(receiver), LIQ);
        // Official mint uses _mint, not _safeMint: receiver validation is a builder duty.
        mintChecked(m, user, address(this), LIQ);
    }

    function testBurnPrincipalAndUncollectedFeesBothOrders() public {
        for (uint256 i; i < 2; ++i) {
            Market memory m = market(i == 0);
            uint256 id = mintChecked(m, user, user, LIQ);
            swapFees(m, true, 1e16);
            withdrawChecked(m, id, user, stranger, LIQ, true);
            expectBurned(id);
            eq(reader.getLiquidity(m.id), 0, "all active liquidity removed");
            (uint128 raw,,) = IPoolManager(address(manager))
                .getPositionInfo(m.id, address(posm), m.lower, m.upper, bytes32(id));
            eq(raw, 0, "burned core liquidity");
        }
    }

    function expectBurned(uint256 id) private {
        expectRevert(
            user,
            address(posm),
            abi.encodeWithSignature("ownerOf(uint256)", id),
            stringError("NOT_MINTED"),
            "burned NFT"
        );
        eq(PositionInfo.unwrap(posm.positionInfo(id)), 0, "position info cleared");
    }

    function testFullDecreaseKeepsNftThenEmptyBurn() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        withdrawChecked(m, id, user, user, LIQ, false);
        verifyPosition(m, id, user, 0);
        withdrawChecked(m, id, user, user, 0, true);
        expectBurned(id);
    }

    function testPositionSaltAndPoolIsolation() public {
        Market memory m = market(true);
        uint256 a = mintChecked(m, user, user, LIQ);
        uint256 b = mintChecked(m, stranger, stranger, LIQ / 2);
        Market memory opposite = market(false);
        uint256 c = mintChecked(opposite, user, user, LIQ / 3);
        withdrawChecked(m, a, user, user, LIQ, true);
        verifyPosition(m, b, stranger, LIQ / 2);
        verifyPosition(opposite, c, user, LIQ / 3);
        eq(reader.getLiquidity(m.id), LIQ / 2, "same range different salts isolated");
    }

    function testUnauthorizedIncreaseDecreaseCollectBurn() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        swapFees(m, true, 1e16);
        bytes[4] memory plans = [
            changePlan(m, id, 1, true, 0, 0, stranger),
            changePlan(m, id, 1, false, 0, 0, stranger),
            changePlan(m, id, 0, false, 0, 0, stranger),
            burnPlan(m, id, 0, 0, stranger)
        ];
        for (uint256 i; i < 4; ++i) {
            rejectPosition(
                m,
                id,
                stranger,
                plans[i],
                deadline(),
                abi.encodeWithSelector(IPositionManager.NotApproved.selector, stranger)
            );
        }
        expectRevert(
            stranger,
            address(posm),
            abi.encodeWithSignature("transferFrom(address,address,uint256)", user, stranger, id),
            stringError("NOT_AUTHORIZED"),
            "unauthorized NFT transfer"
        );
        verifyPosition(m, id, user, LIQ);
    }

    function testMintCannotSpendVictimAllowanceAndRecipientGiftIsExplicit() public {
        Market memory m = market(true);
        rejectPosition(
            m,
            1,
            user,
            mintPlan(m, LIQ, type(uint128).max, type(uint128).max, address(0)),
            deadline(),
            stringError("INVALID_RECIPIENT")
        );
        vm.prank(stranger);
        permit2.approve(address(token0(m)), address(posm), 0, u48(deadline()));
        rejectPosition(
            m,
            1,
            stranger,
            mintPlan(m, LIQ, type(uint128).max, type(uint128).max, stranger),
            deadline(),
            abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, uint256(0))
        );
        approvePosm(stranger);
        mintChecked(m, stranger, user, LIQ); // Caller pays; explicit recipient gets ownership.
    }

    function testWrongSpenderAndRevokedAllowance() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        vm.prank(user);
        permit2.approve(address(token1(m)), address(posm), 0, u48(deadline()));
        approveRouter(user, token1(m), 1e12, deadline());
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, LIQ / 2, true, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, uint256(0))
        );
        approvePosm(user);
        increaseChecked(m, id, user, LIQ / 2);
        vm.prank(user);
        token1(m).approve(address(permit2), 0);
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, 1e12, true, type(uint128).max, type(uint128).max, user),
            deadline(),
            stringError("TRANSFER_FROM_FAILED")
        );
    }

    function testPermit2ExpirationAndTransactionDeadline() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        vm.prank(user);
        permit2.approve(address(token1(m)), address(posm), SafeCast.toUint160(CAP), 999);
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, LIQ / 2, true, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(IAllowanceTransfer.AllowanceExpired.selector, uint256(999))
        );
        approvePosm(user);
        rejectPosition(
            m,
            id,
            user,
            burnPlan(m, id, 0, 0, user),
            999,
            abi.encodeWithSelector(IPositionManager.DeadlinePassed.selector, uint256(999))
        );
        executePosition(user, changePlan(m, id, 0, false, 0, 0, user), 1000); // equality accepted
    }

    function testInsufficientBalanceRollsBackMintAndIncrease() public {
        Market memory m = market(true);
        uint256 own = token1(m).balanceOf(user);
        vm.prank(user);
        token1(m).transfer(other, own);
        rejectPosition(
            m,
            1,
            user,
            mintPlan(m, LIQ, type(uint128).max, type(uint128).max, user),
            deadline(),
            stringError("TRANSFER_FROM_FAILED")
        );
        fund(user, 0, 10_000_000e6);
        uint256 id = mintChecked(m, user, user, LIQ);
        own = token1(m).balanceOf(user);
        vm.prank(user);
        token1(m).transfer(other, own);
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, LIQ / 2, true, type(uint128).max, type(uint128).max, user),
            deadline(),
            stringError("TRANSFER_FROM_FAILED")
        );
    }

    function testMintIncreaseAndBurnSlippageAreAtomic() public {
        Market memory m = market(true);
        (uint256 a, uint256 b) = principal(m, LIQ, true);
        rejectPosition(
            m,
            1,
            user,
            mintPlan(m, LIQ, SafeCast.toUint128(a - 1), SafeCast.toUint128(b), user),
            deadline(),
            abi.encodeWithSelector(
                    SlippageCheck.MaximumAmountExceeded.selector,
                    SafeCast.toUint128(a - 1),
                    SafeCast.toUint128(a)
                )
        );
        uint256 id = mintChecked(m, user, user, LIQ);
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, LIQ, true, SafeCast.toUint128(a), SafeCast.toUint128(b - 1), user),
            deadline(),
            abi.encodeWithSelector(
                SlippageCheck.MaximumAmountExceeded.selector,
                SafeCast.toUint128(b - 1),
                SafeCast.toUint128(b)
            )
        );
        (a, b) = principal(m, LIQ / 2, false);
        rejectPosition(
            m,
            id,
            user,
            changePlan(m, id, LIQ / 2, false, SafeCast.toUint128(a + 1), 0, user),
            deadline(),
            abi.encodeWithSelector(
                    SlippageCheck.MinimumAmountInsufficient.selector,
                    SafeCast.toUint128(a + 1),
                    SafeCast.toUint128(a)
                )
        );
        (a, b) = principal(m, LIQ, false);
        rejectPosition(
            m,
            id,
            user,
            burnPlan(m, id, 0, SafeCast.toUint128(b + 1), user),
            deadline(),
            abi.encodeWithSelector(
                SlippageCheck.MinimumAmountInsufficient.selector,
                SafeCast.toUint128(b + 1),
                SafeCast.toUint128(b)
            )
        );
    }

    function testInvalidIdsAndBurnTwice() public {
        Market memory m = market(true);
        rejectPosition(
            m,
            999,
            user,
            changePlan(m, 999, 1, true, 0, 0, user),
            deadline(),
            stringError("NOT_MINTED")
        );
        rejectPosition(
            m, 999, user, burnPlan(m, 999, 0, 0, user), deadline(), stringError("NOT_MINTED")
        );
        uint256 id = mintChecked(m, user, user, LIQ);
        withdrawChecked(m, id, user, user, LIQ, true);
        rejectPosition(
            m, id, user, burnPlan(m, id, 0, 0, user), deadline(), stringError("NOT_MINTED")
        );
        eq(mintChecked(m, user, user, LIQ), id + 1, "no burned id reuse");
    }

    function testTickAndPoolKeyErrorsRollbackNftMint() public {
        Market memory m = market(true);
        Market memory bad = market(true);
        bad.lower++;
        rejectPosition(
            bad,
            1,
            user,
            mintPlan(bad, LIQ, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(TickBitmap.TickMisaligned.selector, bad.lower, SPACING)
        );
        bad = market(true);
        bad.lower = bad.upper;
        rejectPosition(
            bad,
            1,
            user,
            mintPlan(bad, LIQ, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(Pool.TicksMisordered.selector, bad.lower, bad.upper)
        );
        bad = market(true);
        bad.lower = TickMath.MIN_TICK - 1;
        rejectPosition(
            bad,
            1,
            user,
            mintPlan(bad, LIQ, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(Pool.TickLowerOutOfBounds.selector, bad.lower)
        );
        bad = market(true);
        bad.key.fee = 500;
        bad.id = bad.key.toId();
        rejectPosition(
            bad,
            1,
            user,
            mintPlan(bad, LIQ, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(Pool.PoolNotInitialized.selector)
        );
        bad = m;
        (bad.key.currency0, bad.key.currency1) = (bad.key.currency1, bad.key.currency0);
        bad.id = bad.key.toId();
        rejectPosition(
            bad,
            1,
            user,
            mintPlan(bad, LIQ, type(uint128).max, type(uint128).max, user),
            deadline(),
            abi.encodeWithSelector(Pool.PoolNotInitialized.selector)
        );
    }

    function testMissingSettlementRollsBackAndCallbackAuthentication() public {
        Market memory m = market(true);
        bytes[] memory params = new bytes[](1);
        params[0] = abi.encode(
            m.key,
            m.lower,
            m.upper,
            uint256(LIQ),
            type(uint128).max,
            type(uint128).max,
            user,
            bytes("")
        );
        rejectPosition(
            m,
            1,
            user,
            abi.encode(abi.encodePacked(b1(Actions.MINT_POSITION)), params),
            deadline(),
            abi.encodeWithSelector(IPoolManager.CurrencyNotSettled.selector)
        );
        expectRevert(
            user,
            address(posm),
            abi.encodeWithSignature("unlockCallback(bytes)", bytes("")),
            abi.encodeWithSignature("NotPoolManager()"),
            "callback sender"
        );
    }

    function testReentrantPaymentIsBlockedWithoutWeakeningSuccessfulMint() public {
        Market memory m = market(true);
        PositionTestUSDC(address(m.usdc)).configure(posm, true, false);
        mintChecked(m, user, user, LIQ);
        check(
            PositionTestUSDC(address(m.usdc)).callbackError()
                == keccak256(abi.encodeWithSelector(ReentrancyLock.ContractLocked.selector)),
            "reentry lock evidence"
        );
    }

    function testSecondOutputFailureRollsBackBurnAndFees() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, user, user, LIQ);
        swapFees(m, true, 1e16);
        PositionTestUSDC(address(m.usdc)).configure(posm, false, true);
        bytes memory wrapped = abi.encodeWithSelector(
            CustomRevert.WrappedError.selector,
            address(m.usdc),
            bytes4(keccak256("transfer(address,uint256)")),
            abi.encode(false),
            abi.encodePacked(CurrencyLibrary.ERC20TransferFailed.selector)
        );
        rejectPosition(m, id, user, burnPlan(m, id, 0, 0, user), deadline(), wrapped);
        verifyPosition(m, id, user, LIQ);
        PositionTestUSDC(address(m.usdc)).configure(posm, false, false);
        withdrawChecked(m, id, user, user, LIQ, true);
        expectBurned(id);
    }

    function testTwoRangePresetsInRangeAndOneSidedPosition() public {
        Market memory m = market(true);
        uint256 a = mintChecked(m, user, user, LIQ);
        Market memory outside = market(true);
        outside.lower = m.upper + 60;
        outside.upper = outside.lower + 1200;
        (uint256 p0, uint256 p1) = principal(outside, LIQ / 2, true);
        check(p0 > 0 && p1 == 0, "one-sided range");
        uint256 b = mintChecked(outside, stranger, stranger, LIQ / 2);
        eq(reader.getLiquidity(m.id), LIQ, "out of range not active");
        swapFees(m, true, 1e16);
        (p0, p1) = fees(outside, b);
        eq(p0 + p1, 0, "out of range no swap fee");
        withdrawChecked(outside, b, stranger, stranger, LIQ / 2, true);
        verifyPosition(m, a, user, LIQ);
    }

    function testFuzzExplicitLiquidityLifecycle(uint64 raw, bool reverse) public {
        Market memory m = market(!reverse);
        uint128 l = SafeCast.toUint128(1e12 + uint256(raw) % 1e16);
        uint256 id = mintChecked(m, user, user, l);
        increaseChecked(m, id, user, l / 2);
        withdrawChecked(m, id, user, stranger, l / 3, false);
        verifyPosition(m, id, user, l + l / 2 - l / 3);
        vm.prank(user);
        posm.transferFrom(user, stranger, id);
        withdrawChecked(m, id, stranger, stranger, l + l / 2 - l / 3, true);
        expectBurned(id);
    }

    function testGasAndExactLifecycleEvidence() public {
        Market memory m = market(true);
        (uint256 a, uint256 b) = principal(m, LIQ, true);
        uint256 id = mintChecked(m, user, user, LIQ);
        emit log_named_uint("mint gas", lastGas);
        emit log_named_uint("tokenId", id);
        emit log_named_uint("mint WETH raw", a);
        emit log_named_uint("mint MockUSDC raw", b);
        increaseChecked(m, id, user, LIQ / 2);
        emit log_named_uint("increase gas", lastGas);
        withdrawChecked(m, id, user, user, LIQ / 3, false);
        emit log_named_uint("decrease gas", lastGas);
        swapFees(m, true, 1e16);
        (a, b) = withdrawChecked(m, id, user, user, 0, false);
        emit log_named_uint("collect gas", lastGas);
        emit log_named_uint("fee WETH raw", a);
        emit log_named_uint("fee MockUSDC raw", b);
        vm.prank(user);
        uint256 before = gasleft();
        posm.transferFrom(user, stranger, id);
        emit log_named_uint("transfer gas", before - gasleft());
        (a, b) = withdrawChecked(m, id, stranger, stranger, LIQ + LIQ / 2 - LIQ / 3, true);
        emit log_named_uint("burn gas", lastGas);
        emit log_named_uint("burn WETH raw", a);
        emit log_named_uint("burn MockUSDC raw", b);
        expectBurned(id);
    }
}
