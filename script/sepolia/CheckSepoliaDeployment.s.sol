// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {
    IUniversalRouter
} from "@uniswap/universal-router/contracts/interfaces/IUniversalRouter.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {ChainlinkOracleAdapter} from "../../src/tradeguard/oracle/ChainlinkOracleAdapter.sol";

interface CheckVm {
    function envAddress(string calldata name) external view returns (address);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function toString(address value) external pure returns (string memory);
    function toString(uint256 value) external pure returns (string memory);
    function toString(int256 value) external pure returns (string memory);
    function startPrank(address who) external;
    function stopPrank() external;
}

interface ICheckToken {
    function mint(address to, uint256 amount) external;
    function balanceOf(address owner) external view returns (uint256);
}

interface ICheckPosm {
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @title CheckSepoliaDeployment: read-only checks plus SIMULATED swaps for the P7-3b dry-run.
/// @dev Self-review by the model family that wrote the code, NOT an independent review.
///      This script NEVER calls `vm.startBroadcast`: every call below runs only inside forge's local
///      simulation, so it cannot send a transaction to any network, even if pointed at a public RPC.
///      The swaps spend free mock tokens minted to the script contract inside that simulation.
///      Part B may extend it into the post-deploy read-only checker.
contract CheckSepoliaDeployment {
    using PoolIdLibrary for PoolKey;

    CheckVm internal constant vm = CheckVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant CONSOLE = 0x000000000000000000636F6e736F6c652e6c6f67;
    uint256 internal constant SEPOLIA = 11155111;
    uint256 internal constant MAX_AGE = 7200;
    /// @dev Fixed throwaway trader for the simulated swaps (Foundry rejects address(this) in scripts).
    address internal constant TRADER =
        address(uint160(uint256(keccak256("liqsentry.p7.check.trader"))));

    error Failed(string what);

    struct Cfg {
        address feed;
        address poolManager;
        address posm;
        address permit2;
        address router;
        address weth;
        address usdc;
        address adapter;
        address hook;
        uint256 tokenId;
        address sender;
    }

    function run() external {
        Cfg memory c = _cfg();
        if (block.chainid != SEPOLIA) revert Failed("chainid != 11155111");
        LiqSentryHook hook = LiqSentryHook(c.hook);
        ChainlinkOracleAdapter ad = ChainlinkOracleAdapter(c.adapter);

        // ---- wiring and freshness parameters (the same checks docs/deploy/oracle-adapter.md section 4 lists)
        _ok(address(hook.poolManager()) == c.poolManager, "hook.poolManager == PoolManager");
        _ok(address(hook.oracle()) == c.adapter, "hook.oracle == adapter");
        _ok(ad.feed() == c.feed, "adapter.feed == Chainlink ETH/USD");
        _ok(ad.expectedDecimals() == 8, "adapter.expectedDecimals == 8");
        _ok(
            hook.maxAge() == MAX_AGE && ad.maxAge() == MAX_AGE,
            "hook.maxAge == adapter.maxAge == 7200"
        );
        _ok(
            hook.weth() == c.weth && hook.quoteToken() == c.usdc,
            "hook tokens == MockWETH / MockUSDC"
        );
        _ok(
            ad.baseToken() == c.weth && ad.quoteToken() == c.usdc,
            "adapter base/quote == MockWETH / MockUSDC"
        );
        _ok(uint160(c.hook) & 0x3FFF == 0x0080, "hook address low 14 bits == 0x0080");

        // ---- pool state vs oracle
        PoolKey memory key = hook.supportedKey();
        PoolId id = key.toId();
        (uint160 sp, int24 tick,,) = StateLibrary.getSlot0(IPoolManager(c.poolManager), id);
        _ok(sp != 0, "pool initialised");
        uint256 poolP18 = FixturePrice.canonicalPrice18(hook.wethIsCurrency0(), sp);
        (uint256 oracleP18, uint256 updatedAt) = ad.latestPrice18(MAX_AGE);
        uint256 diff = poolP18 > oracleP18 ? poolP18 - oracleP18 : oracleP18 - poolP18;
        _log(
            string.concat(
                "pool P18=",
                vm.toString(poolP18),
                " oracle P18=",
                vm.toString(oracleP18),
                " deviation(1e-6)=",
                vm.toString((diff * 1e6) / oracleP18),
                " tick=",
                vm.toString(int256(tick)),
                " oracleAge=",
                vm.toString(block.timestamp - updatedAt)
            )
        );
        _ok(diff * 10_000 <= oracleP18, "initial pool price within 1 bp of the oracle");
        uint128 liq = StateLibrary.getLiquidity(IPoolManager(c.poolManager), id);
        _ok(liq > 0, "pool liquidity > 0");
        _ok(ICheckPosm(c.posm).ownerOf(c.tokenId) == c.sender, "position NFT owner == sender");
        _ok(IPositionManager(c.posm).getPositionLiquidity(c.tokenId) > 0, "position liquidity > 0");
        _log(string.concat("pool liquidity=", vm.toString(uint256(liq))));

        // ---- two small swaps through the real UniversalRouter -> PoolManager -> hook -> adapter -> feed
        _swap(c, key, hook.wethIsCurrency0(), true, 0.01 ether, "swap 0.01 mWETH -> MockUSDC");
        _swap(c, key, hook.wethIsCurrency0(), false, 20e6, "swap 20 MockUSDC -> mWETH");
        _log("CHECK RESULT: ALL PASSED (simulation only; nothing was broadcast)");
    }

    function _swap(
        Cfg memory c,
        PoolKey memory key,
        bool wethIs0,
        bool wethIn,
        uint256 amountIn,
        string memory what
    ) private {
        address tin = wethIn ? c.weth : c.usdc;
        address tout = wethIn ? c.usdc : c.weth;
        vm.startPrank(TRADER); // simulation-only identity; the script never broadcasts
        ICheckToken(tin).mint(TRADER, amountIn);
        ERC20(tin).approve(c.permit2, amountIn);
        IPermit2(c.permit2)
            .approve(tin, c.router, SafeCast.toUint160(amountIn), uint48(block.timestamp + 3600));
        bool zeroForOne = wethIn == wethIs0;
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: key,
                zeroForOne: zeroForOne,
                amountIn: SafeCast.toUint128(amountIn),
                amountOutMinimum: 0,
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        // SWAP_EXACT_IN_SINGLE, SETTLE_ALL(input), TAKE_ALL(output)
        params[1] = abi.encode(zeroForOne ? key.currency0 : key.currency1, amountIn);
        params[2] = abi.encode(zeroForOne ? key.currency1 : key.currency0, uint256(0));
        bytes memory actions = abi.encodePacked(
            uint8(Actions.SWAP_EXACT_IN_SINGLE), uint8(Actions.SETTLE_ALL), uint8(Actions.TAKE_ALL)
        );
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(actions, params);
        uint256 before = ICheckToken(tout).balanceOf(TRADER);
        IUniversalRouter(c.router)
            .execute(abi.encodePacked(uint8(Commands.V4_SWAP)), inputs, block.timestamp + 3600);
        vm.stopPrank();
        uint256 got = ICheckToken(tout).balanceOf(TRADER) - before;
        _log(string.concat(what, ": received raw=", vm.toString(got)));
        _ok(got > 0, what);
    }

    function _cfg() private view returns (Cfg memory c) {
        c.feed = vm.envAddress("LS_CHAINLINK_ETH_USD");
        c.poolManager = vm.envAddress("LS_POOL_MANAGER");
        c.posm = vm.envAddress("LS_POSITION_MANAGER");
        c.permit2 = vm.envAddress("LS_PERMIT2");
        c.router = vm.envAddress("LS_UNIVERSAL_ROUTER");
        c.weth = vm.envAddress("LS_MOCK_WETH");
        c.usdc = vm.envAddress("LS_MOCK_USDC");
        c.adapter = vm.envAddress("LS_ADAPTER");
        c.hook = vm.envAddress("LS_HOOK");
        c.tokenId = vm.envOr("LS_TOKEN_ID", uint256(0));
        c.sender = vm.envAddress("LS_SENDER");
    }

    function _ok(bool cond, string memory what) private view {
        if (!cond) {
            _log(string.concat("CHECK FAIL: ", what));
            revert Failed(what);
        }
        _log(string.concat("CHECK PASS: ", what));
    }

    function _log(string memory s) private view {
        (bool ok,) = CONSOLE.staticcall(abi.encodeWithSignature("log(string)", s));
        ok; // logging is best effort
    }
}
