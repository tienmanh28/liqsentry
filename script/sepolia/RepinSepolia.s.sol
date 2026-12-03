// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {BalanceDelta, BalanceDeltaLibrary} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {RepinCore} from "./RepinCore.sol";

/// @dev No lib/forge-std at the repo root: the script declares the few cheatcodes it needs.
interface RepinVm {
    function startBroadcast() external;
    function stopBroadcast() external;
    function envAddress(string calldata name) external view returns (address);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envOr(string calldata name, address defaultValue) external view returns (address);
    function toString(address value) external pure returns (string memory);
    function toString(uint256 value) external pure returns (string memory);
    function toString(int256 value) external pure returns (string memory);
    function toString(bool value) external pure returns (string memory);
}

interface IRepinToken {
    function balanceOf(address who) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function mint(address to, uint256 amount) external;
}

interface IRepinSwapTest {
    function manager() external view returns (address);
}

/// @title RepinSepolia: P7-3b part B (H1b) pool re-pin, the on-chain script.
/// @dev TESTNET DEMO UTILITY, not production code. Self-review by the model family that wrote it,
///      NOT an independent review. See RepinCore.sol for the mechanism and its limits.
///
/// TWO ENTRY POINTS.
///   `plan()`  read-only: no broadcast, no signer, no transaction. Prints one REPIN_PLAN line.
///   `run()`   the pull: [deploy PoolSwapTest] [mint the shortfall of the DEMO input token]
///             approve(maxIn) -> swap(limit = oracle target) -> approve(0). Without `--broadcast`
///             forge only SIMULATES it on the forked state (nothing is sent, the dry-run).
///
/// SIGNING MODEL. No private key is read from the environment or a file. `vm.startBroadcast()` has
/// NO argument, so the signer comes from forge CLI flags: `--account <keystore name>` (the Owner
/// types the password), or `--unlocked --sender <addr>` on a local Anvil node.
///
/// INPUTS (environment, no secrets): LS_HOOK, LS_ADAPTER (from the deploy manifest, outside the
/// repo); run(): LS_EXPECT_CHAIN_ID, LS_MAX_IN (raw units of the input token, a hard spend cap),
/// optional LS_SWAP_TEST (reuse a PoolSwapTest), LS_THRESHOLD_BPS (default 20), GAS_PRICE_CAP_GWEI
/// (default 5). There is NO target-price input: the target is derived from the oracle only.
contract RepinSepolia {
    using BalanceDeltaLibrary for BalanceDelta;

    RepinVm internal constant vm = RepinVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant CONSOLE = 0x000000000000000000636F6e736F6c652e6c6f67;

    error WrongChain(uint256 actual, uint256 expected);
    error GasPriceAboveCap(uint256 gasPrice, uint256 cap);
    error MaxInRequired();
    error BadSwapTest(address swapTest);

    function plan() external view {
        RepinCore.Plan memory p = RepinCore.read(_hook(), vm.envAddress("LS_ADAPTER"), _threshold());
        _logPlan(p);
    }

    function run() external {
        uint256 expectChain = vm.envOr("LS_EXPECT_CHAIN_ID", uint256(0));
        if (block.chainid != expectChain) revert WrongChain(block.chainid, expectChain);
        uint256 capGwei = vm.envOr("GAS_PRICE_CAP_GWEI", uint256(5));
        if (tx.gasprice > capGwei * 1 gwei) revert GasPriceAboveCap(tx.gasprice, capGwei * 1 gwei);

        LiqSentryHook hook = _hook();
        RepinCore.Plan memory p = RepinCore.read(hook, vm.envAddress("LS_ADAPTER"), _threshold());
        _logPlan(p);
        if (!p.pull) {
            _log(
                "RESULT no-op: the pool is already within the threshold of the oracle; nothing sent"
            );
            return;
        }
        uint256 maxIn = vm.envOr("LS_MAX_IN", uint256(0));
        if (maxIn == 0) revert MaxInRequired();

        address sender = msg.sender; // forge: the --sender / --account signer
        IRepinToken token = IRepinToken(RepinCore.inputToken(p));
        uint256 balBefore = token.balanceOf(sender);
        address swapTest = vm.envOr("LS_SWAP_TEST", address(0));
        if (swapTest != address(0)) {
            address mgr;
            if (swapTest.code.length != 0) {
                // a contract without manager() (e.g. a PositionManager) must give BadSwapTest, not a bare revert
                try IRepinSwapTest(swapTest).manager() returns (address m) {
                    mgr = m;
                } catch {}
            }
            if (mgr != address(hook.poolManager())) revert BadSwapTest(swapTest);
        }

        vm.startBroadcast();
        if (swapTest == address(0)) swapTest = address(new PoolSwapTest(hook.poolManager()));
        // The demo tokens are public-mint mocks (Part A): top up only the shortfall of the cap.
        if (balBefore < maxIn) token.mint(sender, maxIn - balBefore);
        token.approve(swapTest, maxIn);
        BalanceDelta delta = RepinCore.pull(PoolSwapTest(payable(swapTest)), p, maxIn);
        if (token.allowance(sender, swapTest) != 0) token.approve(swapTest, 0);
        vm.stopBroadcast();

        (uint160 sqrtAfter, uint256 devAfter) = RepinCore.postCheck(hook, p);
        uint256 spent =
            (p.zeroForOne ? uint256(int256(-delta.amount0())) : uint256(int256(-delta.amount1())));
        _log(
            string.concat(
                "RESULT pulled: spent=",
                vm.toString(spent),
                " (raw units of the input token, cap ",
                vm.toString(maxIn),
                ") poolSqrtAfter=",
                vm.toString(uint256(sqrtAfter)),
                " reachedTarget=",
                vm.toString(sqrtAfter == p.target),
                " deviationBpsAfter=",
                devAfter == RepinCore.SATURATED ? "saturated" : vm.toString(devAfter)
            )
        );
    }

    function _hook() private view returns (LiqSentryHook) {
        return LiqSentryHook(vm.envAddress("LS_HOOK"));
    }

    function _threshold() private view returns (uint256) {
        return vm.envOr("LS_THRESHOLD_BPS", RepinCore.DEFAULT_THRESHOLD_BPS);
    }

    function _logPlan(RepinCore.Plan memory p) private view {
        bool inside = p.domain == PriceMath.Domain.Inside;
        _log(
            string.concat(
                "REPIN_PLAN chainid=",
                vm.toString(block.chainid),
                " oracle18=",
                vm.toString(p.oracle18),
                " updatedAt=",
                vm.toString(p.updatedAt),
                " age=",
                vm.toString(block.timestamp - p.updatedAt),
                " maxAge=",
                vm.toString(p.maxAge),
                " wethIs0=",
                vm.toString(p.wethIs0),
                " wethDecimals=",
                vm.toString(uint256(p.wethDecimals)),
                " quoteDecimals=",
                vm.toString(uint256(p.quoteDecimals))
            )
        );
        _log(
            string.concat(
                "REPIN_PLAN poolSqrt=",
                vm.toString(uint256(p.poolSqrt)),
                " poolTick=",
                vm.toString(int256(p.poolTick)),
                " liquidity=",
                vm.toString(uint256(p.liquidity)),
                " poolP18=",
                inside ? vm.toString(p.poolP18) : "outside-domain",
                " deviationBps=",
                inside ? vm.toString(p.deviationBps) : "saturated"
            )
        );
        _log(
            string.concat(
                "REPIN_PLAN target=",
                vm.toString(uint256(p.target)),
                " targetTick=",
                vm.toString(int256(p.targetTick)),
                " zeroForOne=",
                vm.toString(p.zeroForOne),
                " thresholdBps=",
                vm.toString(p.thresholdBps),
                " action=",
                p.pull ? "pull" : "noop",
                " inputToken=",
                vm.toString(RepinCore.inputToken(p))
            )
        );
    }

    function _log(string memory s) private view {
        (bool ok,) = CONSOLE.staticcall(abi.encodeWithSignature("log(string)", s));
        ok; // logging is best effort; never affects control flow
    }
}
