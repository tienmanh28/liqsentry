// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {V4RouterFixture} from "./helpers/V4RouterFixture.sol";
import {V4SwapReference} from "./helpers/V4SwapReference.sol";
import {LocalLiquiditySeeder} from "../../../script/local/LocalLiquiditySeeder.sol";

/// P2-03: the guarded Lab-only seeder used on Anvil instead of the unauthenticated upstream
/// PoolModifyLiquidityTest (P201-O2). Owner-only, PoolManager-only callback, add-only, pulls only
/// from the owner, no removal path.
contract V4LocalSeederTest is V4RouterFixture {
    using TransientStateLibrary for IPoolManager;

    LocalLiquiditySeeder private seeder;
    uint128 private constant SEED = 1e15;

    function setUp() public override {
        super.setUp();
        seeder = new LocalLiquiditySeeder(IPoolManager(address(manager)), lp);
    }

    function testOwnerSeedsExactAmountsAndSeederOwnsPosition() public {
        Market memory m = market(true);
        (uint160 sp,,,) = reader.getSlot0(m.id);
        (uint256 e0, uint256 e1) = V4SwapReference.depositInRange(
            sp, TickMath.getSqrtPriceAtTick(m.lower), TickMath.getSqrtPriceAtTick(m.upper), SEED
        );
        vm.prank(lp);
        token0(m).approve(address(seeder), e0);
        vm.prank(lp);
        token1(m).approve(address(seeder), e1);
        uint256 b0 = token0(m).balanceOf(lp);
        uint256 b1 = token1(m).balanceOf(lp);
        vm.prank(lp);
        BalanceDelta d = seeder.seed(m.key, m.lower, m.upper, SEED);
        eqi(d.amount0(), -SafeCast.toInt256(e0), "delta0 = -ceil amount0");
        eqi(d.amount1(), -SafeCast.toInt256(e1), "delta1 = -ceil amount1");
        eq(b0 - token0(m).balanceOf(lp), e0, "owner paid token0");
        eq(b1 - token1(m).balanceOf(lp), e1, "owner paid token1");
        (uint128 pos,,) = reader.getPositionInfo(m.id, address(seeder), m.lower, m.upper, 0);
        eq(pos, SEED, "core position owner = seeder contract");
        (uint128 lpPos,,) = reader.getPositionInfo(m.id, lp, m.lower, m.upper, 0);
        eq(lpPos, 0, "LP EOA owns nothing in core");
        eq(reader.getLiquidity(m.id), LIQ + SEED, "active liquidity read-back");
        IPoolManager pm = IPoolManager(address(manager));
        eqi(pm.currencyDelta(address(seeder), m.key.currency0), 0, "seeder delta0 settled");
        eqi(pm.currencyDelta(address(seeder), m.key.currency1), 0, "seeder delta1 settled");
        eq(pm.getNonzeroDeltaCount(), 0, "no open deltas");
    }

    function testOnlyOwnerOnlyManagerAndNoZeroSeed() public {
        Market memory m = market(true);
        // A stranger cannot seed, even though the owner has approved the seeder.
        vm.prank(lp);
        token0(m).approve(address(seeder), type(uint256).max); // isolated Lab actor only
        vm.prank(lp);
        token1(m).approve(address(seeder), type(uint256).max);
        bytes32 fp = fingerprint(m, lp);
        expectRevert(
            stranger,
            address(seeder),
            abi.encodeCall(LocalLiquiditySeeder.seed, (m.key, m.lower, m.upper, SEED)),
            abi.encodeWithSelector(LocalLiquiditySeeder.NotOwner.selector, stranger),
            "owner-only seed"
        );
        expectRevert(
            stranger,
            address(seeder),
            abi.encodeCall(
                LocalLiquiditySeeder.unlockCallback, (abi.encode(m.key, m.lower, m.upper, SEED))
            ),
            abi.encodeWithSelector(LocalLiquiditySeeder.NotPoolManager.selector, stranger),
            "manager-only callback"
        );
        expectRevert(
            lp,
            address(seeder),
            abi.encodeCall(LocalLiquiditySeeder.seed, (m.key, m.lower, m.upper, uint128(0))),
            abi.encodeWithSelector(LocalLiquiditySeeder.ZeroLiquidity.selector),
            "zero liquidity"
        );
        check(fingerprint(m, lp) == fp, "rejected seeding left no state change");
    }

    function testSeederPullsOnlyFromOwnerAndRollsBackOnShortfall() public {
        Market memory m = market(true);
        // The stranger approves the seeder generously; the owner approves token0 only.
        vm.prank(stranger);
        ERC20(address(weth)).approve(address(seeder), type(uint256).max);
        vm.prank(lp);
        token0(m).approve(address(seeder), type(uint256).max);
        uint256 strangerBefore = weth.balanceOf(stranger);
        bytes32 fp = fingerprint(m, lp);
        // token1 transferFrom(owner) fails after token0 already settled => whole unlock reverts.
        expectRevert(
            lp,
            address(seeder),
            abi.encodeCall(LocalLiquiditySeeder.seed, (m.key, m.lower, m.upper, SEED)),
            abi.encodeWithSignature("Panic(uint256)", 0x11),
            "owner token1 allowance missing"
        );
        check(fingerprint(m, lp) == fp, "atomic rollback");
        eq(weth.balanceOf(stranger), strangerBefore, "never pulls from non-owner");
        (uint128 pos,,) = reader.getPositionInfo(m.id, address(seeder), m.lower, m.upper, 0);
        eq(pos, 0, "no position created");
    }
}
