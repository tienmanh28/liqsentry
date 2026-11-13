// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Engineering smoke only: no swaps, custody, or LP accounting.
contract ReserveProductProbe {
    error ZeroReserve();
    error ReserveOutOfRange();

    /// @dev Positive uint128 reserves guarantee the product fits uint256.
    function product(uint256 reserve0, uint256 reserve1) external pure returns (uint256) {
        if (reserve0 == 0 || reserve1 == 0) revert ZeroReserve();
        if (reserve0 > type(uint128).max || reserve1 > type(uint128).max) {
            revert ReserveOutOfRange();
        }
        return reserve0 * reserve1;
    }
}
