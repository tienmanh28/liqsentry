// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {ISignatureTransfer} from "permit2/src/interfaces/ISignatureTransfer.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {
    IUniversalRouter
} from "@uniswap/universal-router/contracts/interfaces/IUniversalRouter.sol";
import {RouterParameters} from "@uniswap/universal-router/contracts/types/RouterParameters.sol";
import {
    UnsupportedProtocol
} from "@uniswap/universal-router/contracts/deploy/UnsupportedProtocol.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {FixturePrice} from "./FixturePrice.sol";
import {V4SwapReference} from "./V4SwapReference.sol";

interface RouterVm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
    function deal(address account, uint256 amount) external;
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
    function addr(uint256 privateKey) external pure returns (address);
    function sign(uint256 privateKey, bytes32 digest)
        external
        pure
        returns (uint8 v, bytes32 r, bytes32 s);
    function deployCode(string calldata artifactPath) external returns (address);
    function readFile(string calldata path) external view returns (string memory);
    function parseJsonString(string calldata json, string calldata key)
        external
        pure
        returns (string memory);
    function parseJsonUint(string calldata json, string calldata key)
        external
        pure
        returns (uint256);
    function parseJsonBool(string calldata json, string calldata key) external pure returns (bool);
}

/// @dev P2-02 shared LOCAL fixture: official PoolManager, official Permit2 (compiled separately
/// with exact solc 0.8.17, `FOUNDRY_PROFILE=permit2 forge build`), official UniversalRouter 2.1.2
/// with every non-v4 constructor target mapped to the official UnsupportedProtocol (as upstream
/// DeployUniversalRouter.mapUnsupported does). Liquidity is seeded ONLY in setUp through the P2-01
/// test adapter; no application path uses that adapter. Keys are Foundry-derived local test keys.
abstract contract V4RouterFixture {
    using PoolIdLibrary for PoolKey;
    using TransientStateLibrary for IPoolManager;

    RouterVm internal constant vm =
        RouterVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    string internal constant PERMIT2_ARTIFACT = "out-permit2/Permit2.sol/Permit2.json";

    uint24 internal constant FEE = 3000;
    int24 internal constant SPACING = 60;
    uint128 internal constant LIQ = 2e16;
    int24 internal constant LOWER_WETH0 = -202260;
    int24 internal constant UPPER_WETH0 = -190260;
    int24 internal constant LOWER_WETH1 = 190200;
    int24 internal constant UPPER_WETH1 = 202200;
    uint256 internal constant TTL = 600;

    // Deterministic LOCAL test keys only; never a user wallet.
    uint256 internal constant USER_PK = uint256(keccak256("liqsentry.p2-02.local-test-key.user"));
    uint256 internal constant STRANGER_PK =
        uint256(keccak256("liqsentry.p2-02.local-test-key.stranger"));

    bytes32 internal constant SWAP_SIG =
        keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)");
    bytes32 internal constant TRANSFER_SIG = keccak256("Transfer(address,address,uint256)");
    // Independently written EIP-712 type strings (cross-checked against PermitHash in tests).
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,uint256 chainId,address verifyingContract)");
    bytes32 internal constant PERMIT_DETAILS_TYPEHASH =
        keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)");
    bytes32 internal constant PERMIT_SINGLE_TYPEHASH = keccak256(
        "PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
    );
    bytes32 internal constant TOKEN_PERMISSIONS_TYPEHASH =
        keccak256("TokenPermissions(address token,uint256 amount)");
    bytes32 internal constant PERMIT_TRANSFER_FROM_TYPEHASH = keccak256(
        "PermitTransferFrom(TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline)TokenPermissions(address token,uint256 amount)"
    );

    PoolManager internal manager;
    StateView internal reader;
    WETH internal weth;
    MockUSDC internal below; // address < WETH => WETH is currency1
    MockUSDC internal above; // address > WETH => WETH is currency0
    IPermit2 internal permit2;
    UnsupportedProtocol internal unsupported;
    UniversalRouter internal router;
    PoolModifyLiquidityTest internal liquidityAdapter; // setUp seeding only

    address internal user;
    address internal stranger;
    address internal immutable lp = actor("lp");
    address internal immutable other = actor("other");

    struct Market {
        PoolKey key;
        PoolId id;
        bool wethIs0;
        MockUSDC usdc;
        int24 lower;
        int24 upper;
    }

    struct Fingerprint {
        uint160 price;
        int24 tick;
        uint128 liquidity;
        uint256 growth0;
        uint256 growth1;
        uint256 managerWeth;
        uint256 managerUsdc;
        uint256 actorWeth;
        uint256 actorUsdc;
        uint256 routerWeth;
        uint256 routerUsdc;
        uint256 routerEth;
        uint256 erc20ToPermit2Weth;
        uint256 erc20ToPermit2Usdc;
        uint160 permit2WethAmount;
        uint48 permit2WethExpiration;
        uint48 permit2WethNonce;
        uint160 permit2UsdcAmount;
        uint48 permit2UsdcExpiration;
        uint48 permit2UsdcNonce;
    }

    error CheckFailed(string what);
    error UintMismatch(string what, uint256 actual, uint256 expected);
    error IntMismatch(string what, int256 actual, int256 expected);
    error CallDidNotRevert(string what);
    error WrongRevert(string what, bytes actual, bytes expected);

    function setUp() public virtual {
        user = vm.addr(USER_PK);
        stranger = vm.addr(STRANGER_PK);
        manager = new PoolManager(address(this));
        reader = new StateView(IPoolManager(address(manager)));
        weth = new WETH();
        below = deployUSDC(true);
        above = deployUSDC(false);
        permit2 = IPermit2(vm.deployCode(PERMIT2_ARTIFACT));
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
                v4PositionManager: address(unsupported),
                spokePool: address(unsupported)
            })
        );
        liquidityAdapter = new PoolModifyLiquidityTest(IPoolManager(address(manager)));

        manager.initialize(market(true).key, FixturePrice.encode(true, 3000));
        manager.initialize(market(false).key, FixturePrice.encode(false, 3000));
        fund(lp, 1000 ether, 10_000_000e6);
        seed(market(true));
        seed(market(false));
        fund(user, 2000 ether, 1_000_000e6);
    }

    // ---------------------------------------------------------------- fixtures

    function actor(string memory name) internal pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked("liqsentry.p2-02.", name)))));
    }

    function deployUSDC(bool lower) private returns (MockUSDC) {
        bytes32 codeHash = keccak256(type(MockUSDC).creationCode);
        for (uint256 salt; salt < 4096; ++salt) {
            address predicted = address(
                uint160(
                    uint256(
                        keccak256(
                            abi.encodePacked(bytes1(0xff), address(this), bytes32(salt), codeHash)
                        )
                    )
                )
            );
            if (lower ? predicted < address(weth) : predicted > address(weth)) {
                MockUSDC token = new MockUSDC{salt: bytes32(salt)}();
                check(address(token) == predicted, "CREATE2 prediction");
                return token;
            }
        }
        revert CheckFailed("unable to find actual token ordering");
    }

    function fund(address who, uint256 wethAmount, uint256 usdcAmount) internal {
        if (wethAmount > 0) {
            vm.deal(who, wethAmount);
            vm.prank(who);
            weth.deposit{value: wethAmount}();
        }
        if (usdcAmount > 0) {
            below.mint(who, usdcAmount);
            above.mint(who, usdcAmount);
        }
    }

    /// Test-only liquidity seeding through the P2-01 adapter with exact approvals.
    function seed(Market memory m) private {
        (uint160 sp,,,) = reader.getSlot0(m.id);
        (uint256 e0, uint256 e1) = V4SwapReference.depositInRange(
            sp, TickMath.getSqrtPriceAtTick(m.lower), TickMath.getSqrtPriceAtTick(m.upper), LIQ
        );
        vm.prank(lp);
        token0(m).approve(address(liquidityAdapter), e0);
        vm.prank(lp);
        token1(m).approve(address(liquidityAdapter), e1);
        vm.prank(lp);
        liquidityAdapter.modifyLiquidity(
            m.key, ModifyLiquidityParams(m.lower, m.upper, int256(uint256(LIQ)), bytes32(0)), ""
        );
        eq(reader.getLiquidity(m.id), LIQ, "seeded liquidity");
    }

    function market(bool wethIs0) internal view returns (Market memory m) {
        m.wethIs0 = wethIs0;
        m.usdc = wethIs0 ? above : below;
        address usdc = address(m.usdc);
        m.key = PoolKey(
            Currency.wrap(wethIs0 ? address(weth) : usdc),
            Currency.wrap(wethIs0 ? usdc : address(weth)),
            FEE,
            SPACING,
            IHooks(address(0))
        );
        check(Currency.unwrap(m.key.currency0) < Currency.unwrap(m.key.currency1), "sorted key");
        m.id = m.key.toId();
        (m.lower, m.upper) = wethIs0 ? (LOWER_WETH0, UPPER_WETH0) : (LOWER_WETH1, UPPER_WETH1);
    }

    function token0(Market memory m) internal view returns (ERC20) {
        return m.wethIs0 ? ERC20(address(weth)) : ERC20(address(m.usdc));
    }

    function token1(Market memory m) internal view returns (ERC20) {
        return m.wethIs0 ? ERC20(address(m.usdc)) : ERC20(address(weth));
    }

    function tokens(Market memory m, bool wethIn) internal view returns (ERC20 tin, ERC20 tout) {
        return wethIn
            ? (ERC20(address(weth)), ERC20(address(m.usdc)))
            : (ERC20(address(m.usdc)), ERC20(address(weth)));
    }

    function deadline() internal view returns (uint256) {
        return block.timestamp + TTL;
    }

    function u48(uint256 x) internal pure returns (uint48) {
        if (x > type(uint48).max) revert CheckFailed("uint48 overflow");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint48(x); // bounded by the explicit check above
    }

    // ---------------------------------------------------------------- assertions

    function check(bool ok, string memory what) internal pure {
        if (!ok) revert CheckFailed(what);
    }

    function eq(uint256 actual, uint256 expected, string memory what) internal pure {
        if (actual != expected) revert UintMismatch(what, actual, expected);
    }

    function eqi(int256 actual, int256 expected, string memory what) internal pure {
        if (actual != expected) revert IntMismatch(what, actual, expected);
    }

    function expectRevert(
        address caller,
        address target,
        bytes memory data,
        bytes memory expected,
        string memory what
    ) internal {
        vm.prank(caller);
        (bool ok, bytes memory reason) = target.call(data);
        if (ok) revert CallDidNotRevert(what);
        if (keccak256(reason) != keccak256(expected)) revert WrongRevert(what, reason, expected);
    }

    function expectRouterRevert(
        address caller,
        bytes memory commands,
        bytes[] memory inputs,
        uint256 when,
        bytes memory expected,
        string memory what
    ) internal {
        expectRevert(
            caller,
            address(router),
            abi.encodeCall(IUniversalRouter.execute, (commands, inputs, when)),
            expected,
            what
        );
    }

    function stringError(string memory message) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("Error(string)", message);
    }

    function assertRouterClean(Market memory m) internal view {
        IPoolManager pm = IPoolManager(address(manager));
        eqi(pm.currencyDelta(address(router), m.key.currency0), 0, "router delta0 closed");
        eqi(pm.currencyDelta(address(router), m.key.currency1), 0, "router delta1 closed");
        eq(pm.getNonzeroDeltaCount(), 0, "no unresolved currency deltas");
        check(!pm.isUnlocked(), "manager relocked");
        check(router.msgSender() == address(0), "router locker cleared");
        eq(weth.balanceOf(address(router)), 0, "no WETH stranded on router");
        eq(m.usdc.balanceOf(address(router)), 0, "no MockUSDC stranded on router");
        eq(address(router).balance, 0, "no ETH stranded on router");
    }

    function fingerprint(Market memory m, address who) internal view returns (bytes32) {
        Fingerprint memory f;
        (f.price, f.tick,,) = reader.getSlot0(m.id);
        f.liquidity = reader.getLiquidity(m.id);
        (f.growth0, f.growth1) = reader.getFeeGrowthGlobals(m.id);
        f.managerWeth = weth.balanceOf(address(manager));
        f.managerUsdc = m.usdc.balanceOf(address(manager));
        f.actorWeth = weth.balanceOf(who);
        f.actorUsdc = m.usdc.balanceOf(who);
        f.routerWeth = weth.balanceOf(address(router));
        f.routerUsdc = m.usdc.balanceOf(address(router));
        f.routerEth = address(router).balance;
        f.erc20ToPermit2Weth = weth.allowance(who, address(permit2));
        f.erc20ToPermit2Usdc = m.usdc.allowance(who, address(permit2));
        (f.permit2WethAmount, f.permit2WethExpiration, f.permit2WethNonce) =
            permit2.allowance(who, address(weth), address(router));
        (f.permit2UsdcAmount, f.permit2UsdcExpiration, f.permit2UsdcNonce) =
            permit2.allowance(who, address(m.usdc), address(router));
        return keccak256(abi.encode(f));
    }

    // ---------------------------------------------------------------- approvals

    /// Layer 1 (ERC-20 -> Permit2) and Layer 2 (Permit2 -> UniversalRouter), both bounded.
    function approveRouter(address who, ERC20 token, uint256 amount, uint256 expiration) internal {
        vm.prank(who);
        token.approve(address(permit2), amount);
        vm.prank(who);
        permit2.approve(
            address(token), address(router), SafeCast.toUint160(amount), u48(expiration)
        );
    }

    // ---------------------------------------------------------------- plans

    function v4Swap(bytes memory actions, bytes[] memory params)
        internal
        pure
        returns (bytes memory commands, bytes[] memory inputs)
    {
        commands = abi.encodePacked(b1(Commands.V4_SWAP));
        inputs = new bytes[](1);
        inputs[0] = abi.encode(actions, params);
    }

    function currencies(Market memory m, bool wethIn)
        internal
        pure
        returns (bool zeroForOne, Currency cin, Currency cout)
    {
        zeroForOne = wethIn == m.wethIs0; // input is currency0 <=> zeroForOne
        (cin, cout) =
            zeroForOne ? (m.key.currency0, m.key.currency1) : (m.key.currency1, m.key.currency0);
    }

    /// Exact input. fixedInput=true: ADR-0004 option A `0x06 0b 0f`
    /// (SWAP_EXACT_IN_SINGLE, SETTLE(input, amountIn, payerIsUser), TAKE_ALL(output, minOut)).
    /// fixedInput=false: `0x06 0c 0f` (SETTLE_ALL(input, amountIn) pays only the actual debt).
    function planExactIn(
        Market memory m,
        bool wethIn,
        uint256 amountIn,
        uint256 minOut,
        bool fixedInput
    ) internal pure returns (bytes memory commands, bytes[] memory inputs) {
        return planExactInSplit(m, wethIn, amountIn, minOut, minOut, fixedInput);
    }

    /// Same plan with independent swap-level amountOutMinimum and TAKE_ALL minimum.
    function planExactInSplit(
        Market memory m,
        bool wethIn,
        uint256 amountIn,
        uint256 swapMinOut,
        uint256 takeMinOut,
        bool fixedInput
    ) internal pure returns (bytes memory commands, bytes[] memory inputs) {
        (bool zeroForOne, Currency cin, Currency cout) = currencies(m, wethIn);
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: m.key,
                zeroForOne: zeroForOne,
                amountIn: SafeCast.toUint128(amountIn),
                amountOutMinimum: SafeCast.toUint128(swapMinOut),
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        bytes memory actions;
        if (fixedInput) {
            actions = actionBytes(Actions.SWAP_EXACT_IN_SINGLE, Actions.SETTLE, Actions.TAKE_ALL);
            params[1] = abi.encode(cin, amountIn, true);
        } else {
            actions =
                actionBytes(Actions.SWAP_EXACT_IN_SINGLE, Actions.SETTLE_ALL, Actions.TAKE_ALL);
            params[1] = abi.encode(cin, amountIn);
        }
        params[2] = abi.encode(cout, takeMinOut);
        return v4Swap(actions, params);
    }

    /// Exact output: ADR-0004 `0x08 0c 0f`
    /// (SWAP_EXACT_OUT_SINGLE, SETTLE_ALL(input, maxIn), TAKE_ALL(output, amountOut)).
    function planExactOut(Market memory m, bool wethIn, uint256 amountOut, uint256 maxIn)
        internal
        pure
        returns (bytes memory commands, bytes[] memory inputs)
    {
        return planExactOutSplit(m, wethIn, amountOut, maxIn, maxIn);
    }

    /// Same plan with independent swap-level amountInMaximum and SETTLE_ALL maximum.
    function planExactOutSplit(
        Market memory m,
        bool wethIn,
        uint256 amountOut,
        uint256 swapMaxIn,
        uint256 settleMaxIn
    ) internal pure returns (bytes memory commands, bytes[] memory inputs) {
        (bool zeroForOne, Currency cin, Currency cout) = currencies(m, wethIn);
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactOutputSingleParams({
                poolKey: m.key,
                zeroForOne: zeroForOne,
                amountOut: SafeCast.toUint128(amountOut),
                amountInMaximum: SafeCast.toUint128(swapMaxIn),
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        params[1] = abi.encode(cin, settleMaxIn);
        params[2] = abi.encode(cout, amountOut);
        return v4Swap(
            actionBytes(Actions.SWAP_EXACT_OUT_SINGLE, Actions.SETTLE_ALL, Actions.TAKE_ALL), params
        );
    }

    function actionBytes(uint256 a, uint256 b, uint256 c) internal pure returns (bytes memory) {
        return abi.encodePacked(b1(a), b1(b), b1(c));
    }

    /// One command/action byte from a pinned library constant, with an explicit range check.
    function b1(uint256 x) internal pure returns (bytes1) {
        if (x > type(uint8).max) revert CheckFailed("byte overflow");
        // forge-lint: disable-next-line(unsafe-typecast)
        return bytes1(uint8(x)); // bounded by the explicit check above
    }

    // ---------------------------------------------------------------- EIP-712 (independent)

    function permit2Domain() internal view returns (bytes32) {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("Permit2"), block.chainid, address(permit2))
        );
    }

    function digest(bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", permit2Domain(), structHash));
    }

    function signDigest(uint256 pk, bytes32 d) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, d);
        return abi.encodePacked(r, s, v);
    }

    function signPermitSingle(uint256 pk, IAllowanceTransfer.PermitSingle memory p)
        internal
        view
        returns (bytes memory)
    {
        bytes32 details = keccak256(
            abi.encode(
                PERMIT_DETAILS_TYPEHASH,
                p.details.token,
                p.details.amount,
                p.details.expiration,
                p.details.nonce
            )
        );
        return signDigest(
            pk,
            digest(keccak256(abi.encode(PERMIT_SINGLE_TYPEHASH, details, p.spender, p.sigDeadline)))
        );
    }

    function signTransfer(
        uint256 pk,
        ISignatureTransfer.PermitTransferFrom memory p,
        address spender
    ) internal view returns (bytes memory) {
        bytes32 permitted = keccak256(
            abi.encode(TOKEN_PERMISSIONS_TYPEHASH, p.permitted.token, p.permitted.amount)
        );
        return signDigest(
            pk,
            digest(
                keccak256(
                    abi.encode(
                        PERMIT_TRANSFER_FROM_TYPEHASH, permitted, spender, p.nonce, p.deadline
                    )
                )
            )
        );
    }
}
