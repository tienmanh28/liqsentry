// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";

/// @dev Bounded test-fixture math only: whole MockUSDC/WETH in [1,1e6], never an oracle or v4 quote.
library FixturePrice {
    uint256 internal constant Q192 = uint256(1) << 192;
    error FixturePriceOutOfRange();

    function rawAmounts(bool wethIs0, uint256 usdcPerWeth)
        internal
        pure
        returns (uint256 a0, uint256 a1)
    {
        if (usdcPerWeth == 0 || usdcPerWeth > 1_000_000) revert FixturePriceOutOfRange();
        uint256 usdcRaw = usdcPerWeth * 1e6;
        return wethIs0 ? (uint256(1e18), usdcRaw) : (usdcRaw, uint256(1e18));
    }

    function encode(bool wethIs0, uint256 usdcPerWeth) internal pure returns (uint160) {
        (uint256 a0, uint256 a1) = rawAmounts(wethIs0, usdcPerWeth);
        // a1 <= 1e18, hence a1*2^192 <2^252. sqrt(floor(n/d)) == floor(sqrt(n/d)).
        uint256 n = (a1 * Q192) / a0;
        uint256 x = n;
        uint256 next = (n + 1) / 2;
        while (next < x) {
            x = next;
            next = (x + n / x) / 2;
        }
        return SafeCast.toUint160(x); // Bounds above imply x <2^116; also enforce the cast at runtime.
    }

    function canonicalPrice18(bool wethIs0, uint160 sqrtPriceX96) internal pure returns (uint256) {
        if (sqrtPriceX96 == 0 || sqrtPriceX96 > type(uint128).max) revert FixturePriceOutOfRange();
        uint256 square = uint256(sqrtPriceX96) * sqrtPriceX96;
        // FullMath handles the 512-bit intermediate; never invert a rounded displayed price.
        return wethIs0 ? FullMath.mulDiv(square, 1e30, Q192) : FullMath.mulDiv(Q192, 1e30, square);
    }
}
