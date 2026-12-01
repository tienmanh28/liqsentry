// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title FeePolicy — direction-aware deviation-tiered LP fee (F-02, p4-13; ADR-0003 Option B,
///        chosen by the Owner 17/11/2026 and recorded in Master Spec §8.3; ADR ACCEPTED by the
///        Owner 18/11/2026 for the P4/Anvil scope only, its P7 fee calibration still PROPOSED)
/// @notice Input is DeviationMath.deviationBps (rounded UP), output is a v4 LP fee in pips
///         (1e-6 units, 1 bps = 100 pips; LPFeeLibrary.sol:19 MAX_LP_FEE = 1_000_000).
///         IMPROVING swap (first wei moves P toward O): 10 bps at ANY deviation, including a
///         saturated out-of-domain spot. Every other allowed swap pays the deviation tier:
///           deviation <= 50 bps        -> 10 bps = 1_000 pips
///           50 < deviation <= 200 bps  -> 30 bps = 3_000 pips
///           deviation > 200 bps        -> 60 bps = 6_000 pips
///         (a worsening swap beyond the guard M is blocked before any fee; with M = 200 the 60 bps
///         tier is therefore unreachable — it only applies if a deployment uses M > 200).
/// @dev Known limit (R2-L2, Master Spec TH-049): the tier is chosen per swap, so one transaction
///      that first steps back with a cheap improving swap and then sells can avoid the 30 bps tier.
///      The value returned here is the RAW fee. The hook ORs LPFeeLibrary.OVERRIDE_FEE_FLAG
///      (0x400000) onto it; the flag is not part of the fee and is never added here.
library FeePolicy {
    uint256 internal constant LOW_TIER_MAX_BPS = 50;
    uint256 internal constant MID_TIER_MAX_BPS = 200;
    uint24 internal constant FEE_LOW = 1_000;
    uint24 internal constant FEE_MID = 3_000;
    uint24 internal constant FEE_HIGH = 6_000;

    /// @notice LP fee of one allowed swap: improving -> FEE_LOW, otherwise the deviation tier.
    function feeForSwap(uint256 deviationBpsCeil, bool improving) internal pure returns (uint24) {
        if (improving) return FEE_LOW;
        return feeFor(deviationBpsCeil);
    }

    /// @notice Deviation tier (ADR-0003 table) — the fee of a non-improving swap.
    /// @param deviationBpsCeil ceil(|P-O|/O * 1e4). Because thresholds are integers,
    ///        `ceil(x) <= 50 <=> x <= 50`, so a deviation of 50.5 bps (ceil = 51) is mid tier.
    function feeFor(uint256 deviationBpsCeil) internal pure returns (uint24) {
        if (deviationBpsCeil <= LOW_TIER_MAX_BPS) return FEE_LOW;
        if (deviationBpsCeil <= MID_TIER_MAX_BPS) return FEE_MID;
        return FEE_HIGH;
    }
}
