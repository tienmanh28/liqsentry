// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @dev Independent integer reference. Never calls ConstantProductMath or the pool.
library ReferenceAMM {
    uint256 internal constant M = type(uint112).max;

    // Newton iteration versus production's bounded binary search.
    function root(uint256 n) internal pure returns (uint256 x) {
        if (n == 0) return 0;
        x = n;
        uint256 next = n / 2 + 1;
        while (next < x) {
            x = next;
            next = (x + n / x) / 2;
        }
        // n=2 starts at a fixed point above its floor root.
        if (x * x > n) --x;
    }

    // Find maximal output satisfying the fee-adjusted remaining-reserve inequality.
    function output(uint256 a, uint256 x, uint256 y, uint256 fee)
        internal
        pure
        returns (uint256 lo)
    {
        uint256 hi = y - 1;
        uint256 adjusted = x * 10000 + a * (10000 - fee);
        uint256 initial = x * y * 10000;
        while (lo < hi) {
            uint256 mid = lo + (hi - lo + 1) / 2;
            if ((y - mid) * adjusted >= initial) lo = mid;
            else hi = mid - 1;
        }
    }

    // Maximize shares by feasibility inequalities, rather than min of budget quotients.
    // Reachable states have T^2 <= R0*R1, so budgets <= M imply shares <= M.
    function addition(uint256 b0, uint256 b1, uint256 r0, uint256 r1, uint256 t)
        internal
        pure
        returns (uint256 a0, uint256 a1, uint256 lo)
    {
        if (t == 0) return (b0, b1, root(b0 * b1));
        uint256 hi = M;
        while (lo < hi) {
            uint256 mid = lo + (hi - lo + 1) / 2;
            if (mid * r0 <= b0 * t && mid * r1 <= b1 * t) lo = mid;
            else hi = mid - 1;
        }
        if (lo == 0) return (0, 0, 0);
        a0 = (lo * r0 - 1) / t + 1;
        a1 = (lo * r1 - 1) / t + 1;
    }

    // Remainder decomposition states the floor entitlement without copying s*R/T.
    function claim(uint256 s, uint256 r, uint256 t) internal pure returns (uint256) {
        return s * (r / t) + s * (r % t) / t;
    }
}
