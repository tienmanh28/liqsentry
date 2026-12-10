// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {IPoolInitializer_v4} from "@uniswap/v4-periphery/src/interfaces/IPoolInitializer_v4.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IV4Router} from "@uniswap/v4-periphery/src/interfaces/IV4Router.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {HookMiner} from "@uniswap/v4-periphery/test/shared/HookMiner.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";
import {
    IUniversalRouter
} from "@uniswap/universal-router/contracts/interfaces/IUniversalRouter.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {MockUSDC} from "../../test/integration/v4/helpers/MockUSDC.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {IAggregatorV3Minimal} from "../../src/tradeguard/interfaces/IAggregatorV3Minimal.sol";
import {
    ChainlinkOracleAdapter as Adapter
} from "../../src/tradeguard/oracle/ChainlinkOracleAdapter.sol";

/// @dev No lib/forge-std at the repo root: declare the few cheatcodes used here.
interface ForkVm {
    function envOr(string calldata name, string calldata defaultValue)
        external
        view
        returns (string memory);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envAddress(string calldata name) external view returns (address);
    function createSelectFork(string calldata urlOrAlias) external returns (uint256);
    function createSelectFork(string calldata urlOrAlias, uint256 blockNumber)
        external
        returns (uint256);
    function makePersistent(address account) external;
    function toString(uint256 value) external pure returns (string memory);
    function warp(uint256 newTimestamp) external;
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
    function clearMockedCalls() external;
}

interface IForkToken {
    function mint(address to, uint256 amount) external;
    function balanceOf(address owner) external view returns (uint256);
}

/// @title P7-3b (p7-25/p7-27): fork check of the UNCHANGED hook + ChainlinkOracleAdapter on the REAL
///        Sepolia Chainlink ETH/USD feed, official v4 PoolManager / PositionManager / UniversalRouter,
///        maxAge 7200. Run through `script/sepolia/fork_check.sh` (one forge-script run per check).
/// @dev Self-review by the model family that wrote the code, NOT an independent review.
///      WHY a script and not a `forge test` test: p7-25 first shipped this as a Foundry test that
///      called `vm.skip(true)` when LIQSENTRY_SEPOLIA_RPC_URL was unset; script/ci/verify.sh:60
///      accepts only "0 skipped", so that skip made verify.sh exit 4. The checks therefore live
///      outside `forge test` (function names do not start with `test`), the default suite stays
///      405 pass / 0 skipped, and "variable unset" is an explicit NOT RUN, never a silent pass.
///      The Chainlink and Uniswap addresses are NOT in this file: they come from the LS_* variables
///      that `script/sepolia/addresses_env.sh` extracts from docs/deploy/sepolia-sources.md.
///      Read-only against the network: this file never calls `vm.startBroadcast`, nothing is signed
///      or sent; state changes stay in forge's local EVM. Tokens are free mocks minted in the run.
///      The fork block is "latest" unless LS_FORK_BLOCK is set; the boundary checks are relative to
///      the feed's own `updatedAt`, so no block number needs recording.
contract ForkCheckHarness {
    using PoolIdLibrary for PoolKey;

    ForkVm internal constant vm = ForkVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant CONSOLE = 0x000000000000000000636F6e736F6c652e6c6f67;
    uint256 internal constant SEPOLIA = 11155111;
    uint256 internal constant MAX_AGE = 7200; // P7 decision: adapter AND hook
    uint256 internal constant MAX_DEV = 200; // bps
    int24 internal constant SPACING = 60;
    int24 internal constant HALF_WIDTH = 6000;
    uint128 internal constant LIQ = 1e18;
    uint256 internal constant MAX_MINE = 160_444;

    struct Market {
        PoolKey key;
        LiqSentryHook hook;
        Adapter adapter;
        bool wethIs0;
    }

    address internal feed;
    address internal poolManager;
    address internal posm;
    address internal permit2;
    address internal router;
    MockERC20 internal weth;
    MockUSDC internal usdc;
    Market internal main;

    /// @dev Entry used by the script wrapper below: build the fork market, then run ONE check.
    ///      Each check runs in its own forge-script process, so every check starts from a fresh fork.
    function exec(uint256 which) external {
        _setUp();
        if (which == 1) {
            check1_realFeed_latestPrice18_matchesHandComputation();
        } else if (which == 2) {
            check2_swap_passes_at_age7200_blocked_at_age7201();
        } else if (which == 3) {
            check3_unequalMaxAge_effectiveLimitIsMin();
        } else if (which == 4) {
            check4_decimalsChanged_blocksSwap_failClosed();
        } else {
            revert("unknown check number (1..4)");
        }
        _log(string.concat("FORK CHECK ", vm.toString(which), " PASS"));
    }

    function _log(string memory s) private view {
        (bool ok,) = CONSOLE.staticcall(abi.encodeWithSignature("log(string)", s));
        ok; // logging is best effort
    }

    function _setUp() internal {
        string memory url = vm.envOr("LIQSENTRY_SEPOLIA_RPC_URL", string(""));
        // Running this on purpose without the variable is NOT RUN, never a pass.
        require(bytes(url).length != 0, "NOT RUN: LIQSENTRY_SEPOLIA_RPC_URL is not set");
        // RPC set but addresses missing: fail loudly (envAddress reverts).
        vm.makePersistent(address(this)); // this harness must survive the fork switch
        feed = vm.envAddress("LS_CHAINLINK_ETH_USD");
        poolManager = vm.envAddress("LS_POOL_MANAGER");
        posm = vm.envAddress("LS_POSITION_MANAGER");
        permit2 = vm.envAddress("LS_PERMIT2");
        router = vm.envAddress("LS_UNIVERSAL_ROUTER");

        uint256 pinned = vm.envOr("LS_FORK_BLOCK", uint256(0));
        if (pinned == 0) vm.createSelectFork(url);
        else vm.createSelectFork(url, pinned);
        require(block.chainid == SEPOLIA, "chainid != 11155111");
        require(feed.code.length > 0 && poolManager.code.length > 0, "missing code on fork");

        weth = new MockERC20("MockWETH DEMO", "mWETH", 18);
        usdc = new MockUSDC();
        main = _market(MAX_AGE, MAX_AGE);
    }

    // ------------------------------------------------------------------ (1) price math

    /// latestPrice18 on the real feed: 18 decimals, equal to the hand computation from latestRoundData.
    function check1_realFeed_latestPrice18_matchesHandComputation() internal {
        require(IAggregatorV3Minimal(feed).decimals() == 8, "feed decimals != 8");
        (, int256 answer,, uint256 updatedAt,) = IAggregatorV3Minimal(feed).latestRoundData();
        require(answer > 0 && updatedAt > 0, "feed round not usable");
        uint256 byHand = uint256(answer) * 1e10; // 8 -> 18 decimals

        (uint256 p18, uint256 u) = main.adapter.latestPrice18(MAX_AGE);
        require(p18 == byHand, "adapter price != answer * 1e10");
        require(u == updatedAt, "adapter updatedAt != feed updatedAt");
        require(p18 >= 1e18 && p18 <= 1e24, "price outside 1..1e6 USD");
        require(main.adapter.expectedDecimals() == 8, "adapter expectedDecimals");
        require(main.adapter.maxAge() == MAX_AGE && main.hook.maxAge() == MAX_AGE, "maxAge != 7200");
        require(
            uint160(address(main.hook)) & Hooks.ALL_HOOK_MASK == Hooks.BEFORE_SWAP_FLAG, "hook bits"
        );

        // the pool was initialised from this very price (token order and 18/6 decimals handled)
        (uint160 sp,,,) = StateLibrary.getSlot0(IPoolManager(poolManager), main.key.toId());
        uint256 poolP18 = FixturePrice.canonicalPrice18(main.wethIs0, sp);
        uint256 diff = poolP18 > p18 ? poolP18 - p18 : p18 - poolP18;
        require(diff * 10_000 <= p18, "pool price not within 1 bp of the oracle");
    }

    // ------------------------------------------------------------------ (2) boundary 7200 / 7201

    function check2_swap_passes_at_age7200_blocked_at_age7201() internal {
        (, uint256 u) = main.adapter.latestPrice18(MAX_AGE);

        vm.warp(u + MAX_AGE); // age == maxAge is still fresh (ChainlinkOracleAdapter.sol:132 uses >)
        (bool ok, bytes memory data, uint256 out) = _swap(main, true, 0.01 ether);
        require(ok, "swap must pass at age == 7200");
        require(out > 0, "no output at age 7200");
        data;

        vm.warp(u + MAX_AGE + 1);
        (ok, data,) = _swap(main, true, 0.01 ether);
        require(!ok, "swap must be blocked at age 7201");
        require(
            _contains(
                data,
                abi.encodeWithSelector(
                    Adapter.StaleOraclePrice.selector, u, u + MAX_AGE + 1, MAX_AGE
                )
            ),
            "revert is not StaleOraclePrice(..., 7200)"
        );
        // the other direction is blocked too (fail-closed both ways)
        (ok,,) = _swap(main, false, 20e6);
        require(!ok, "USDC->WETH must be blocked at age 7201");
    }

    // ------------------------------------------------------------------ (3) hook maxAge != adapter maxAge

    /// The hook does not read the adapter's maxAge (P73A section 6 gap): the effective limit is
    /// min(hook.maxAge, adapter.maxAge). Both directions are recorded here.
    function check3_unequalMaxAge_effectiveLimitIsMin() internal {
        (, uint256 u) = main.adapter.latestPrice18(MAX_AGE);
        uint256 low = 3600;

        // (a) adapter ceiling 3600 < hook 7200: the adapter wins
        Market memory a = _market(low, MAX_AGE);
        require(a.hook.maxAge() == MAX_AGE && a.adapter.maxAge() == low, "variant a setup");
        _expectLimit(a, u, low, "adapter ceiling 3600 / hook 7200");

        // (b) adapter 7200 > hook 3600: the hook's value (passed as callerMaxAge) wins
        Market memory b = _market(MAX_AGE, low);
        require(b.hook.maxAge() == low && b.adapter.maxAge() == MAX_AGE, "variant b setup");
        _expectLimit(b, u, low, "adapter 7200 / hook 3600");
    }

    function _expectLimit(Market memory m, uint256 u, uint256 limit, string memory what) internal {
        vm.warp(u + limit);
        (bool ok,,) = _swap(m, true, 0.01 ether);
        require(ok, string.concat(what, ": age == limit must pass"));
        vm.warp(u + limit + 1);
        (bool ok2, bytes memory data,) = _swap(m, true, 0.01 ether);
        require(!ok2, string.concat(what, ": age == limit + 1 must be blocked"));
        require(
            _contains(
                data,
                abi.encodeWithSelector(Adapter.StaleOraclePrice.selector, u, u + limit + 1, limit)
            ),
            string.concat(what, ": StaleOraclePrice must carry the smaller limit")
        );
    }

    // ------------------------------------------------------------------ (4) decimals changed

    function check4_decimalsChanged_blocksSwap_failClosed() internal {
        (bool ok,,) = _swap(main, true, 0.01 ether);
        require(ok, "baseline swap must pass");

        vm.mockCall(
            feed,
            abi.encodeWithSelector(IAggregatorV3Minimal.decimals.selector),
            abi.encode(uint8(18))
        );
        (bool ok2, bytes memory data,) = _swap(main, true, 0.01 ether);
        require(!ok2, "swap must be blocked when decimals() changes");
        require(
            _contains(
                data,
                abi.encodeWithSelector(Adapter.OracleDecimalsMismatch.selector, uint8(18), uint8(8))
            ),
            "revert is not OracleDecimalsMismatch(18, 8)"
        );

        vm.clearMockedCalls();
        (bool ok3,,) = _swap(main, true, 0.01 ether);
        require(ok3, "swap passes again once decimals() is real again");
    }

    // ------------------------------------------------------------------ market construction

    function _market(uint256 adapterMaxAge, uint256 hookMaxAge) internal returns (Market memory m) {
        m.adapter = new Adapter(feed, 8, adapterMaxAge, address(weth), address(usdc));
        (address predicted, bytes32 salt) = _mineHook(
            abi.encodePacked(
                type(LiqSentryHook).creationCode,
                abi.encode(
                    IPoolManager(poolManager),
                    IPriceOracle(address(m.adapter)),
                    address(weth),
                    address(usdc),
                    SPACING,
                    hookMaxAge,
                    MAX_DEV
                )
            )
        );
        m.hook = new LiqSentryHook{salt: salt}(
            IPoolManager(poolManager),
            IPriceOracle(address(m.adapter)),
            address(weth),
            address(usdc),
            SPACING,
            hookMaxAge,
            MAX_DEV
        );
        require(address(m.hook) == predicted, "hook address != mined address");
        m.wethIs0 = address(weth) < address(usdc);
        m.key = PoolKey(
            Currency.wrap(m.wethIs0 ? address(weth) : address(usdc)),
            Currency.wrap(m.wethIs0 ? address(usdc) : address(weth)),
            LPFeeLibrary.DYNAMIC_FEE_FLAG,
            SPACING,
            IHooks(address(m.hook))
        );
        _initAndMint(m);
    }

    /// Same salt rule as script/sepolia/DeploySepolia.s.sol (first salt whose address carries exactly
    /// the beforeSwap flag; HookMiner.find would skip addresses that already have code).
    function _mineHook(bytes memory initcode) internal view returns (address hook, bytes32 salt) {
        for (uint256 i; i < MAX_MINE; ++i) {
            address a = HookMiner.computeAddress(address(this), i, initcode);
            if (uint160(a) & Hooks.ALL_HOOK_MASK == Hooks.BEFORE_SWAP_FLAG) return (a, bytes32(i));
        }
        revert("no hook salt");
    }

    /// Hand computation of the oracle price straight from the feed (8 -> 18 decimals).
    function _feedPrice18() internal view returns (uint256) {
        (, int256 answer,,,) = IAggregatorV3Minimal(feed).latestRoundData();
        require(answer > 0, "feed answer <= 0");
        return uint256(answer) * 1e10;
    }

    function _initAndMint(Market memory m) internal {
        uint256 p18 = _feedPrice18();
        uint256 n =
            m.wethIs0 ? FullMath.mulDiv(p18, 1 << 192, 1e30) : FullMath.mulDiv(1 << 192, 1e30, p18);
        uint160 sqrtP = SafeCast.toUint160(_sqrt(n));
        int24 tick = TickMath.getTickAtSqrtPrice(sqrtP);
        int24 t = tick - HALF_WIDTH;
        int24 r = t % SPACING;
        if (r < 0) r += SPACING;
        int24 lower = t - r;
        int24 upper = lower + 2 * HALF_WIDTH;
        uint256 max0 =
            SqrtPriceMath.getAmount0Delta(sqrtP, TickMath.getSqrtPriceAtTick(upper), LIQ, true);
        uint256 max1 =
            SqrtPriceMath.getAmount1Delta(TickMath.getSqrtPriceAtTick(lower), sqrtP, LIQ, true);

        address c0 = Currency.unwrap(m.key.currency0);
        address c1 = Currency.unwrap(m.key.currency1);
        IForkToken(c0).mint(address(this), max0);
        IForkToken(c1).mint(address(this), max1);
        _permit(c0, posm, max0);
        _permit(c1, posm, max1);

        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(
            m.key,
            lower,
            upper,
            uint256(LIQ),
            SafeCast.toUint128(max0),
            SafeCast.toUint128(max1),
            address(this),
            bytes("")
        );
        params[1] = abi.encode(m.key.currency0, m.key.currency1);
        bytes memory unlockData = abi.encode(
            abi.encodePacked(uint8(Actions.MINT_POSITION), uint8(Actions.SETTLE_PAIR)), params
        );
        bytes[] memory calls = new bytes[](2);
        calls[0] = abi.encodeCall(IPoolInitializer_v4.initializePool, (m.key, sqrtP));
        calls[1] = abi.encodeCall(
            IPositionManager.modifyLiquidities, (unlockData, block.timestamp + 3600)
        );
        IPositionManager(posm).multicall(calls); // atomic: init + mint, as in the deploy script
        require(
            StateLibrary.getLiquidity(IPoolManager(poolManager), m.key.toId()) >= LIQ,
            "no liquidity"
        );
    }

    function _permit(address token, address spender, uint256 amount) internal {
        ERC20(token).approve(permit2, type(uint256).max);
        IPermit2(permit2).approve(token, spender, SafeCast.toUint160(amount), type(uint48).max);
    }

    function _sqrt(uint256 n) internal pure returns (uint256 x) {
        x = n;
        uint256 next = (n + 1) / 2;
        while (next < x) {
            x = next;
            next = (x + n / x) / 2;
        }
    }

    // ------------------------------------------------------------------ swap through the real router

    /// Exact-in swap of `amountIn` (WETH or USDC raw units of the mock tokens) via the real UniversalRouter.
    /// Returns the low-level result so blocked swaps can be inspected; `out` is the received amount.
    function _swap(Market memory m, bool wethIn, uint256 amountIn)
        internal
        returns (bool ok, bytes memory data, uint256 out)
    {
        address tin = wethIn ? address(weth) : address(usdc);
        address tout = wethIn ? address(usdc) : address(weth);
        IForkToken(tin).mint(address(this), amountIn);
        _permit(tin, router, amountIn);
        bool zeroForOne = wethIn == m.wethIs0;

        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: m.key,
                zeroForOne: zeroForOne,
                amountIn: SafeCast.toUint128(amountIn),
                amountOutMinimum: 0,
                minHopPriceX36: 0,
                hookData: ""
            })
        );
        params[1] = abi.encode(zeroForOne ? m.key.currency0 : m.key.currency1, amountIn);
        params[2] = abi.encode(zeroForOne ? m.key.currency1 : m.key.currency0, uint256(0));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(
            abi.encodePacked(
                uint8(Actions.SWAP_EXACT_IN_SINGLE),
                uint8(Actions.SETTLE_ALL),
                uint8(Actions.TAKE_ALL)
            ),
            params
        );
        uint256 before = IForkToken(tout).balanceOf(address(this));
        (ok, data) = router.call(
            abi.encodeCall(
                IUniversalRouter.execute,
                (abi.encodePacked(uint8(Commands.V4_SWAP)), inputs, block.timestamp + 3600)
            )
        );
        out = IForkToken(tout).balanceOf(address(this)) - before;
    }

    /// True when `needle` occurs inside `hay` (v4 wraps the hook's revert reason inside its own error).
    function _contains(bytes memory hay, bytes memory needle) internal pure returns (bool) {
        if (needle.length == 0 || hay.length < needle.length) return false;
        for (uint256 i; i + needle.length <= hay.length; ++i) {
            bool same = true;
            for (uint256 j; j < needle.length; ++j) {
                if (hay[i + j] != needle[j]) {
                    same = false;
                    break;
                }
            }
            if (same) return true;
        }
        return false;
    }
}

/// @notice Script entry: `forge script script/sepolia/ForkCheckMaxAge.s.sol:ForkCheckMaxAge --sig "run(uint256)" <1..4>`.
/// @dev Deliberately thin: Foundry rejects `address(this)` inside the script contract itself, and the
///      harness needs its own address, so the work happens in `ForkCheckHarness`. No broadcast.
contract ForkCheckMaxAge {
    function run(uint256 which) external {
        new ForkCheckHarness().exec(which);
    }
}
