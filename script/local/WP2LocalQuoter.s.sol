// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {V4Quoter} from "@uniswap/v4-periphery/src/lens/V4Quoter.sol";
import {MockUSDC} from "../../test/integration/v4/helpers/MockUSDC.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";

interface WP2Vm {
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
    function envAddress(string calldata name) external view returns (address);
}

/// @dev WP-2 LOCAL ANVIL add-on (chain 31337 only), run AFTER P302LocalLp.s.sol on the same node:
/// deploys the OFFICIAL V4Quoter for the existing PoolManager and a second MockUSDC placed by
/// CREATE2 on the OTHER side of WETH, so the SDK read model and quoter are exercised in both
/// currency orders. Initializes WETH/MockUSDC-B (0.30%, spacing 60, fixture price 3000) and
/// funds the local actors. Broadcast only with node-unlocked dev accounts (`--unlocked`).
contract WP2LocalQuoter {
    WP2Vm private constant vm = WP2Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    /// Foundry's default CREATE2 deployer, predeployed on Anvil.
    address private constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    error WrongChain(uint256 chainId);
    error OrderSearchFailed();

    function run() external returns (address quoter, address usdcB, bool wethIs0B) {
        if (block.chainid != 31337) revert WrongChain(block.chainid);
        address deployer = vm.envAddress("WP2_DEPLOYER");
        IPoolManager manager = IPoolManager(vm.envAddress("WP2_MANAGER"));
        address weth = vm.envAddress("WP2_WETH");
        address usdcA = vm.envAddress("WP2_USDC_A");
        bool wethIs0A = weth < usdcA;
        wethIs0B = !wethIs0A;
        bytes32 hash = keccak256(type(MockUSDC).creationCode);
        bytes32 salt;
        bool found;
        for (uint256 s; s < 4096; ++s) {
            address predicted = address(
                uint160(
                    uint256(
                        keccak256(
                            abi.encodePacked(bytes1(0xff), CREATE2_DEPLOYER, bytes32(s), hash)
                        )
                    )
                )
            );
            if (wethIs0B ? predicted > weth : predicted < weth) {
                salt = bytes32(s);
                found = true;
                break;
            }
        }
        if (!found) revert OrderSearchFailed();
        vm.startBroadcast(deployer);
        quoter = address(new V4Quoter(manager));
        usdcB = address(new MockUSDC{salt: salt}());
        PoolKey memory key = PoolKey(
            Currency.wrap(wethIs0B ? weth : usdcB),
            Currency.wrap(wethIs0B ? usdcB : weth),
            3000,
            60,
            IHooks(address(0))
        );
        manager.initialize(key, FixturePrice.encode(wethIs0B, 3000));
        MockUSDC(usdcB).mint(vm.envAddress("WP2_ALICE"), 600_000e6);
        MockUSDC(usdcB).mint(vm.envAddress("WP2_BOB"), 600_000e6);
        MockUSDC(usdcB).mint(vm.envAddress("WP2_TRADER"), 100_000e6);
        vm.stopBroadcast();
    }
}
