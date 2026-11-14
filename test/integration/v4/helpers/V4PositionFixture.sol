// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {V4RouterFixture} from "./V4RouterFixture.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {FixturePrice} from "./FixturePrice.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {PositionDescriptor} from "@uniswap/v4-periphery/src/PositionDescriptor.sol";
import {IPositionDescriptor} from "@uniswap/v4-periphery/src/interfaces/IPositionDescriptor.sol";
import {IWETH9} from "@uniswap/v4-periphery/src/interfaces/external/IWETH9.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {PositionInfo} from "@uniswap/v4-periphery/src/libraries/PositionInfoLibrary.sol";
import {ReentrancyLock} from "@uniswap/v4-periphery/src/base/ReentrancyLock.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {RouterParameters} from "@uniswap/universal-router/contracts/types/RouterParameters.sol";
import {
    UnsupportedProtocol
} from "@uniswap/universal-router/contracts/deploy/UnsupportedProtocol.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";

/// @dev Fault injection ONLY. Default ERC20 behavior unchanged. Never a production token.
contract PositionTestUSDC is MockUSDC {
    PositionManager private target;
    bool private callback;
    bool private failOutput;
    bytes32 public callbackError;
    bytes32 public nftCallbackError;

    function configure(PositionManager p, bool reenter, bool fail) external {
        target = p;
        callback = reenter;
        failOutput = fail;
    }

    function transferFrom(address from, address to, uint256 amount) public override returns (bool) {
        bool result = super.transferFrom(from, to, amount);
        if (callback) {
            (bool ok, bytes memory reason) = address(target)
                .call(
                    abi.encodeCall(
                        target.modifyLiquidities,
                        (abi.encode(bytes(""), new bytes[](0)), type(uint256).max)
                    )
                );
            require(!ok, "reentry succeeded");
            callbackError = keccak256(reason);
            require(
                callbackError
                    == keccak256(abi.encodeWithSelector(ReentrancyLock.ContractLocked.selector)),
                "wrong lock"
            );
        }
        if (callback) {
            (bool ok, bytes memory reason) = address(target)
                .call(
                    abi.encodeCall(target.transferFrom, (address(this), address(this), uint256(1)))
                );
            nftCallbackError = keccak256(reason);
            require(
                !ok
                    && nftCallbackError
                        == keccak256(abi.encodeWithSignature("PoolManagerMustBeLocked()")),
                "NFT transfer lock"
            );
        }
        return result;
    }

    function transfer(address to, uint256 amount) public override returns (bool) {
        bool result = super.transfer(to, amount);
        return failOutput ? false : result;
    }
}

/// @dev Reuses P2 actors/token-order search strategy/router plans/assertions, but a FRESH unseeded
/// manager and official PosM positions ONLY. Never touches the P2-03 locked LocalLiquiditySeeder.
abstract contract V4PositionFixture is V4RouterFixture {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    using TransientStateLibrary for IPoolManager;
    PositionManager internal posm;
    PositionDescriptor internal descriptor;
    uint256 internal lastGas;
    uint256 internal constant CAP = 1000 ether;
    event log_named_uint(string key, uint256 value);

    function setUp() public virtual override {
        vm.warp(1000);
        user = vm.addr(USER_PK);
        stranger = vm.addr(STRANGER_PK);
        manager = new PoolManager(address(this));
        reader = new StateView(IPoolManager(address(manager)));
        weth = new WETH();
        below = orderedUSDC(true);
        above = orderedUSDC(false);
        permit2 = IPermit2(vm.deployCode(PERMIT2_ARTIFACT));
        descriptor = new PositionDescriptor(IPoolManager(address(manager)), address(weth), "ETH");
        posm = new PositionManager(
            IPoolManager(address(manager)),
            IAllowanceTransfer(address(permit2)),
            100000,
            IPositionDescriptor(address(descriptor)),
            IWETH9(address(weth))
        );
        unsupported = new UnsupportedProtocol();
        router = new UniversalRouter(
            RouterParameters({
                permit2: address(permit2),
                weth9: address(weth),
                v2Factory: address(unsupported),
                v3Factory: address(unsupported),
                pairInitCodeHash: bytes32(0),
                poolInitCodeHash: bytes32(0),
                v4PoolManager: address(manager),
                v3NFTPositionManager: address(unsupported),
                v4PositionManager: address(posm),
                spokePool: address(unsupported)
            })
        );
        manager.initialize(market(true).key, FixturePrice.encode(true, 3000));
        manager.initialize(market(false).key, FixturePrice.encode(false, 3000));
        fund(user, 2000 ether, 10_000_000e6);
        fund(stranger, 2000 ether, 10_000_000e6);
        fund(other, 2000 ether, 10_000_000e6);
        approvePosm(user);
        approvePosm(stranger);
        approvePosm(other);
    }

    function orderedUSDC(bool lower) private returns (MockUSDC) {
        bytes32 hash = keccak256(type(PositionTestUSDC).creationCode);
        for (uint256 salt; salt < 4096; ++salt) {
            address predicted = address(
                uint160(
                    uint256(
                        keccak256(
                            abi.encodePacked(bytes1(0xff), address(this), bytes32(salt), hash)
                        )
                    )
                )
            );
            if (lower ? predicted < address(weth) : predicted > address(weth)) {
                return new PositionTestUSDC{salt: bytes32(salt)}();
            }
        }
        revert CheckFailed("order search");
    }

    function approvePosm(address who) internal {
        address[3] memory ts = [address(weth), address(below), address(above)];
        for (uint256 i; i < 3; ++i) {
            vm.prank(who);
            ERC20(ts[i]).approve(address(permit2), i == 0 ? CAP : 1_000_000e6);
            vm.prank(who);
            permit2.approve(
                ts[i],
                address(posm),
                SafeCast.toUint160(i == 0 ? CAP : 1_000_000e6),
                u48(deadline())
            );
        }
    }

    function executePosition(address caller, bytes memory payload, uint256 when) internal {
        vm.prank(caller);
        uint256 before = gasleft();
        posm.modifyLiquidities(payload, when);
        lastGas = before - gasleft();
    }

    function paired(uint256 action, bytes memory p, Market memory m, bool pay, address recipient)
        internal
        pure
        returns (bytes memory)
    {
        bytes[] memory ps = new bytes[](2);
        ps[0] = p;
        ps[1] = pay
            ? abi.encode(m.key.currency0, m.key.currency1)
            : abi.encode(m.key.currency0, m.key.currency1, recipient);
        return abi.encode(
            abi.encodePacked(b1(action), b1(pay ? Actions.SETTLE_PAIR : Actions.TAKE_PAIR)), ps
        );
    }

    function mintPlan(Market memory m, uint128 l, uint128 max0, uint128 max1, address recipient)
        internal
        pure
        returns (bytes memory)
    {
        return paired(
            Actions.MINT_POSITION,
            abi.encode(m.key, m.lower, m.upper, uint256(l), max0, max1, recipient, bytes("")),
            m,
            true,
            recipient
        );
    }

    function changePlan(
        Market memory m,
        uint256 id,
        uint256 l,
        bool add,
        uint128 limit0,
        uint128 limit1,
        address recipient
    ) internal pure returns (bytes memory) {
        return paired(
            add ? Actions.INCREASE_LIQUIDITY : Actions.DECREASE_LIQUIDITY,
            abi.encode(id, l, limit0, limit1, bytes("")),
            m,
            add,
            recipient
        );
    }

    function burnPlan(Market memory m, uint256 id, uint128 min0, uint128 min1, address recipient)
        internal
        pure
        returns (bytes memory)
    {
        return
            paired(
                Actions.BURN_POSITION, abi.encode(id, min0, min1, bytes("")), m, false, recipient
            );
    }

    /// Rational amount reference, handles in-range and either one-sided range.
    function principal(Market memory m, uint128 l, bool roundUp)
        internal
        view
        returns (uint256 a0, uint256 a1)
    {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        uint256 sa = TickMath.getSqrtPriceAtTick(m.lower);
        uint256 sb = TickMath.getSqrtPriceAtTick(m.upper);
        uint256 p = sp < sa ? sa : sp > sb ? sb : sp;
        uint256 n0 = uint256(l) << 96;
        a0 = roundUp
            ? FullMath.mulDivRoundingUp(n0, sb - p, sb * p)
            : FullMath.mulDiv(n0, sb - p, sb * p);
        a1 = roundUp
            ? FullMath.mulDivRoundingUp(l, p - sa, 1 << 96)
            : FullMath.mulDiv(l, p - sa, 1 << 96);
    }

    function cleanPosition(Market memory m) internal view {
        IPoolManager pm = IPoolManager(address(manager));
        eqi(pm.currencyDelta(address(posm), m.key.currency0), 0, "PosM delta0");
        eqi(pm.currencyDelta(address(posm), m.key.currency1), 0, "PosM delta1");
        eq(pm.getNonzeroDeltaCount(), 0, "nonzero delta count");
        check(!pm.isUnlocked(), "locked manager");
        check(posm.msgSender() == address(0), "locker cleared");
        eq(token0(m).balanceOf(address(posm)), 0, "PosM residue0");
        eq(token1(m).balanceOf(address(posm)), 0, "PosM residue1");
    }

    function verifyPosition(Market memory m, uint256 id, address owner, uint128 l) internal view {
        eq(posm.getPositionLiquidity(id), l, "NFT liquidity");
        check(posm.ownerOf(id) == owner, "NFT owner");
        (PoolKey memory key, PositionInfo info) = posm.getPoolAndPositionInfo(id);
        check(PoolId.unwrap(key.toId()) == PoolId.unwrap(m.id), "full key");
        eqi(info.tickLower(), m.lower, "lower");
        eqi(info.tickUpper(), m.upper, "upper");
        check(info.poolId() == bytes25(PoolId.unwrap(m.id)), "packed id");
        (uint128 raw,,) = IPoolManager(address(manager))
            .getPositionInfo(m.id, address(posm), m.lower, m.upper, bytes32(id));
        eq(raw, l, "core PosM/salt liquidity");
        (raw,,) = IPoolManager(address(manager))
            .getPositionInfo(m.id, owner, m.lower, m.upper, bytes32(id));
        eq(raw, 0, "NFT user is not core owner");
        cleanPosition(m);
    }

    function mintChecked(Market memory m, address payer, address recipient, uint128 l)
        internal
        returns (uint256 id)
    {
        (uint256 a, uint256 b) = principal(m, l, true);
        id = posm.nextTokenId();
        uint256 cash0 = token0(m).balanceOf(payer);
        uint256 cash1 = token1(m).balanceOf(payer);
        uint256 pm0 = token0(m).balanceOf(address(manager));
        uint256 pm1 = token1(m).balanceOf(address(manager));
        (uint160 allow0,,) = permit2.allowance(payer, address(token0(m)), address(posm));
        (uint160 allow1,,) = permit2.allowance(payer, address(token1(m)), address(posm));
        executePosition(
            payer,
            mintPlan(m, l, SafeCast.toUint128(a), SafeCast.toUint128(b), recipient),
            deadline()
        );
        eq(cash0 - token0(m).balanceOf(payer), a, "mint payer0");
        eq(cash1 - token1(m).balanceOf(payer), b, "mint payer1");
        eq(token0(m).balanceOf(address(manager)) - pm0, a, "mint core0");
        eq(token1(m).balanceOf(address(manager)) - pm1, b, "mint core1");
        (uint160 after0,,) = permit2.allowance(payer, address(token0(m)), address(posm));
        (uint160 after1,,) = permit2.allowance(payer, address(token1(m)), address(posm));
        eq(allow0 - after0, a, "PosM Permit2 debit0");
        eq(allow1 - after1, b, "PosM Permit2 debit1");
        verifyPosition(m, id, recipient, l);
    }

    function fees(Market memory m, uint256 id) internal view returns (uint256 a, uint256 b) {
        (uint128 l, uint256 last0, uint256 last1) = IPoolManager(address(manager))
            .getPositionInfo(m.id, address(posm), m.lower, m.upper, bytes32(id));
        (uint256 g0, uint256 g1) =
            IPoolManager(address(manager)).getFeeGrowthInside(m.id, m.lower, m.upper);
        a = FullMath.mulDiv(g0 - last0, l, 1 << 128);
        b = FullMath.mulDiv(g1 - last1, l, 1 << 128);
    }

    function withdrawChecked(
        Market memory m,
        uint256 id,
        address caller,
        address recipient,
        uint128 l,
        bool burn
    ) internal returns (uint256 a, uint256 b) {
        (a, b) = principal(m, l, false);
        (uint256 f0, uint256 f1) = fees(m, id);
        uint256 before0 = token0(m).balanceOf(recipient);
        uint256 before1 = token1(m).balanceOf(recipient);
        uint256 core0 = token0(m).balanceOf(address(manager));
        uint256 core1 = token1(m).balanceOf(address(manager));
        bytes memory plan = burn
            ? burnPlan(m, id, SafeCast.toUint128(a), SafeCast.toUint128(b), recipient)
            : changePlan(m, id, l, false, SafeCast.toUint128(a), SafeCast.toUint128(b), recipient);
        executePosition(caller, plan, deadline());
        a += f0;
        b += f1;
        eq(token0(m).balanceOf(recipient) - before0, a, "withdraw0=principal+fees");
        eq(token1(m).balanceOf(recipient) - before1, b, "withdraw1=principal+fees");
        eq(core0 - token0(m).balanceOf(address(manager)), a, "withdraw core0");
        eq(core1 - token1(m).balanceOf(address(manager)), b, "withdraw core1");
        cleanPosition(m);
    }

    function swapFees(Market memory m, bool wethIn, uint256 input) internal {
        (ERC20 tin,) = tokens(m, wethIn);
        approveRouter(other, tin, input, deadline());
        (bytes memory commands, bytes[] memory inputs) = planExactIn(m, wethIn, input, 1, true);
        vm.prank(other);
        router.execute(commands, inputs, deadline());
        assertRouterClean(m);
    }

    function positionSnapshot(Market memory m, uint256 id) internal view returns (bytes32 h) {
        (bool exists, bytes memory ownerData) =
            address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
        h = keccak256(abi.encode(exists, ownerData));
        h = keccak256(
            abi.encode(
                h,
                fingerprint(m, user),
                fingerprint(m, stranger),
                fingerprint(m, other),
                posm.nextTokenId(),
                posm.positionInfo(id),
                posm.getApproved(id)
            )
        );
        (uint128 l, uint256 g0, uint256 g1) = IPoolManager(address(manager))
            .getPositionInfo(m.id, address(posm), m.lower, m.upper, bytes32(id));
        h = keccak256(abi.encode(h, l, g0, g1, reader.getLiquidity(m.id)));
        address[3] memory actors = [user, stranger, other];
        for (uint256 i; i < 3; ++i) {
            (uint160 a0, uint48 e0, uint48 n0) =
                permit2.allowance(actors[i], address(token0(m)), address(posm));
            (uint160 a1, uint48 e1, uint48 n1) =
                permit2.allowance(actors[i], address(token1(m)), address(posm));
            h = keccak256(abi.encode(h, posm.balanceOf(actors[i]), a0, e0, n0, a1, e1, n1));
        }
    }

    function rejectPosition(
        Market memory m,
        uint256 id,
        address caller,
        bytes memory plan,
        uint256 when,
        bytes memory expected
    ) internal {
        bytes32 before = positionSnapshot(m, id);
        expectRevert(
            caller,
            address(posm),
            abi.encodeCall(posm.modifyLiquidities, (plan, when)),
            expected,
            "position expected revert"
        );
        check(positionSnapshot(m, id) == before, "atomic PosM rollback");
        cleanPosition(m);
    }
}
