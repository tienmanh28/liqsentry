// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title IAggregatorV3Minimal — the read-only subset of Chainlink's AggregatorV3Interface
/// @notice Defined locally on purpose: LiqSentry adds no Chainlink dependency (P7-3a). Only the
///         selectors are used by ChainlinkOracleAdapter, which calls them with a raw staticcall
///         and checks the returndata size itself (malformed data must fail closed, not panic).
/// @dev Signatures match the Chainlink proxy ABI; `answeredInRound` is deprecated upstream and is
///      NOT a validity condition in LiqSentry (Master Spec §6.8.3, §8.2.2).
interface IAggregatorV3Minimal {
    function decimals() external view returns (uint8);

    function description() external view returns (string memory);

    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );
}
