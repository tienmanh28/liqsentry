// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IERC20Minimal} from "@uniswap/v4-core/src/interfaces/external/IERC20Minimal.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";

/// @dev LAB-ONLY (local Anvil / Foundry EVM) liquidity seeder. Replaces the unauthenticated
/// upstream PoolModifyLiquidityTest for P2-03 seeding (P201-O2):
/// - only the immutable `owner` may seed, and tokens are pulled ONLY from `owner`;
/// - only the PoolManager may enter the unlock callback;
/// - add-only: any positive (credit) delta reverts, and there is NO removal function, so the
///   seeded position (owned in core by THIS contract) is permanently locked.
/// It is NOT a PositionManager, has no LP NFT, and must never be deployed to a public network.
contract LocalLiquiditySeeder is IUnlockCallback {
    IPoolManager public immutable manager;
    address public immutable owner;

    error NotOwner(address caller);
    error NotPoolManager(address caller);
    error ZeroLiquidity();
    error UnexpectedCredit();
    error TokenTransferFailed();

    constructor(IPoolManager manager_, address owner_) {
        manager = manager_;
        owner = owner_;
    }

    function seed(PoolKey calldata key, int24 tickLower, int24 tickUpper, uint128 liquidity)
        external
        returns (BalanceDelta)
    {
        if (msg.sender != owner) revert NotOwner(msg.sender);
        if (liquidity == 0) revert ZeroLiquidity();
        return abi.decode(
            manager.unlock(abi.encode(key, tickLower, tickUpper, liquidity)), (BalanceDelta)
        );
    }

    function unlockCallback(bytes calldata raw) external returns (bytes memory) {
        if (msg.sender != address(manager)) revert NotPoolManager(msg.sender);
        (PoolKey memory key, int24 tickLower, int24 tickUpper, uint128 liquidity) =
            abi.decode(raw, (PoolKey, int24, int24, uint128));
        (BalanceDelta delta,) = manager.modifyLiquidity(
            key, ModifyLiquidityParams(tickLower, tickUpper, int256(uint256(liquidity)), 0), ""
        );
        if (delta.amount0() > 0 || delta.amount1() > 0) revert UnexpectedCredit();
        pay(key.currency0, SafeCast.toUint128(-delta.amount0()));
        pay(key.currency1, SafeCast.toUint128(-delta.amount1()));
        return abi.encode(delta);
    }

    /// sync -> transferFrom(owner -> PoolManager) -> settle.
    function pay(Currency currency, uint256 amount) private {
        if (amount == 0) return;
        manager.sync(currency);
        if (!IERC20Minimal(Currency.unwrap(currency)).transferFrom(owner, address(manager), amount))
        {
            revert TokenTransferFailed();
        }
        manager.settle();
    }
}
