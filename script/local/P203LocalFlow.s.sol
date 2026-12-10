// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {RouterParameters} from "@uniswap/universal-router/contracts/types/RouterParameters.sol";
import {
    UnsupportedProtocol
} from "@uniswap/universal-router/contracts/deploy/UnsupportedProtocol.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {MockUSDC} from "../../test/integration/v4/helpers/MockUSDC.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";
import {V4SwapReference} from "../../test/integration/v4/helpers/V4SwapReference.sol";
import {LocalLiquiditySeeder} from "./LocalLiquiditySeeder.sol";

interface P203Vm {
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
    function envAddress(string calldata name) external view returns (address);
    function deployCode(string calldata artifactPath) external returns (address);
}

/// @dev P2-03 LOCAL ANVIL flow (chain 31337 only). Broadcast with node-unlocked Anvil dev
/// accounts: `forge script ... --broadcast --unlocked --sender $P203_DEPLOYER` (see p203_run.sh).
/// No private key, mnemonic or public RPC is read or stored. Lab policy (Owner, P2-03 only):
/// exact-input uses ADR-0004 option A `0x060b0f` (fixed SETTLE => full-input-or-revert); exact
/// output uses `0x080c0f`; every approval is finite with a short Permit2 expiration and is revoked
/// at the end. Nothing here approves ADR-0004 for production.
contract P203LocalFlow {
    using PoolIdLibrary for PoolKey;

    P203Vm private constant vm = P203Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    string private constant PERMIT2_ARTIFACT = "out-permit2/Permit2.sol/Permit2.json";
    uint256 private constant ANVIL_CHAIN_ID = 31337;
    uint24 private constant FEE = 3000;
    int24 private constant SPACING = 60;
    uint128 private constant LIQ = 2e16;
    uint256 private constant TTL = 600; // router deadline AND Permit2 expiration horizon (seconds)

    struct Deployment {
        address manager;
        address stateView;
        address weth;
        address usdc;
        address permit2;
        address unsupported;
        address router;
        address seeder;
        bytes32 poolId;
        bool wethIs0;
    }

    error WrongChain(uint256 chainId);
    error InvalidRoles();

    function run() external returns (Deployment memory d) {
        if (block.chainid != ANVIL_CHAIN_ID) revert WrongChain(block.chainid);
        address deployer = vm.envAddress("P203_DEPLOYER");
        address lp = vm.envAddress("P203_LP");
        address trader = vm.envAddress("P203_TRADER");
        if (
            deployer == address(0) || lp == address(0) || trader == address(0) || deployer == lp
                || deployer == trader || lp == trader
        ) revert InvalidRoles();

        d = deploy(deployer, lp, trader);
        seed(d, lp);
        trade(d, trader);
    }

    // ------------------------------------------------------------------ deployment

    function deploy(address deployer, address lp, address trader)
        private
        returns (Deployment memory d)
    {
        vm.startBroadcast(deployer);
        d.manager = address(new PoolManager(deployer));
        d.stateView = address(new StateView(IPoolManager(d.manager)));
        d.weth = address(new WETH());
        d.usdc = address(new MockUSDC());
        d.permit2 = vm.deployCode(PERMIT2_ARTIFACT); // official Permit2, exact solc 0.8.17
        d.unsupported = address(new UnsupportedProtocol());
        d.router = address(
            new UniversalRouter(
                RouterParameters({
                    permit2: d.permit2,
                    weth9: d.weth,
                    v2Factory: d.unsupported,
                    v3Factory: d.unsupported,
                    pairInitCodeHash: bytes32(0),
                    poolInitCodeHash: bytes32(0),
                    v4PoolManager: d.manager,
                    v3NFTPositionManager: d.unsupported,
                    v4PositionManager: d.unsupported,
                    spokePool: d.unsupported
                })
            )
        );
        d.seeder = address(new LocalLiquiditySeeder(IPoolManager(d.manager), lp));
        d.wethIs0 = d.weth < d.usdc;
        PoolKey memory key = poolKey(d);
        d.poolId = PoolId.unwrap(key.toId());
        IPoolManager(d.manager).initialize(key, FixturePrice.encode(d.wethIs0, 3000));
        MockUSDC(d.usdc).mint(lp, 1_000_000e6); // test-only token, unrestricted mint
        MockUSDC(d.usdc).mint(trader, 100_000e6);
        vm.stopBroadcast();
    }

    function poolKey(Deployment memory d) internal pure returns (PoolKey memory) {
        return PoolKey(
            Currency.wrap(d.wethIs0 ? d.weth : d.usdc),
            Currency.wrap(d.wethIs0 ? d.usdc : d.weth),
            FEE,
            SPACING,
            IHooks(address(0))
        );
    }

    function range(bool wethIs0) internal pure returns (int24 lower, int24 upper) {
        return wethIs0 ? (int24(-202260), int24(-190260)) : (int24(190200), int24(202200));
    }

    // ------------------------------------------------------------------ liquidity (LP)

    function seed(Deployment memory d, address lp) private {
        StateView reader = StateView(d.stateView);
        (uint160 sp,,,) = reader.getSlot0(PoolId.wrap(d.poolId));
        (int24 lower, int24 upper) = range(d.wethIs0);
        (uint256 e0, uint256 e1) = V4SwapReference.depositInRange(
            sp, TickMath.getSqrtPriceAtTick(lower), TickMath.getSqrtPriceAtTick(upper), LIQ
        );
        PoolKey memory key = poolKey(d);
        vm.startBroadcast(lp);
        WETH(payable(d.weth)).deposit{value: 100 ether}();
        ERC20(Currency.unwrap(key.currency0)).approve(d.seeder, e0); // exact, consumed to 0
        ERC20(Currency.unwrap(key.currency1)).approve(d.seeder, e1);
        LocalLiquiditySeeder(d.seeder).seed(key, lower, upper, LIQ);
        vm.stopBroadcast();
    }

    // ------------------------------------------------------------------ swaps (trader)

    function trade(Deployment memory d, address trader) private {
        vm.startBroadcast(trader);
        WETH(payable(d.weth)).deposit{value: 10 ether}();
        exactIn(d, true, 1 ether); // WETH -> MockUSDC
        exactIn(d, false, 3000e6); // MockUSDC -> WETH
        exactOut(d, true, 3000e6); // WETH -> exactly 3000 MockUSDC
        exactOut(d, false, 1 ether); // MockUSDC -> exactly 1 WETH
        // Revoke both layers for both tokens (exact-out caps left a bounded remainder).
        uint48 expiry = u48(block.timestamp + TTL);
        IPermit2(d.permit2).approve(d.weth, d.router, 0, expiry);
        IPermit2(d.permit2).approve(d.usdc, d.router, 0, expiry);
        ERC20(d.weth).approve(d.permit2, 0);
        ERC20(d.usdc).approve(d.permit2, 0);
        vm.stopBroadcast();
    }

    function sides(Deployment memory d, bool wethIn)
        private
        pure
        returns (bool zeroForOne, address tin, address tout)
    {
        zeroForOne = wethIn == d.wethIs0;
        (tin, tout) = wethIn ? (d.weth, d.usdc) : (d.usdc, d.weth);
    }

    function preState(Deployment memory d) private view returns (uint160 sp, uint128 l) {
        (sp,,,) = StateView(d.stateView).getSlot0(PoolId.wrap(d.poolId));
        l = StateView(d.stateView).getLiquidity(PoolId.wrap(d.poolId));
    }

    /// Two finite approval layers: ERC-20 -> Permit2 (no expiry concept) and
    /// Permit2 -> UniversalRouter (amount cap + short expiration).
    function approveBoth(Deployment memory d, address token, uint256 cap) private {
        ERC20(token).approve(d.permit2, cap);
        IPermit2(d.permit2)
            .approve(token, d.router, SafeCast.toUint160(cap), u48(block.timestamp + TTL));
    }

    function exactIn(Deployment memory d, bool wethIn, uint256 amountIn) private {
        (bool zeroForOne, address tin, address tout) = sides(d, wethIn);
        (uint160 sp, uint128 l) = preState(d);
        uint256 minOut = V4SwapReference.exactInput(sp, l, amountIn, zeroForOne, FEE).amountOut;
        approveBoth(d, tin, amountIn);
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: poolKey(d),
                zeroForOne: zeroForOne,
                amountIn: SafeCast.toUint128(amountIn),
                amountOutMinimum: SafeCast.toUint128(minOut),
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        params[1] = abi.encode(tin, amountIn, true); // SETTLE fixed amount, payer = caller
        params[2] = abi.encode(tout, minOut); // TAKE_ALL to caller
        execute(d, actions(Actions.SWAP_EXACT_IN_SINGLE, Actions.SETTLE, Actions.TAKE_ALL), params);
    }

    function exactOut(Deployment memory d, bool wethIn, uint256 amountOut) private {
        (bool zeroForOne, address tin, address tout) = sides(d, wethIn);
        (uint160 sp, uint128 l) = preState(d);
        uint256 need = V4SwapReference.exactOutput(sp, l, amountOut, zeroForOne, FEE).consumed;
        uint256 maxIn = need + need / 100; // finite 1% headroom; only the actual debt is pulled
        approveBoth(d, tin, maxIn);
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactOutputSingleParams({
                poolKey: poolKey(d),
                zeroForOne: zeroForOne,
                amountOut: SafeCast.toUint128(amountOut),
                amountInMaximum: SafeCast.toUint128(maxIn),
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        params[1] = abi.encode(tin, maxIn); // SETTLE_ALL actual debt <= maxIn
        params[2] = abi.encode(tout, amountOut); // TAKE_ALL >= requested
        execute(
            d, actions(Actions.SWAP_EXACT_OUT_SINGLE, Actions.SETTLE_ALL, Actions.TAKE_ALL), params
        );
    }

    function execute(Deployment memory d, bytes memory acts, bytes[] memory params) private {
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(acts, params);
        UniversalRouter(payable(d.router))
            .execute(abi.encodePacked(b1(Commands.V4_SWAP)), inputs, block.timestamp + TTL);
    }

    function actions(uint256 a, uint256 b, uint256 c) private pure returns (bytes memory) {
        return abi.encodePacked(b1(a), b1(b), b1(c));
    }

    function b1(uint256 x) private pure returns (bytes1) {
        require(x <= type(uint8).max, "byte overflow");
        // forge-lint: disable-next-line(unsafe-typecast)
        return bytes1(uint8(x)); // bounded above
    }

    function u48(uint256 x) private pure returns (uint48) {
        require(x <= type(uint48).max, "uint48 overflow");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint48(x); // bounded above
    }
}
