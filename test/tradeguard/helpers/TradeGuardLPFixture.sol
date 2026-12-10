// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4RouterFixture} from "../../integration/v4/helpers/V4RouterFixture.sol";
import {V4PositionFixture} from "../../integration/v4/helpers/V4PositionFixture.sol";
import {TradeGuardBase} from "./TradeGuardFixture.sol";

/// @dev P4-04: the P3-00 official PositionManager fixture (fresh, unseeded PoolManager) plus the
/// TradeGuard oracles/hooks and two EMPTY hooked pools; liquidity only ever comes from official
/// PosM mints. The baseline unhooked pools of P3 are initialized too and never get a hook.
abstract contract TradeGuardLPFixture is V4PositionFixture, TradeGuardBase {
    function setUp() public virtual override(V4RouterFixture, V4PositionFixture) {
        V4PositionFixture.setUp();
        deployGuardsAndPools(false);
        // P3 approvals were set at t=1000 with a 600 s expiration; renew them at T0.
        approvePosm(user);
        approvePosm(stranger);
        approvePosm(other);
        fund(lp, 2000 ether, 10_000_000e6);
        approvePosm(lp);
    }

    /// Trader = `other` (as in P3): keeps the LP's ERC-20 -> Permit2 allowance for PosM intact.
    function swapper() internal view override returns (address) {
        return other;
    }
}
