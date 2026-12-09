// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IPoolInitializer_v4} from "@uniswap/v4-periphery/src/interfaces/IPoolInitializer_v4.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {PositionDescriptor} from "@uniswap/v4-periphery/src/PositionDescriptor.sol";
import {IPositionDescriptor} from "@uniswap/v4-periphery/src/interfaces/IPositionDescriptor.sol";
import {IWETH9} from "@uniswap/v4-periphery/src/interfaces/external/IWETH9.sol";
import {HookMiner} from "@uniswap/v4-periphery/test/shared/HookMiner.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {RouterParameters} from "@uniswap/universal-router/contracts/types/RouterParameters.sol";
import {
    UnsupportedProtocol
} from "@uniswap/universal-router/contracts/deploy/UnsupportedProtocol.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {MockUSDC} from "../../test/integration/v4/helpers/MockUSDC.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {MockPriceOracleAdapter} from "../../src/tradeguard/oracle/MockPriceOracleAdapter.sol";

interface P4Vm {
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
    function envAddress(string calldata name) external view returns (address);
    function deployCode(string calldata artifactPath) external returns (address);
}

/// @dev P4-04 LOCAL ANVIL setup (chain 31337 only). Deploys the official v4 stack as in P3-02,
/// plus the TradeGuard MockPriceOracleAdapter (updater = deployer, 18-decimal rounds) and
/// LiqSentryHook at a CREATE2 address mined with the pinned test-only HookMiner against the
/// CREATE2 deployer proxy that `forge script` uses for `new X{salt: s}`. Writes an oracle round equal
/// to the P2 fixture price, funds the actors and sets FINITE LP approvals, then the LP (alice)
/// creates the ONE hooked WETH/MockUSDC pool (fee = DYNAMIC_FEE_FLAG, spacing 60) AND mints its
/// initial liquidity in a SINGLE transaction: PositionManager.multicall([initializePool,
/// modifyLiquidities(MINT_POSITION, SETTLE_PAIR)]) (p4-10, TH-025: no empty-pool window between
/// initialize and mint). The mint maxima equal the exact principal at the intended price, so if
/// anyone initialized the key first at another price (initializePool swallows that revert) the
/// mint reverts and the whole transaction rolls back.
/// The remaining lifecycle steps (swaps, guard/oracle negatives, decrease/collect/burn) are sent as
/// their own transactions by p4_verify.py. Node-unlocked dev accounts only; no private key.
contract P4TradeGuardLocal {
    P4Vm private constant vm = P4Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    string private constant PERMIT2_ARTIFACT = "out-permit2/Permit2.sol/Permit2.json";
    address private constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    uint256 private constant ANVIL_CHAIN_ID = 31337;
    int24 private constant SPACING = 60;
    uint256 private constant MAX_AGE = 3600;
    uint256 private constant MAX_DEV = 200;
    uint256 private constant TTL = 3600;
    uint256 private constant LP_WETH = 200 ether;
    uint256 private constant LP_USDC = 600_000e6;
    uint128 private constant LIQ = 2e16; // p4_verify.py LIQ
    // p203_verify.py RANGE: (lower, upper) for WETH = currency0 / currency1
    int24 private constant LOWER_W0 = -202260;
    int24 private constant UPPER_W0 = -190260;
    int24 private constant LOWER_W1 = 190200;
    int24 private constant UPPER_W1 = 202200;

    error WrongChain(uint256 chainId);
    error InvalidRoles();

    struct D {
        address manager;
        address stateView;
        address weth;
        address usdc;
        address permit2;
        address posm;
        address router;
        address oracle;
        address hook;
        uint256 minedIterations;
        bool wethIs0;
    }

    function run()
        external
        returns (
            address manager,
            address stateView,
            address weth,
            address usdc,
            address permit2,
            address posm,
            address router,
            address oracle,
            address hook,
            uint256 minedIterations
        )
    {
        if (block.chainid != ANVIL_CHAIN_ID) revert WrongChain(block.chainid);
        address deployer = vm.envAddress("P4_DEPLOYER");
        address alice = vm.envAddress("P4_ALICE");
        address trader = vm.envAddress("P4_TRADER");
        if (
            alice == address(0) || trader == address(0) || alice == deployer || trader == deployer
                || alice == trader
        ) revert InvalidRoles();
        D memory d = deployCore(deployer);
        deployGuard(d, deployer);
        initAndFund(d, deployer, alice, trader);
        return (
            d.manager,
            d.stateView,
            d.weth,
            d.usdc,
            d.permit2,
            d.posm,
            d.router,
            d.oracle,
            d.hook,
            d.minedIterations
        );
    }

    function deployCore(address deployer) private returns (D memory d) {
        vm.startBroadcast(deployer);
        d.manager = address(new PoolManager(deployer));
        d.stateView = address(new StateView(IPoolManager(d.manager)));
        d.weth = address(new WETH());
        d.usdc = address(new MockUSDC());
        d.permit2 = vm.deployCode(PERMIT2_ARTIFACT);
        address descriptor = address(new PositionDescriptor(IPoolManager(d.manager), d.weth, "ETH"));
        d.posm = address(
            new PositionManager(
                IPoolManager(d.manager),
                IAllowanceTransfer(d.permit2),
                100000,
                IPositionDescriptor(descriptor),
                IWETH9(d.weth)
            )
        );
        address unsupported = address(new UnsupportedProtocol());
        d.router = address(
            new UniversalRouter(
                RouterParameters({
                    permit2: d.permit2,
                    weth9: d.weth,
                    v2Factory: unsupported,
                    v3Factory: unsupported,
                    pairInitCodeHash: bytes32(0),
                    poolInitCodeHash: bytes32(0),
                    v4PoolManager: d.manager,
                    v3NFTPositionManager: unsupported,
                    v4PositionManager: d.posm,
                    spokePool: unsupported
                })
            )
        );
        d.oracle = address(new MockPriceOracleAdapter(d.weth, d.usdc, 18, deployer));
        vm.stopBroadcast();
        d.wethIs0 = d.weth < d.usdc;
    }

    function deployGuard(D memory d, address deployer) private {
        bytes memory args = abi.encode(
            IPoolManager(d.manager),
            IPriceOracle(d.oracle),
            d.weth,
            d.usdc,
            SPACING,
            MAX_AGE,
            MAX_DEV
        );
        (address predicted, bytes32 salt) = HookMiner.find(
            CREATE2_DEPLOYER,
            uint160(Hooks.BEFORE_SWAP_FLAG),
            type(LiqSentryHook).creationCode,
            args
        );
        d.minedIterations = uint256(salt) + 1;
        vm.startBroadcast(deployer);
        d.hook = address(
            new LiqSentryHook{salt: salt}(
                IPoolManager(d.manager),
                IPriceOracle(d.oracle),
                d.weth,
                d.usdc,
                SPACING,
                MAX_AGE,
                MAX_DEV
            )
        );
        vm.stopBroadcast();
        require(d.hook == predicted, "hook address != HookMiner prediction");
        require(
            uint160(d.hook) & Hooks.ALL_HOOK_MASK == Hooks.BEFORE_SWAP_FLAG, "hook bits != 0x0080"
        );
    }

    /// [initializePool(key, sqrtP), modifyLiquidities(MINT_POSITION + SETTLE_PAIR)] for one multicall.
    function initAndMintCalls(PoolKey memory key, uint160 sqrtP, bool wethIs0, address owner)
        private
        view
        returns (bytes[] memory calls)
    {
        (int24 lo, int24 up) = wethIs0 ? (LOWER_W0, UPPER_W0) : (LOWER_W1, UPPER_W1);
        // Exact principal at sqrtP (core rounds up): amount0 on [P, upper], amount1 on [lower, P].
        uint256 max0 =
            SqrtPriceMath.getAmount0Delta(sqrtP, TickMath.getSqrtPriceAtTick(up), LIQ, true);
        uint256 max1 =
            SqrtPriceMath.getAmount1Delta(TickMath.getSqrtPriceAtTick(lo), sqrtP, LIQ, true);
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(
            key,
            lo,
            up,
            uint256(LIQ),
            SafeCast.toUint128(max0),
            SafeCast.toUint128(max1),
            owner,
            bytes("")
        );
        params[1] = abi.encode(key.currency0, key.currency1);
        bytes memory unlockData = abi.encode(
            abi.encodePacked(uint8(Actions.MINT_POSITION), uint8(Actions.SETTLE_PAIR)), params
        );
        calls = new bytes[](2);
        calls[0] = abi.encodeCall(IPoolInitializer_v4.initializePool, (key, sqrtP));
        calls[1] =
            abi.encodeCall(IPositionManager.modifyLiquidities, (unlockData, block.timestamp + TTL));
    }

    function initAndFund(D memory d, address deployer, address alice, address trader) private {
        uint160 sqrtP = FixturePrice.encode(d.wethIs0, 3000);
        PoolKey memory key = PoolKey(
            Currency.wrap(d.wethIs0 ? d.weth : d.usdc),
            Currency.wrap(d.wethIs0 ? d.usdc : d.weth),
            LPFeeLibrary.DYNAMIC_FEE_FLAG,
            SPACING,
            IHooks(d.hook)
        );
        vm.startBroadcast(deployer);
        MockPriceOracleAdapter(d.oracle)
            .setRound(
                SafeCast.toInt256(FixturePrice.canonicalPrice18(d.wethIs0, sqrtP)),
                18,
                block.timestamp
            );
        MockUSDC(d.usdc).mint(alice, LP_USDC);
        MockUSDC(d.usdc).mint(trader, 100_000e6);
        vm.stopBroadcast();

        vm.startBroadcast(alice);
        WETH(payable(d.weth)).deposit{value: LP_WETH}();
        uint48 expiry = uint48(block.timestamp + TTL);
        ERC20(d.weth).approve(d.permit2, LP_WETH);
        IPermit2(d.permit2).approve(d.weth, d.posm, SafeCast.toUint160(LP_WETH), expiry);
        ERC20(d.usdc).approve(d.permit2, LP_USDC);
        IPermit2(d.permit2).approve(d.usdc, d.posm, SafeCast.toUint160(LP_USDC), expiry);
        // ONE transaction: create the hooked pool and mint its first liquidity (TH-025).
        IPositionManager(d.posm).multicall(initAndMintCalls(key, sqrtP, d.wethIs0, alice));
        vm.stopBroadcast();

        vm.startBroadcast(trader);
        WETH(payable(d.weth)).deposit{value: 50 ether}();
        vm.stopBroadcast();
    }
}
