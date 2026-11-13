// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {AMMHandler} from "./helpers/AMMHandler.sol";

interface InvariantVm {
    function warp(uint256 timestamp) external;
}

/// @dev Native Forge target-discovery ABI; no forge-std dependency or vendored implementation.
contract ConstantProductInvariantTest {
    struct FuzzSelector {
        address addr;
        bytes4[] selectors;
    }
    AMMHandler private h;

    function fixtureFee() internal pure virtual returns (uint256) {
        return 30;
    }

    function setUp() public {
        InvariantVm(address(uint160(uint256(keccak256("hevm cheat code"))))).warp(1000);
        h = new AMMHandler(fixtureFee());
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(h);
    }

    function targetSelectors() public view returns (FuzzSelector[] memory targets) {
        bytes4[] memory selectors = new bytes4[](8);
        selectors[0] = h.seed.selector;
        selectors[1] = h.add.selector;
        selectors[2] = h.remove.selector;
        selectors[3] = h.swap0.selector;
        selectors[4] = h.swap1.selector;
        selectors[5] = h.donate.selector;
        selectors[6] = h.fullWithdrawal.selector;
        selectors[7] = h.negative.selector;
        targets = new FuzzSelector[](1);
        targets[0] = FuzzSelector(address(h), selectors);
    }

    struct FuzzArtifactSelector {
        string artifact;
        bytes4[] selectors;
    }

    struct FuzzInterface {
        address addr;
        string[] artifacts;
    }

    // Empty optional discovery lists prevent Forge from probing missing methods.
    function targetArtifactSelectors() public pure returns (FuzzArtifactSelector[] memory) {
        return new FuzzArtifactSelector[](0);
    }

    function targetArtifacts() public pure returns (string[] memory) {
        return new string[](0);
    }

    function excludeArtifacts() public pure returns (string[] memory) {
        return new string[](0);
    }

    function targetSenders() public pure returns (address[] memory) {
        return new address[](0);
    }

    function excludeSenders() public pure returns (address[] memory) {
        return new address[](0);
    }

    function excludeContracts() public pure returns (address[] memory) {
        return new address[](0);
    }

    function targetInterfaces() public pure returns (FuzzInterface[] memory) {
        return new FuzzInterface[](0);
    }

    function excludeSelectors() public pure returns (FuzzSelector[] memory) {
        return new FuzzSelector[](0);
    }

    // One combined invariant shares ONE randomized history across all ten obligations.
    // INV01/02/04/10: ghost state comparison here; INV03/05..09: per-action assertions.
    function invariant_ModelAccountingAndTransitions() public view {
        h.check();
    }

    // Report successful actions separately from Forge's dispatch table (which includes no-ops).
    event log_named_uint(string key, uint256 value);

    function afterInvariant() public {
        assert(h.attempts() > 0);
        // Every dispatched action is either checked success, classified rejection or eligibility skip.
        assert(h.bootstraps() + h.reseeds() + h.donations() > 0);
        emit log_named_uint("successful bootstrap", h.bootstraps());
        emit log_named_uint("successful reseed", h.reseeds());
        emit log_named_uint("successful add", h.adds());
        emit log_named_uint("successful remove", h.removes());
        emit log_named_uint("successful swap0", h.swaps0());
        emit log_named_uint("successful swap1", h.swaps1());
        emit log_named_uint("successful donation", h.donations());
        emit log_named_uint("successful full withdrawal", h.fullWithdrawals());
        emit log_named_uint("checked expected reverts", h.expectedReverts());
        emit log_named_uint("ineligible actions", h.ineligible());
    }
}

contract ZeroFeeInvariantTest is ConstantProductInvariantTest {
    function fixtureFee() internal pure override returns (uint256) {
        return 0;
    }
}

contract HighFeeInvariantTest is ConstantProductInvariantTest {
    function fixtureFee() internal pure override returns (uint256) {
        return 9999;
    }
}
