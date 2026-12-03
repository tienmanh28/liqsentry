// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPriceOracle} from "../interfaces/IPriceOracle.sol";
import {IAggregatorV3Minimal} from "../interfaces/IAggregatorV3Minimal.sol";
import {PriceMath} from "../libraries/PriceMath.sol";

/// @title ChainlinkOracleAdapter — immutable, fail-closed IPriceOracle over a Chainlink proxy
/// @notice Reads a Chainlink AggregatorV3 proxy (P7: ETH/USD on Sepolia) and returns
///         O18 = answer * 10^(18 - decimals), i.e. quote units per ONE base token scaled by 1e18,
///         with base = WETH and quote = MockUSDC. Treating USD as MockUSDC is a DEMO ASSUMPTION
///         (1 MockUSDC = 1 USD, Master Spec §4.1, TH-020): MockUSDC is freely mintable and has no
///         USD backing, so this price never says anything about real economic value.
/// @dev Immutability: every parameter (feed, expectedDecimals, maxAge, base, quote) is immutable.
///      There is no owner, no setter, no upgrade path, no storage at all, and no fallback price:
///      no last-good value, no pool spot, no default. Any read problem reverts with a typed error
///      and the hook turns that revert into a blocked swap (LP exits never call the oracle).
///
///      Trust (LIM-04, TH-019): the adapter trusts the Chainlink proxy at `feed` and whoever
///      operates it (the proxy owner can repoint it to a new aggregator; the node operators sign
///      the answers). An immutable adapter address does not remove that trust.
///      Freshness is NOT correctness: a fresh, positive, well-formed but WRONG answer passes every
///      check here, and TradeGuard then protects against the wrong reference (Spec §8.2.2).
///      Trust boundary with the hook (I-02, LIM-11): LiqSentryHook drops `updatedAt`, so freshness
///      is enforced ONLY here; this adapter is held to the shared freshness suite of pp7-05.
///
///      maxAge: the caller (the hook) passes its own maxAge, as IPriceOracle prescribes. The
///      adapter's immutable `maxAge` is a CEILING: the effective limit is min(caller, adapter), so
///      the adapter can only be stricter than its caller, never laxer. age == limit is fresh.
///
///      Check order (Master Spec §8.2.2, same as MockPriceOracleAdapter):
///        1. caller maxAge > 0
///        2. latestRoundData() read: call succeeded, returndata is EXACTLY 5 words, roundId and
///           answeredInRound fit uint80 (ABI shape) — else OracleReadFailed(latestRoundData)
///        3. answer > 0 (before any unsigned cast)
///        4. updatedAt != 0
///        5. updatedAt <= block.timestamp (checked BEFORE the subtraction)
///        6. block.timestamp - updatedAt <= min(caller maxAge, adapter maxAge)
///        7. decimals() read again and equal to expectedDecimals (a repointed proxy with another
///           scale is rejected, not mis-scaled) — else OracleReadFailed(decimals) / mismatch
///        8. answer <= P_MAX / 10^(18 - decimals) (bound checked BEFORE multiplying)
///        9. O18 = answer * 10^(18 - decimals), exact (no rounding)
///      Not checked, on purpose: answeredInRound >= roundId (deprecated upstream, not a universal
///      condition, Spec §6.8.3) and startedAt (not used).
///
///      Reads use a raw staticcall that copies at most the expected number of bytes and checks
///      returndatasize itself: a short, long, empty (no code) or reverting reply fails closed with
///      a typed error instead of an abi.decode panic, and an oversized reply cannot cost memory.
contract ChainlinkOracleAdapter is IPriceOracle {
    /// feed == 0, base == 0, quote == 0 or base == quote.
    error InvalidOracleConfig();
    /// The feed address has no code at construction.
    error FeedHasNoCode(address feed);
    /// Adapter maxAge == 0 at construction, or caller maxAge == 0 on read.
    error InvalidMaxAge();
    /// expectedDecimals > 18 (normalisation is defined only for decimals <= 18).
    error DecimalsUnsupported(uint8 decimals);
    /// A feed read reverted or returned data of the wrong shape; `selector` is the call.
    error OracleReadFailed(bytes4 selector);
    // Same signatures (and so the same selectors) as MockPriceOracleAdapter's, so the SDK/web
    // decode the adapter's reverts the way they already decode the local adapter's.
    error BadOraclePrice(int256 answer);
    error NoOracleTimestamp();
    error FutureOracleTimestamp(uint256 updatedAt, uint256 nowTs);
    error StaleOraclePrice(uint256 updatedAt, uint256 nowTs, uint256 maxAge);
    error OracleDecimalsMismatch(uint8 reported, uint8 expected);
    error OraclePriceOverflow(int256 answer, uint8 decimals);

    /// @notice Chainlink AggregatorV3 proxy read on every call.
    address public immutable feed;
    /// @notice decimals() the feed must report, at construction and on every read.
    uint8 public immutable expectedDecimals;
    /// @notice Ceiling on the caller's maxAge, in seconds (age == maxAge is still fresh).
    uint256 public immutable maxAge;
    address public immutable override baseToken;
    address public immutable override quoteToken;

    /// @dev 10^(18 - expectedDecimals), fixed at construction.
    uint256 private immutable SCALE;
    /// @dev Largest answer whose O18 stays <= PriceMath.P_MAX = 2^192 - 1.
    uint256 private immutable MAX_ANSWER;

    /// @param feed_ Chainlink proxy (P7: ETH/USD, Sepolia; address fixed at P7-3b from the
    ///        Chainlink Data Feeds page and checked on-chain, never from memory).
    /// @param expectedDecimals_ decimals() the feed must report (Sepolia ETH/USD: 8, to confirm).
    /// @param maxAge_ ceiling on the caller's maxAge (P7-3b: 2 x heartbeat, after measuring).
    /// @param base_ base token of the quoted price (WETH).
    /// @param quote_ quote token of the quoted price (MockUSDC, standing in for USD).
    constructor(
        address feed_,
        uint8 expectedDecimals_,
        uint256 maxAge_,
        address base_,
        address quote_
    ) {
        if (feed_ == address(0) || base_ == address(0) || quote_ == address(0) || base_ == quote_) {
            revert InvalidOracleConfig();
        }
        if (maxAge_ == 0) revert InvalidMaxAge();
        if (expectedDecimals_ > PriceMath.MAX_DECIMALS) {
            revert DecimalsUnsupported(expectedDecimals_);
        }
        if (feed_.code.length == 0) revert FeedHasNoCode(feed_);
        uint8 reported = _readDecimals(feed_);
        if (reported != expectedDecimals_) {
            revert OracleDecimalsMismatch(reported, expectedDecimals_);
        }

        feed = feed_;
        expectedDecimals = expectedDecimals_;
        maxAge = maxAge_;
        baseToken = base_;
        quoteToken = quote_;
        uint256 scale = 10 ** (uint256(PriceMath.MAX_DECIMALS) - expectedDecimals_);
        SCALE = scale;
        MAX_ANSWER = PriceMath.P_MAX / scale;
    }

    /// @inheritdoc IPriceOracle
    /// @dev Effective maxAge = min(callerMaxAge, this.maxAge). See the contract doc for the order.
    function latestPrice18(uint256 callerMaxAge)
        external
        view
        override
        returns (uint256 price18, uint256 updatedAt)
    {
        if (callerMaxAge == 0) revert InvalidMaxAge();
        (int256 answer, uint256 u) = _readRound(feed);
        if (answer <= 0) revert BadOraclePrice(answer);
        if (u == 0) revert NoOracleTimestamp();
        if (u > block.timestamp) revert FutureOracleTimestamp(u, block.timestamp);
        uint256 limit = callerMaxAge < maxAge ? callerMaxAge : maxAge;
        if (block.timestamp - u > limit) revert StaleOraclePrice(u, block.timestamp, limit);
        uint8 d = _readDecimals(feed);
        if (d != expectedDecimals) revert OracleDecimalsMismatch(d, expectedDecimals);
        // answer > 0 here, so the cast is exact; the bound is checked before multiplying.
        uint256 ua = uint256(answer);
        if (ua > MAX_ANSWER) revert OraclePriceOverflow(answer, d);
        return (ua * SCALE, u);
    }

    /// @dev decimals(): success, exactly one word, value <= 255 — else OracleReadFailed.
    function _readDecimals(address f) private view returns (uint8) {
        bytes4 sel = IAggregatorV3Minimal.decimals.selector;
        bool ok;
        uint256 size;
        uint256 word;
        assembly ("memory-safe") {
            let ptr := mload(0x40) // scratch above the free memory pointer, not kept
            mstore(ptr, sel)
            ok := staticcall(gas(), f, ptr, 4, ptr, 0x20)
            size := returndatasize()
            word := mload(ptr)
        }
        if (!ok || size != 0x20 || word > type(uint8).max) revert OracleReadFailed(sel);
        return uint8(word);
    }

    /// @dev latestRoundData(): success, exactly five words, roundId and answeredInRound within
    ///      uint80 — else OracleReadFailed. Only answer and updatedAt are used.
    function _readRound(address f) private view returns (int256 answer, uint256 updatedAt) {
        bytes4 sel = IAggregatorV3Minimal.latestRoundData.selector;
        bool ok;
        uint256 size;
        uint256 roundId;
        uint256 answeredInRound;
        assembly ("memory-safe") {
            let ptr := mload(0x40) // scratch above the free memory pointer, not kept
            mstore(ptr, sel)
            ok := staticcall(gas(), f, ptr, 4, ptr, 0xa0)
            size := returndatasize()
            roundId := mload(ptr)
            answer := mload(add(ptr, 0x20))
            updatedAt := mload(add(ptr, 0x60))
            answeredInRound := mload(add(ptr, 0x80))
        }
        bool idsInRange = roundId <= type(uint80).max && answeredInRound <= type(uint80).max;
        if (!ok || size != 0xa0 || !idsInRange) revert OracleReadFailed(sel);
    }
}
