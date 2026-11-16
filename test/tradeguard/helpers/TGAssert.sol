// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @dev Minimal cheatcode surface used by the TradeGuard tests (repo convention: no forge-std).
interface TGVm {
    function warp(uint256 timestamp) external;
    function prank(address sender) external;
    function startPrank(address sender) external;
    function stopPrank() external;
    function deal(address account, uint256 amount) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (TGLog[] memory);
    function deployCode(string calldata artifactPath) external returns (address);
    function assume(bool condition) external pure;
}

struct TGLog {
    bytes32[] topics;
    bytes data;
    address emitter;
}

/// @dev Typed assertion helpers. Every failure carries the label and both values.
abstract contract TGAssert {
    TGVm internal constant tgvm = TGVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    error TGCheckFailed(string what);
    error TGUintMismatch(string what, uint256 actual, uint256 expected);
    error TGBoolMismatch(string what, bool actual, bool expected);
    error TGNoRevert(string what);
    error TGWrongRevert(string what, bytes actual, bytes expected);

    function tgCheck(bool ok, string memory what) internal pure {
        if (!ok) revert TGCheckFailed(what);
    }

    function tgEq(uint256 actual, uint256 expected, string memory what) internal pure {
        if (actual != expected) revert TGUintMismatch(what, actual, expected);
    }

    function tgEqBool(bool actual, bool expected, string memory what) internal pure {
        if (actual != expected) revert TGBoolMismatch(what, actual, expected);
    }

    /// Low-level call that MUST revert with exactly `expected` (selector + args).
    function tgExpectRevert(
        address target,
        bytes memory data,
        bytes memory expected,
        string memory what
    ) internal {
        (bool ok, bytes memory reason) = target.call(data);
        if (ok) revert TGNoRevert(what);
        if (keccak256(reason) != keccak256(expected)) revert TGWrongRevert(what, reason, expected);
    }

    /// Same, but only the 4-byte selector is compared (for errors with dynamic payloads).
    function tgExpectSelector(
        address target,
        bytes memory data,
        bytes4 selector,
        string memory what
    ) internal {
        (bool ok, bytes memory reason) = target.call(data);
        if (ok) revert TGNoRevert(what);
        if (reason.length < 4 || bytes4(reason) != selector) {
            revert TGWrongRevert(what, reason, abi.encodePacked(selector));
        }
    }
}
