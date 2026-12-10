// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4PositionActors} from "./helpers/V4PositionActors.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {BalanceDelta, BalanceDeltaLibrary} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {ISubscriber} from "@uniswap/v4-periphery/src/interfaces/ISubscriber.sol";
import {INotifier} from "@uniswap/v4-periphery/src/interfaces/INotifier.sol";
import {ReentrancyLock} from "@uniswap/v4-periphery/src/base/ReentrancyLock.sol";
import {PositionInfo} from "@uniswap/v4-periphery/src/libraries/PositionInfoLibrary.sol";

/// @dev Test-only subscriber with switchable behaviour. Its controller (e.g. a malicious operator)
/// can flip the mode after subscribing. Hostile modes revert with exactly 32 bytes so the wrapped
/// PosM error is byte-exact; BurnGas spins until out of gas.
contract ModeSubscriber is ISubscriber {
    enum Mode {
        Honest,
        Revert,
        BurnGas,
        Reenter
    }

    PositionManager private immutable posm;
    address private immutable controller;
    Mode public mode;
    uint256 public subscribes;
    uint256 public unsubscribes;
    uint256 public modifies;
    uint256 public burns;
    int256 public lastChange;
    int256 public lastFees0;
    int256 public lastFees1;
    address public lastBurnOwner;
    uint256 public lastBurnLiquidity;
    bytes public reentryModify;
    bytes public reentryTransfer;
    bytes public reentryUnsubscribe;

    constructor(PositionManager posm_, address controller_) {
        posm = posm_;
        controller = controller_;
    }

    function setMode(Mode m) external {
        require(msg.sender == controller, "not controller");
        mode = m;
    }

    function hostile() private view {
        if (mode == Mode.Revert) {
            assembly ("memory-safe") {
                mstore(0, 0xdead)
                revert(0, 32)
            }
        }
        if (mode == Mode.BurnGas) {
            while (true) {}
        }
    }

    function notifySubscribe(uint256, bytes memory) external {
        require(msg.sender == address(posm), "only posm");
        hostile();
        subscribes++;
    }

    function notifyUnsubscribe(uint256) external {
        require(msg.sender == address(posm), "only posm");
        hostile();
        unsubscribes++;
    }

    function notifyBurn(uint256, address owner, PositionInfo, uint256 liquidity, BalanceDelta fees)
        external
    {
        require(msg.sender == address(posm), "only posm");
        hostile();
        burns++;
        lastBurnOwner = owner;
        lastBurnLiquidity = liquidity;
        lastFees0 = BalanceDeltaLibrary.amount0(fees);
        lastFees1 = BalanceDeltaLibrary.amount1(fees);
    }

    function notifyModifyLiquidity(uint256 tokenId, int256 change, BalanceDelta fees) external {
        require(msg.sender == address(posm), "only posm");
        hostile();
        if (mode == Mode.Reenter) {
            bytes[] memory none = new bytes[](0);
            try posm.modifyLiquidities(abi.encode(bytes(""), none), block.timestamp) {}
            catch (bytes memory e) {
                reentryModify = e;
            }
            try posm.transferFrom(posm.ownerOf(tokenId), address(this), tokenId) {}
            catch (bytes memory e) {
                reentryTransfer = e;
            }
            try posm.unsubscribe(tokenId) {}
            catch (bytes memory e) {
                reentryUnsubscribe = e;
            }
        }
        modifies++;
        lastChange = change;
        lastFees0 = BalanceDeltaLibrary.amount0(fees);
        lastFees1 = BalanceDeltaLibrary.amount1(fees);
    }
}

/// P3-01R S1: official PositionManager Notifier (pinned periphery 545a5d2a) under honest, reverting,
/// gas-burning and reentrant subscribers. Central question: can the legitimate owner always
/// recover control and value? Classification is per test (temporary DoS / user-recoverable /
/// insufficient gas / unauthorized).
contract V4PositionSubscriberTest is V4PositionActors {
    using TransientStateLibrary for IPoolManager;

    bytes32 private constant DEAD = bytes32(uint256(0xdead));

    function wrapped(address sub, bytes4 hook, bytes memory reason, bytes4 context)
        private
        pure
        returns (bytes memory)
    {
        return abi.encodeWithSelector(
            CustomRevert.WrappedError.selector, sub, hook, reason, abi.encodePacked(context)
        );
    }

    function subscribeAs(address who, uint256 id, address sub) private {
        vm.prank(who);
        posm.subscribe(id, sub, "");
    }

    function sub0(address controller) private returns (ModeSubscriber) {
        return new ModeSubscriber(posm, controller);
    }

    function testSubscribeAuthorizationAndErrorPaths() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        uint256 id2 = mintChecked(m, alice, alice, LIQ);
        ModeSubscriber s = sub0(mallory);
        expectRevert(
            mallory,
            address(posm),
            abi.encodeCall(posm.subscribe, (id, address(s), "")),
            abi.encodeWithSelector(IPositionManager.NotApproved.selector, mallory),
            "stranger cannot subscribe"
        );
        expectRevert(
            alice,
            address(posm),
            abi.encodeCall(posm.subscribe, (id, bob, "")),
            abi.encodeWithSelector(INotifier.NoCodeSubscriber.selector),
            "EOA subscriber"
        );
        expectRevert(
            alice,
            address(posm),
            abi.encodeCall(posm.unsubscribe, (id)),
            abi.encodeWithSelector(INotifier.NotSubscribed.selector),
            "nothing to unsubscribe"
        );
        vm.prank(mallory);
        s.setMode(ModeSubscriber.Mode.Revert);
        expectRevert(
            alice,
            address(posm),
            abi.encodeCall(posm.subscribe, (id, address(s), "")),
            wrapped(
                address(s),
                ISubscriber.notifySubscribe.selector,
                abi.encode(DEAD),
                INotifier.SubscriptionReverted.selector
            ),
            "subscriber refuses"
        );
        check(address(posm.subscriber(id)) == address(0), "refused subscription rolled back");
        // A single-token approvee may subscribe (onlyIfApproved), the owner may too.
        vm.prank(mallory);
        s.setMode(ModeSubscriber.Mode.Honest);
        vm.prank(alice);
        posm.approve(carol, id);
        subscribeAs(carol, id, address(s));
        check(address(posm.subscriber(id)) == address(s) && s.subscribes() == 1, "subscribed");
        expectRevert(
            alice,
            address(posm),
            abi.encodeCall(posm.subscribe, (id, address(s), "")),
            abi.encodeWithSelector(INotifier.AlreadySubscribed.selector, id, address(s)),
            "already subscribed"
        );
        expectRevert(
            mallory,
            address(posm),
            abi.encodeCall(posm.unsubscribe, (id)),
            abi.encodeWithSelector(IPositionManager.NotApproved.selector, mallory),
            "stranger cannot unsubscribe"
        );
        subscribeAs(alice, id2, address(s)); // one subscriber contract may watch many ids
        eq(s.subscribes(), 2, "second id subscribed");
    }

    function testHonestSubscriberReceivesExactNotifications() public {
        Market memory m = market(false);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        ModeSubscriber s = sub0(alice);
        subscribeAs(alice, id, address(s));
        (uint256 a, uint256 b) = principal(m, LIQ / 4, true);
        executePosition(
            alice,
            changePlan(m, id, LIQ / 4, true, SafeCast.toUint128(a), SafeCast.toUint128(b), alice),
            deadline()
        );
        eq(s.modifies(), 1, "increase notified");
        eqi(s.lastChange(), SafeCast.toInt256(uint256(LIQ / 4)), "liquidity change +L");
        swapFees(m, true, 3 ether);
        (uint256 f0, uint256 f1) = fees(m, id);
        check(f0 + f1 > 0, "fees accrued");
        withdrawChecked(m, id, alice, alice, 0, false); // collect
        eq(s.modifies(), 2, "collect notified");
        eqi(s.lastChange(), 0, "collect is a zero liquidity change");
        eqi(s.lastFees0(), SafeCast.toInt256(f0), "collect notification carries fees0");
        eqi(s.lastFees1(), SafeCast.toInt256(f1), "collect notification carries fees1");
        uint128 l = LIQ + LIQ / 4;
        withdrawChecked(m, id, alice, alice, l / 3, false);
        eqi(s.lastChange(), -SafeCast.toInt256(uint256(l / 3)), "decrease notified -L");
        withdrawChecked(m, id, alice, alice, l - l / 3, true);
        eq(s.burns(), 1, "burn notified");
        check(s.lastBurnOwner() == alice, "burn owner");
        eq(s.lastBurnLiquidity(), l - l / 3, "burn liquidity");
        check(address(posm.subscriber(id)) == address(0), "subscriber cleared on burn");
    }

    /// Owner Alice granted Carol ApprovalForAll; Carol installs a subscriber she controls and then
    /// turns it hostile. Classification: TEMPORARY, USER-RECOVERABLE denial of service.
    function testOperatorInstalledRevertingSubscriberIsRecoverableByOwner() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        vm.prank(alice);
        posm.setApprovalForAll(carol, true);
        ModeSubscriber s = sub0(carol);
        subscribeAs(carol, id, address(s));
        vm.prank(alice);
        posm.setApprovalForAll(carol, false); // revoking the operator does NOT remove it
        vm.prank(carol);
        s.setMode(ModeSubscriber.Mode.Revert);
        swapFees(m, false, 9_000e6);
        bytes memory modifyBlocked = wrapped(
            address(s),
            ISubscriber.notifyModifyLiquidity.selector,
            abi.encode(DEAD),
            INotifier.ModifyLiquidityNotificationReverted.selector
        );
        (uint256 a, uint256 b) = principal(m, SMALLL, true);
        rejectPosition(
            m,
            id,
            alice,
            changePlan(m, id, SMALLL, true, SafeCast.toUint128(a), SafeCast.toUint128(b), alice),
            deadline(),
            modifyBlocked
        );
        rejectPosition(m, id, alice, collectPlan(m, id, alice), deadline(), modifyBlocked);
        rejectPosition(
            m, id, alice, changePlan(m, id, LIQ / 2, false, 0, 0, alice), deadline(), modifyBlocked
        );
        rejectPosition(
            m,
            id,
            alice,
            burnPlan(m, id, 0, 0, alice),
            deadline(),
            wrapped(
                address(s),
                ISubscriber.notifyBurn.selector,
                abi.encode(DEAD),
                INotifier.BurnNotificationReverted.selector
            )
        );
        // Recovery: unsubscribe swallows the hostile notifyUnsubscribe (try/catch, gas-capped).
        vm.prank(alice);
        posm.unsubscribe(id);
        check(address(posm.subscriber(id)) == address(0), "owner removed the subscriber");
        eq(s.unsubscribes(), 0, "hostile unsubscribe hook reverted but was ignored");
        (uint256 f0, uint256 f1) = withdrawChecked(m, id, alice, alice, 0, false);
        check(f0 + f1 > 0, "owner collects the fees accrued during the DoS");
        withdrawChecked(m, id, alice, alice, LIQ, true);
        check(!posmOwnerExists(id), "owner recovered and closed the position");
    }

    function posmOwnerExists(uint256 id) private view returns (bool ok) {
        (ok,) = address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
    }

    uint128 private constant SMALLL = 1e15;

    /// Gas-burning subscriber: modify paths fail (the subscriber eats the forwarded gas), the
    /// unsubscribe path needs >= unsubscribeGasLimit gas left (GasLimitTooLow otherwise) and then
    /// succeeds with the subscriber's stipend capped. Classification: user-recoverable, needs gas.
    function testGasBurningSubscriberAndUnsubscribeGasFloor() public {
        Market memory m = market(false);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        ModeSubscriber s = sub0(alice);
        subscribeAs(alice, id, address(s));
        vm.prank(alice);
        s.setMode(ModeSubscriber.Mode.BurnGas);
        bytes32 before = positionSnapshot(m, id);
        vm.prank(alice);
        (bool ok, bytes memory reason) = address(posm).call{gas: 5_000_000}(
            abi.encodeCall(posm.modifyLiquidities, (collectPlan(m, id, alice), deadline()))
        );
        check(!ok, "collect blocked by gas-burning subscriber");
        check(
            keccak256(reason)
                == keccak256(
                    wrapped(
                        address(s),
                        ISubscriber.notifyModifyLiquidity.selector,
                        "",
                        INotifier.ModifyLiquidityNotificationReverted.selector
                    )
                ),
            "out-of-gas subscriber surfaces as wrapped empty revert"
        );
        check(positionSnapshot(m, id) == before, "rolled back");
        eq(posm.unsubscribeGasLimit(), 100000, "fixture unsubscribe gas limit");
        vm.prank(alice);
        (ok, reason) = address(posm).call{gas: 100_000}(abi.encodeCall(posm.unsubscribe, (id)));
        check(!ok, "unsubscribe with too little gas");
        check(
            keccak256(reason)
                == keccak256(abi.encodeWithSelector(INotifier.GasLimitTooLow.selector)),
            "GasLimitTooLow"
        );
        check(address(posm.subscriber(id)) == address(s), "still subscribed after failed attempt");
        vm.prank(alice);
        uint256 g = gasleft();
        posm.unsubscribe{gas: 1_000_000}(id);
        uint256 used = g - gasleft();
        check(used > 100000 && used < 400000, "stipend fully burned but capped");
        withdrawChecked(m, id, alice, alice, LIQ, true);
    }

    /// Transfer always unsubscribes, and a hostile subscriber cannot block it (try/catch).
    function testTransferDropsHostileSubscriber() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        ModeSubscriber s = sub0(mallory);
        subscribeAs(alice, id, address(s));
        vm.prank(mallory);
        s.setMode(ModeSubscriber.Mode.Revert);
        vm.prank(alice);
        posm.transferFrom(alice, bob, id);
        check(address(posm.subscriber(id)) == address(0), "transfer unsubscribed");
        verifyPosition(m, id, bob, LIQ);
        withdrawChecked(m, id, bob, bob, LIQ / 2, false);
        withdrawChecked(m, id, bob, bob, LIQ - LIQ / 2, true);
    }

    /// Reentrant subscriber: every attempt to re-enter PosM from a notification is rejected by the
    /// pinned locks; the outer operation completes with exact amounts.
    function testReentrantSubscriberIsLockedOut() public {
        Market memory m = market(false);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        ModeSubscriber s = sub0(alice);
        subscribeAs(alice, id, address(s));
        vm.prank(alice);
        s.setMode(ModeSubscriber.Mode.Reenter);
        swapFees(m, true, 2 ether);
        withdrawChecked(m, id, alice, alice, LIQ / 2, false);
        check(
            keccak256(s.reentryModify())
                == keccak256(abi.encodeWithSelector(ReentrancyLock.ContractLocked.selector)),
            "modifyLiquidities re-entry: ContractLocked"
        );
        check(
            keccak256(s.reentryTransfer())
                == keccak256(
                    abi.encodeWithSelector(IPositionManager.PoolManagerMustBeLocked.selector)
                ),
            "transfer during unlock: PoolManagerMustBeLocked"
        );
        check(
            keccak256(s.reentryUnsubscribe())
                == keccak256(
                    abi.encodeWithSelector(IPositionManager.PoolManagerMustBeLocked.selector)
                ),
            "unsubscribe during unlock: PoolManagerMustBeLocked"
        );
        verifyPosition(m, id, alice, LIQ - LIQ / 2);
        eq(posm.balanceOf(address(s)), 0, "subscriber gained no NFT");
        check(!IPoolManager(address(manager)).isUnlocked(), "manager relocked");
    }
}
