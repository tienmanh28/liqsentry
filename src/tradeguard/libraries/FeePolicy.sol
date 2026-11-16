// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title FeePolicy — deviation-tiered LP fee (ADR-0003 option A, OWN-D16-02, PROPOSED)
/// @notice Input is DeviationMath.deviationBps (rounded UP), output is a v4 LP fee in pips
///         (1e-6 units, 1 bps = 100 pips; LPFeeLibrary.sol:19 MAX_LP_FEE = 1_000_000).
///         Tiers do not depend on swap direction:
///           deviation <= 50 bps        -> 10 bps = 1_000 pips
///           50 < deviation <= 200 bps  -> 30 bps = 3_000 pips
///           deviation > 200 bps        -> 60 bps = 6_000 pips
/// @dev The value returned here is the RAW fee. The hook ORs LPFeeLibrary.OVERRIDE_FEE_FLAG
///      (0x400000) onto it; the flag is not part of the fee and is never added here.
library FeePolicy {
    uint256 internal constant LOW_TIER_MAX_BPS = 50;
    uint256 internal constant MID_TIER_MAX_BPS = 200;
    uint24 internal constant FEE_LOW = 1_000;
    uint24 internal constant FEE_MID = 3_000;
    uint24 internal constant FEE_HIGH = 6_000;

    /// @param deviationBpsCeil ceil(|P-O|/O * 1e4). Because thresholds are integers,
    ///        `ceil(x) <= 50 <=> x <= 50`, so a deviation of 50.5 bps (ceil = 51) is mid tier.
    function feeFor(uint256 deviationBpsCeil) internal pure returns (uint24) {
        if (deviationBpsCeil <= LOW_TIER_MAX_BPS) return FEE_LOW;
        if (deviationBpsCeil <= MID_TIER_MAX_BPS) return FEE_MID;
        return FEE_HIGH;
    }
}
