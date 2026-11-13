// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReserveProductProbe} from "../../src/lab/ReserveProductProbe.sol";

/// @dev Native Solidity assertions and staticcall verify reverts without dependencies/cheatcodes.
contract ReserveProductProbeTest {
    ReserveProductProbe private probe;

    function setUp() public {
        probe = new ReserveProductProbe();
    }

    function testKnownProduct() public view {
        assert(probe.product(1_000_000, 2_000_000) == 2_000_000_000_000);
        assert(probe.product(1, 1) == 1);
    }

    function testMaximumReservesFitUint256() public view {
        // (2^128 - 1)^2 = 2^256 - 2^129 + 1, evaluated without overflowing 2^256.
        uint256 expected = type(uint256).max - (uint256(1) << 129) + 2;
        assert(probe.product(type(uint128).max, type(uint128).max) == expected);
    }

    function testRejectsEitherZeroReserve() public view {
        expectError(0, 1, ReserveProductProbe.ZeroReserve.selector);
        expectError(1, 0, ReserveProductProbe.ZeroReserve.selector);
        expectError(0, 0, ReserveProductProbe.ZeroReserve.selector);
    }

    function testRejectsEitherOutOfRangeReserve() public view {
        uint256 outside = uint256(type(uint128).max) + 1;
        expectError(outside, 1, ReserveProductProbe.ReserveOutOfRange.selector);
        expectError(1, outside, ReserveProductProbe.ReserveOutOfRange.selector);
        expectError(
            type(uint256).max, type(uint256).max, ReserveProductProbe.ReserveOutOfRange.selector
        );
    }

    function testFuzzProductIsExactlyDivisibleAndSymmetric(uint128 raw0, uint128 raw1) public view {
        // Include the full uint128 domain, mapping only zero to the smallest valid reserve.
        uint256 reserve0 = raw0 == 0 ? 1 : uint256(raw0);
        uint256 reserve1 = raw1 == 0 ? 1 : uint256(raw1);
        uint256 result = probe.product(reserve0, reserve1);
        assert(result / reserve0 == reserve1);
        assert(result % reserve0 == 0);
        assert(result >= reserve0 && result >= reserve1);
        assert(result == probe.product(reserve1, reserve0));
    }

    function expectError(uint256 reserve0, uint256 reserve1, bytes4 selector) private view {
        (bool success, bytes memory data) = address(probe)
            .staticcall(abi.encodeCall(ReserveProductProbe.product, (reserve0, reserve1)));
        assert(!success);
        // Exact bytes distinguish custom errors from overflow panics or unrelated failures.
        assert(keccak256(data) == keccak256(abi.encodeWithSelector(selector)));
    }
}
