// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title IPriceOracle — validated reference price for TradeGuard (Master Spec §6.8.3)
/// @notice Orientation is fixed by the adapter: price = quoteToken units per ONE baseToken.
///         For LiqSentry base = WETH, quote = MockUSDC (not USD; TH-020).
/// @dev Implementations MUST either return a fully validated price or revert with a typed error.
///      There is no "default" or "last good" value: a broken source makes the call revert, and the
///      hook turns that into a blocked swap (fail-closed). LP exits never call the oracle.
interface IPriceOracle {
    /// @param maxAge maximum accepted age in seconds (age == maxAge is still fresh).
    /// @return price18 quote per base scaled by 1e18, in [1, 2^192-1].
    /// @return updatedAt source timestamp of that price.
    function latestPrice18(uint256 maxAge)
        external
        view
        returns (uint256 price18, uint256 updatedAt);

    function baseToken() external view returns (address);

    function quoteToken() external view returns (address);
}
