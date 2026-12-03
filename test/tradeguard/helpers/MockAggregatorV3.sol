// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// TEST-ONLY Chainlink-shaped feed (P7-3a). Not in src/: it has setters and can return malformed
/// data on purpose, so ChainlinkOracleAdapter can be shown to reject every bad shape.
/// Each read has a mode: Normal (ABI-encoded fields), Revert (reverts with a reason), Raw (returns
/// the stored bytes verbatim, e.g. 159 bytes, 0 bytes, an out-of-range uint80/uint8 word),
/// RevertRaw (REVERTS with the stored bytes verbatim, e.g. a well-formed 160-byte round: the
/// returndata has the expected size but the call failed, so only the success flag tells them apart).
contract MockAggregatorV3 {
    enum Mode {
        Normal,
        Revert,
        Raw,
        RevertRaw
    }

    uint80 public roundId;
    int256 public answer;
    uint256 public startedAt;
    uint256 public updatedAt;
    uint80 public answeredInRound;

    uint8 private dec;
    Mode public roundMode;
    Mode public decimalsMode;
    bytes private roundRaw;
    bytes private decimalsRaw;

    constructor(uint8 decimals_) {
        dec = decimals_;
    }

    // ------------------------------------------------------------ setters (test control)

    function setRound(int256 answer_, uint256 updatedAt_) external {
        roundId += 1;
        answer = answer_;
        startedAt = updatedAt_;
        updatedAt = updatedAt_;
        answeredInRound = roundId;
        roundMode = Mode.Normal;
    }

    function setRoundFull(
        uint80 roundId_,
        int256 answer_,
        uint256 startedAt_,
        uint256 updatedAt_,
        uint80 answeredInRound_
    ) external {
        roundId = roundId_;
        answer = answer_;
        startedAt = startedAt_;
        updatedAt = updatedAt_;
        answeredInRound = answeredInRound_;
        roundMode = Mode.Normal;
    }

    function setRoundRevert() external {
        roundMode = Mode.Revert;
    }

    function setRoundRaw(bytes calldata raw) external {
        roundRaw = raw;
        roundMode = Mode.Raw;
    }

    function setRoundRevertRaw(bytes calldata raw) external {
        roundRaw = raw;
        roundMode = Mode.RevertRaw;
    }

    function setDecimals(uint8 decimals_) external {
        dec = decimals_;
        decimalsMode = Mode.Normal;
    }

    function setDecimalsRevert() external {
        decimalsMode = Mode.Revert;
    }

    function setDecimalsRaw(bytes calldata raw) external {
        decimalsRaw = raw;
        decimalsMode = Mode.Raw;
    }

    function setDecimalsRevertRaw(bytes calldata raw) external {
        decimalsRaw = raw;
        decimalsMode = Mode.RevertRaw;
    }

    // ------------------------------------------------------------ AggregatorV3 reads

    function decimals() external view returns (uint8) {
        if (decimalsMode == Mode.Revert) revert("mock: decimals reverted");
        if (decimalsMode == Mode.Raw) _returnRaw(decimalsRaw);
        if (decimalsMode == Mode.RevertRaw) _revertRaw(decimalsRaw);
        return dec;
    }

    function description() external pure returns (string memory) {
        return "MOCK ETH / USD";
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        if (roundMode == Mode.Revert) revert("mock: latestRoundData reverted");
        if (roundMode == Mode.Raw) _returnRaw(roundRaw);
        if (roundMode == Mode.RevertRaw) _revertRaw(roundRaw);
        return (roundId, answer, startedAt, updatedAt, answeredInRound);
    }

    function _returnRaw(bytes memory raw) private pure {
        assembly ("memory-safe") {
            return(add(raw, 0x20), mload(raw))
        }
    }

    function _revertRaw(bytes memory raw) private pure {
        assembly ("memory-safe") {
            revert(add(raw, 0x20), mload(raw))
        }
    }
}
