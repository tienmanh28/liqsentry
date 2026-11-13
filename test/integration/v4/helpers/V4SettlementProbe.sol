// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IERC20Minimal} from "@uniswap/v4-core/src/interfaces/external/IERC20Minimal.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BalanceDelta, toBalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";

/// @dev TEST-ONLY explicit unlock/settlement probe. It pays from its OWN token inventory (never
/// transferFrom a user), is owner-gated, and deliberately includes INCORRECT settlement modes so
/// tests can prove the official PoolManager rejects them. It is not a router and not production code.
contract V4SettlementProbe is IUnlockCallback {
    using TransientStateLibrary for IPoolManager;

    enum Mode {
        Correct, // swap -> sync -> transfer -> settle -> take
        NoSettle, // swap only
        PayInputOnly, // settle input, never take output
        Underpay, // settle input - 1
        TakeExtraOutput, // take output + 1
        TakeWithoutEntitlement, // take without any swap credit
        TransferWithoutSync, // transfer -> settle (no sync)
        SyncAfterTransfer, // transfer -> sync -> settle
        DoubleSettle, // one payment, settle called twice
        DoubleSettleThenTakeExtra, // as above, then withdraw the payment again
        NestedUnlock // re-enter unlock from inside the callback
    }

    /// Observed transient PoolManager accounting at each settlement step (Correct/DoubleSettle).
    struct Trace {
        int256 inputDeltaAfterSwap;
        int256 outputDeltaAfterSwap;
        uint256 openDeltasAfterSwap;
        uint256 managerInputBeforeTransfer;
        address syncedCurrency;
        uint256 syncedReserves;
        uint256 paid;
        uint256 secondPaid;
        int256 inputDeltaAfterSettle;
        uint256 openDeltasAfterSettle;
        int256 outputDeltaAfterTake;
        uint256 openDeltasAfterTake;
    }

    IPoolManager public immutable manager;
    address public immutable owner;
    Trace private trace;

    error NotPoolManager(address caller);
    error NotOwner(address caller);
    error TokenTransferFailed();

    constructor(IPoolManager manager_) {
        manager = manager_;
        owner = msg.sender;
    }

    function run(Mode mode, PoolKey calldata key, SwapParams calldata params, address recipient)
        external
        returns (BalanceDelta)
    {
        if (msg.sender != owner) revert NotOwner(msg.sender);
        delete trace;
        return abi.decode(manager.unlock(abi.encode(mode, key, params, recipient)), (BalanceDelta));
    }

    function lastTrace() external view returns (Trace memory) {
        return trace;
    }

    function unlockCallback(bytes calldata raw) external returns (bytes memory) {
        if (msg.sender != address(manager)) revert NotPoolManager(msg.sender);
        (Mode mode, PoolKey memory key, SwapParams memory params, address recipient) =
            abi.decode(raw, (Mode, PoolKey, SwapParams, address));
        (Currency input, Currency output) =
            params.zeroForOne ? (key.currency0, key.currency1) : (key.currency1, key.currency0);

        if (mode == Mode.NestedUnlock) manager.unlock(""); // must revert AlreadyUnlocked
        if (mode == Mode.TakeWithoutEntitlement) {
            // |amountSpecified| is reused as the requested withdrawal; no swap credit exists.
            manager.take(output, recipient, uint256(-params.amountSpecified));
            return abi.encode(toBalanceDelta(0, 0));
        }

        BalanceDelta delta = manager.swap(key, params, "");
        int128 inDelta = params.zeroForOne ? delta.amount0() : delta.amount1();
        int128 outDelta = params.zeroForOne ? delta.amount1() : delta.amount0();
        trace.inputDeltaAfterSwap = manager.currencyDelta(address(this), input);
        trace.outputDeltaAfterSwap = manager.currencyDelta(address(this), output);
        trace.openDeltasAfterSwap = manager.getNonzeroDeltaCount();
        if (mode == Mode.NoSettle) return abi.encode(delta);

        uint256 owed = uint256(SafeCast.toUint128(-inDelta)); // exact input => negative input delta
        uint256 payment = mode == Mode.Underpay ? owed - 1 : owed;
        if (mode == Mode.TransferWithoutSync) {
            pay(input, payment);
            trace.paid = manager.settle();
        } else if (mode == Mode.SyncAfterTransfer) {
            pay(input, payment);
            manager.sync(input);
            trace.paid = manager.settle();
        } else {
            trace.managerInputBeforeTransfer = input.balanceOf(address(manager));
            manager.sync(input);
            trace.syncedCurrency = Currency.unwrap(manager.getSyncedCurrency());
            trace.syncedReserves = manager.getSyncedReserves();
            pay(input, payment);
            trace.paid = manager.settle();
            if (mode == Mode.DoubleSettle || mode == Mode.DoubleSettleThenTakeExtra) {
                trace.secondPaid = manager.settle();
            }
        }
        trace.inputDeltaAfterSettle = manager.currencyDelta(address(this), input);
        trace.openDeltasAfterSettle = manager.getNonzeroDeltaCount();
        if (mode == Mode.PayInputOnly) return abi.encode(delta);

        uint256 entitled = uint256(SafeCast.toUint128(outDelta));
        uint256 withdrawal = mode == Mode.TakeExtraOutput ? entitled + 1 : entitled;
        if (withdrawal > 0) manager.take(output, recipient, withdrawal);
        if (mode == Mode.DoubleSettleThenTakeExtra) manager.take(input, recipient, owed);
        trace.outputDeltaAfterTake = manager.currencyDelta(address(this), output);
        trace.openDeltasAfterTake = manager.getNonzeroDeltaCount();
        return abi.encode(delta);
    }

    function pay(Currency currency, uint256 amount) private {
        if (!IERC20Minimal(Currency.unwrap(currency)).transfer(address(manager), amount)) {
            revert TokenTransferFailed();
        }
    }
}
