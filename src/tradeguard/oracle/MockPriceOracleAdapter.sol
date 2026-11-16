// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPriceOracle} from "../interfaces/IPriceOracle.sol";
import {PriceMath} from "../libraries/PriceMath.sol";

/// @title MockPriceOracleAdapter — LOCAL (Foundry/Anvil) reference source, OWN-D16-02
/// @notice A Chainlink-shaped round (signed answer, decimals, updatedAt) written by ONE immutable
///         updater, plus the validation every real adapter must also perform.
/// @dev Trust model (TH-019): whoever controls `updater` decides the reference price. This is a
///      demo/test source only; it is not Chainlink and gives no economic guarantee. The setter
///      deliberately accepts INVALID rounds (zero/negative answer, zero/future timestamp, wrong
///      decimals) so tests can prove each one is rejected on read.
///
///      Validation order (spec §8.2.2): answer > 0 before any cast -> timestamp present ->
///      not in the future (checked before the subtraction) -> age <= maxAge -> decimals match
///      config -> answer within the normalisation bound -> exact normalisation.
contract MockPriceOracleAdapter is IPriceOracle {
    error InvalidOracleConfig();
    error InvalidMaxAge();
    error NotUpdater(address caller);
    error BadOraclePrice(int256 answer);
    error NoOracleTimestamp();
    error FutureOracleTimestamp(uint256 updatedAt, uint256 nowTs);
    error StaleOraclePrice(uint256 updatedAt, uint256 nowTs, uint256 maxAge);
    error OracleDecimalsMismatch(uint8 reported, uint8 expected);
    error OraclePriceOverflow(int256 answer, uint8 decimals);

    event RoundSet(int256 answer, uint8 decimals, uint256 updatedAt);

    address public immutable override baseToken;
    address public immutable override quoteToken;
    uint8 public immutable expectedDecimals;
    address public immutable updater;

    int256 public answer;
    uint8 public reportedDecimals;
    uint256 public updatedAt;

    constructor(address base_, address quote_, uint8 expectedDecimals_, address updater_) {
        if (
            base_ == address(0) || quote_ == address(0) || base_ == quote_
                || expectedDecimals_ > PriceMath.MAX_DECIMALS || updater_ == address(0)
        ) revert InvalidOracleConfig();
        baseToken = base_;
        quoteToken = quote_;
        expectedDecimals = expectedDecimals_;
        updater = updater_;
        // No initial round: until the updater writes one, every read reverts (answer == 0).
    }

    /// @notice Simulates a feed round. Values are NOT validated here, on purpose (see contract doc).
    function setRound(int256 answer_, uint8 decimals_, uint256 updatedAt_) external {
        if (msg.sender != updater) revert NotUpdater(msg.sender);
        answer = answer_;
        reportedDecimals = decimals_;
        updatedAt = updatedAt_;
        emit RoundSet(answer_, decimals_, updatedAt_);
    }

    /// @inheritdoc IPriceOracle
    function latestPrice18(uint256 maxAge) external view override returns (uint256, uint256) {
        if (maxAge == 0) revert InvalidMaxAge();
        int256 a = answer;
        if (a <= 0) revert BadOraclePrice(a);
        uint256 u = updatedAt;
        if (u == 0) revert NoOracleTimestamp();
        if (u > block.timestamp) revert FutureOracleTimestamp(u, block.timestamp);
        if (block.timestamp - u > maxAge) revert StaleOraclePrice(u, block.timestamp, maxAge);
        uint8 d = reportedDecimals;
        if (d != expectedDecimals) revert OracleDecimalsMismatch(d, expectedDecimals);
        // a > 0 here, so the cast is exact. Bound checked BEFORE multiplying (d <= 18 by config).
        uint256 ua = uint256(a);
        if (ua > PriceMath.P_MAX / 10 ** (uint256(PriceMath.MAX_DECIMALS) - d)) {
            revert OraclePriceOverflow(a, d);
        }
        return (PriceMath.normalizeOracle(ua, d), u);
    }
}
