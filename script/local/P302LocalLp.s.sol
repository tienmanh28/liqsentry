// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {PositionDescriptor} from "@uniswap/v4-periphery/src/PositionDescriptor.sol";
import {IPositionDescriptor} from "@uniswap/v4-periphery/src/interfaces/IPositionDescriptor.sol";
import {IWETH9} from "@uniswap/v4-periphery/src/interfaces/external/IWETH9.sol";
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

interface P302Vm {
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
    function envAddress(string calldata name) external view returns (address);
    function deployCode(string calldata artifactPath) external returns (address);
}

/// @dev P3-02 LOCAL ANVIL setup (chain 31337 only): deploys the OFFICIAL stack (PoolManager,
/// StateView, Permit2 artifact built with exact solc 0.8.17, PositionDescriptor, PositionManager,
/// UniversalRouter wired to that PositionManager), initializes WETH/MockUSDC 0.30% / spacing 60
/// at the P2 fixture price, funds the local actors and sets FINITE two-layer approvals
/// (ERC-20 -> Permit2 cap, Permit2 -> PositionManager cap + short expiration) for the LPs.
/// The LP lifecycle itself is driven transaction-by-transaction by p302_verify.py so that every
/// step has its own mined receipt and historical before/after state. Broadcast only with
/// node-unlocked Anvil dev accounts (`--unlocked`); no private key or public RPC is used.
contract P302LocalLp {
    P302Vm private constant vm = P302Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    string private constant PERMIT2_ARTIFACT = "out-permit2/Permit2.sol/Permit2.json";
    uint256 private constant ANVIL_CHAIN_ID = 31337;
    uint24 private constant FEE = 3000;
    int24 private constant SPACING = 60;
    uint256 private constant UNSUBSCRIBE_GAS_LIMIT = 100000;
    uint256 private constant TTL = 3600; // Permit2 -> PosM expiration horizon (seconds)
    uint256 private constant LP_WETH = 200 ether;
    uint256 private constant LP_USDC = 600_000e6;

    struct Deployment {
        address manager;
        address stateView;
        address weth;
        address usdc;
        address permit2;
        address descriptor;
        address posm;
        address unsupported;
        address router;
        bool wethIs0;
    }

    error WrongChain(uint256 chainId);
    error InvalidRoles();

    function run() external returns (Deployment memory d) {
        if (block.chainid != ANVIL_CHAIN_ID) revert WrongChain(block.chainid);
        address deployer = vm.envAddress("P302_DEPLOYER");
        address[4] memory a = [
            vm.envAddress("P302_ALICE"),
            vm.envAddress("P302_BOB"),
            vm.envAddress("P302_TRADER"),
            vm.envAddress("P302_MALLORY")
        ];
        for (uint256 i; i < 4; ++i) {
            if (a[i] == address(0) || a[i] == deployer) revert InvalidRoles();
            for (uint256 j; j < i; ++j) {
                if (a[i] == a[j]) revert InvalidRoles();
            }
        }
        d = deploy(deployer, a);
        // LPs: wrap WETH, finite ERC-20 -> Permit2 and Permit2 -> PositionManager approvals.
        lpSetup(d, a[0]);
        lpSetup(d, a[1]);
        vm.startBroadcast(a[2]); // trader: WETH only; router approvals are set per swap later
        WETH(payable(d.weth)).deposit{value: 50 ether}();
        vm.stopBroadcast();
    }

    function deploy(address deployer, address[4] memory a) private returns (Deployment memory d) {
        vm.startBroadcast(deployer);
        d.manager = address(new PoolManager(deployer));
        d.stateView = address(new StateView(IPoolManager(d.manager)));
        d.weth = address(new WETH());
        d.usdc = address(new MockUSDC());
        d.permit2 = vm.deployCode(PERMIT2_ARTIFACT); // official Permit2, exact solc 0.8.17
        d.descriptor = address(new PositionDescriptor(IPoolManager(d.manager), d.weth, "ETH"));
        d.posm = address(
            new PositionManager(
                IPoolManager(d.manager),
                IAllowanceTransfer(d.permit2),
                UNSUBSCRIBE_GAS_LIMIT,
                IPositionDescriptor(d.descriptor),
                IWETH9(d.weth)
            )
        );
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
                    v4PositionManager: d.posm,
                    spokePool: d.unsupported
                })
            )
        );
        d.wethIs0 = d.weth < d.usdc;
        IPoolManager(d.manager).initialize(poolKey(d), FixturePrice.encode(d.wethIs0, 3000));
        MockUSDC(d.usdc).mint(a[0], LP_USDC); // test-only token, unrestricted mint
        MockUSDC(d.usdc).mint(a[1], LP_USDC);
        MockUSDC(d.usdc).mint(a[2], 100_000e6);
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

    function lpSetup(Deployment memory d, address lp) private {
        vm.startBroadcast(lp);
        WETH(payable(d.weth)).deposit{value: LP_WETH}();
        uint48 expiry = u48(block.timestamp + TTL);
        ERC20(d.weth).approve(d.permit2, LP_WETH);
        IPermit2(d.permit2).approve(d.weth, d.posm, SafeCast.toUint160(LP_WETH), expiry);
        ERC20(d.usdc).approve(d.permit2, LP_USDC);
        IPermit2(d.permit2).approve(d.usdc, d.posm, SafeCast.toUint160(LP_USDC), expiry);
        vm.stopBroadcast();
    }

    function u48(uint256 x) private pure returns (uint48) {
        require(x <= type(uint48).max, "uint48 overflow");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint48(x); // bounded above
    }
}
