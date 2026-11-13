// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductMath} from "../../src/lab/ConstantProductMath.sol";

contract ConstantProductMathTest {
    ConstantProductMath private math;
    uint256 private constant MAX = type(uint112).max;

    function setUp() public {
        math = new ConstantProductMath();
    }

    function testKnownInvariantAndSwap() public view {
        assert(math.constantProduct(1_000_000, 1_000_000) == 1_000_000_000_000);
        assert(math.amountOut(10_000, 1_000_000, 1_000_000, 30) == 9871);
        assert(math.amountOut(10_000, 1_000_000, 1_000_000, 0) == 9900);
    }

    function testNoPrematureEffectiveInputRounding() public view {
        // Net human input is 0.997 raw units: flooring it early would incorrectly return zero.
        assert(math.amountOut(1, 100, 1000, 30) == 9);
    }

    function testTransitionRetainsGrossInputAndChecksMinimum() public view {
        (uint256 x, uint256 y, uint256 out) =
            math.transition(10_000, 1_000_000, 1_000_000, 30, 9871);
        assert(x == 1_010_000 && y == 990_129 && out == 9871);
        assert(x * y == 1_000_030_290_000);
        expectError(
            abi.encodeCall(math.transition, (10_000, 1_000_000, 1_000_000, 30, 9872)),
            ConstantProductMath.SlippageExceeded.selector
        );
    }

    function testZeroInput() public view {
        expectError(
            abi.encodeCall(math.amountOut, (0, 100, 100, 30)),
            ConstantProductMath.ZeroAmount.selector
        );
    }

    function testZeroReserves() public view {
        expectError(
            abi.encodeCall(math.amountOut, (1, 0, 100, 30)),
            ConstantProductMath.ZeroReserve.selector
        );
        expectError(
            abi.encodeCall(math.amountOut, (1, 100, 0, 30)),
            ConstantProductMath.ZeroReserve.selector
        );
        expectError(
            abi.encodeCall(math.constantProduct, (0, 0)), ConstantProductMath.ZeroReserve.selector
        );
    }

    function testInvalidFeeAndHighestValidFee() public view {
        expectError(
            abi.encodeCall(math.amountOut, (1, 100, 100, 10_000)),
            ConstantProductMath.InvalidFee.selector
        );
        expectError(
            abi.encodeCall(math.amountOut, (1, 100, 100, type(uint256).max)),
            ConstantProductMath.InvalidFee.selector
        );
        assert(math.amountOut(10_000, 1, 1_000_000, 9999) == 500_000);
    }

    function testDomainAndOverflowRejection() public view {
        expectError(
            abi.encodeCall(math.constantProduct, (MAX + 1, 1)),
            ConstantProductMath.ReserveOutOfRange.selector
        );
        expectError(
            abi.encodeCall(math.constantProduct, (1, type(uint256).max)),
            ConstantProductMath.ReserveOutOfRange.selector
        );
        expectError(
            abi.encodeCall(math.amountOut, (1, MAX, MAX, 0)),
            ConstantProductMath.InputOutOfRange.selector
        );
        expectError(
            abi.encodeCall(math.amountOut, (MAX, 1, MAX, 0)),
            ConstantProductMath.InputOutOfRange.selector
        );
        expectError(
            abi.encodeCall(math.amountOut, (type(uint256).max, 1, 1, 0)),
            ConstantProductMath.InputOutOfRange.selector
        );
    }

    function testMaximumValidNumeratorAndTransition() public view {
        assert(math.constantProduct(MAX, MAX) == MAX * MAX);
        uint256 expected = MAX - 1;
        assert(math.amountOut(MAX - 1, 1, MAX, 0) == expected);
        (uint256 x, uint256 y, uint256 out) = math.transition(MAX - 1, 1, MAX, 0, expected);
        assert(x == MAX && y == 1 && out == expected);
    }

    function testRoundingDustQuoteAndExecution() public view {
        assert(math.amountOut(1, 1000, 1, 30) == 0);
        expectError(
            abi.encodeCall(math.transition, (1, 1000, 1, 30, 0)),
            ConstantProductMath.ZeroOutput.selector
        );
        assert(math.amountOut(1, 1, 2, 0) == 1);
    }

    function testFuzzQuoteMatchesIndependentBinarySearch(uint112 a, uint112 b, uint112 c, uint16 f)
        public
        view
    {
        (uint256 input, uint256 x, uint256 y, uint256 fee) = domain(a, b, c, f);
        uint256 out = math.amountOut(input, x, y, fee);
        assert(out == referenceOutput(input, x, y, fee));
        assert(out < y);
    }

    function testFuzzFeeCannotIncreaseOutput(uint112 a, uint112 b, uint112 c, uint16 f)
        public
        view
    {
        (uint256 input, uint256 x, uint256 y, uint256 fee) = domain(a, b, c, f);
        uint256 out = math.amountOut(input, x, y, fee);
        assert(out <= math.amountOut(input, x, y, 0));
        if (fee < 9999) assert(math.amountOut(input, x, y, fee + 1) <= out);
    }

    function testFuzzInputMonotonicity(uint112 a, uint112 b, uint112 c, uint16 f) public view {
        (uint256 input, uint256 x, uint256 y, uint256 fee) = domain(a, b, c, f);
        if (input < MAX - x) {
            assert(math.amountOut(input + 1, x, y, fee) >= math.amountOut(input, x, y, fee));
        }
    }

    function testFuzzTransitionConservationAndProduct(uint112 a, uint112 b, uint112 c, uint16 f)
        public
        view
    {
        (uint256 input, uint256 x, uint256 y, uint256 fee) = domain(a, b, c, f);
        uint256 out = math.amountOut(input, x, y, fee);
        if (out == 0) {
            expectError(
                abi.encodeCall(math.transition, (input, x, y, fee, 0)),
                ConstantProductMath.ZeroOutput.selector
            );
        } else {
            (uint256 nx, uint256 ny, uint256 actual) = math.transition(input, x, y, fee, out);
            assert(nx - x == input && y - ny == actual && actual == out);
            assert(nx <= MAX && ny > 0 && nx * ny >= x * y);
        }
    }

    // Different algorithm: maximize remaining-reserve inequality by binary search, no amountOut division.
    function referenceOutput(uint256 input, uint256 x, uint256 y, uint256 fee)
        private
        pure
        returns (uint256)
    {
        uint256 base = x * 10_000;
        uint256 adjusted = base + input * (10_000 - fee);
        uint256 low;
        uint256 high = y - 1;
        while (low < high) {
            uint256 mid = low + (high - low + 1) / 2;
            if ((y - mid) * adjusted >= y * base) low = mid;
            else high = mid - 1;
        }
        return low;
    }

    function domain(uint112 a, uint112 b, uint112 c, uint16 f)
        private
        pure
        returns (uint256 input, uint256 x, uint256 y, uint256 fee)
    {
        x = 1 + uint256(a) % (MAX - 1);
        y = b == 0 ? 1 : uint256(b);
        input = 1 + uint256(c) % (MAX - x);
        fee = uint256(f) % 10_000;
    }

    function expectError(bytes memory callData, bytes4 selector) private view {
        (bool success, bytes memory data) = address(math).staticcall(callData);
        assert(!success && keccak256(data) == keccak256(abi.encodeWithSelector(selector)));
    }
}
