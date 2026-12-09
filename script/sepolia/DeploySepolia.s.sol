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
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {IPoolInitializer_v4} from "@uniswap/v4-periphery/src/interfaces/IPoolInitializer_v4.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {HookMiner} from "@uniswap/v4-periphery/test/shared/HookMiner.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";
import {MockUSDC} from "../../test/integration/v4/helpers/MockUSDC.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {IAggregatorV3Minimal} from "../../src/tradeguard/interfaces/IAggregatorV3Minimal.sol";
import {ChainlinkOracleAdapter} from "../../src/tradeguard/oracle/ChainlinkOracleAdapter.sol";

/// @dev No lib/forge-std at the repo root: the script declares the few cheatcodes it needs.
interface SepoliaVm {
    function startBroadcast() external;
    function stopBroadcast() external;
    function envAddress(string calldata name) external view returns (address);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envOr(string calldata name, address defaultValue) external view returns (address);
    function envOr(string calldata name, string calldata defaultValue)
        external
        view
        returns (string memory);
    function toString(address value) external pure returns (string memory);
    function toString(uint256 value) external pure returns (string memory);
    function toString(int256 value) external pure returns (string memory);
    function toString(bytes32 value) external pure returns (string memory);
}

interface IMintable {
    function mint(address to, uint256 amount) external;
}

interface IPosmReads {
    function poolManager() external view returns (address);
    function permit2() external view returns (address);
    function nextTokenId() external view returns (uint256);
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @title DeploySepolia: P7-3b deploy script in three STAGES (Sepolia; the Owner-driven real run is P7-4).
/// @dev Self-review by the model family that wrote the code, NOT an independent review.
///
/// STAGES (P7-3b part C). `LS_STAGE` is REQUIRED (A, B or C): there is no all-in-one mode.
///   A = MockWETH + MockUSDC + ChainlinkOracleAdapter (CREATE2).
///   B = LiqSentryHook (CREATE2, mined salt, flag 0x0080, maxAge = adapter = 7200).
///   C = mint mock tokens, Permit2 approvals, then ONE PositionManager.multicall
///       (initializePool + modifyLiquidities MINT_POSITION/SETTLE_PAIR).
/// Stage B and C re-verify the previous stage ON-CHAIN (code, decimals, every getter, price answers)
/// from the previous manifest, which arrives in LS_PREV_* env vars (the frozen foundry.toml grants no
/// file access, so the script cannot read the manifest file itself; the wrapper
/// script/sepolia/deploy_stage.sh passes it). A missing or mismatching value is a STOP before any
/// transaction. A finished stage A/B is a read-only no-op that re-verifies and re-emits its manifest;
/// stage C STOPs when the pool already exists (RUNBOOK R2-L3).
///
/// SIGNING MODEL. The script never reads a private key (no env key, no file): it uses
/// `vm.startBroadcast()` with NO argument, so the signer comes from forge CLI flags
/// (`--account <keystore name>` for the Owner, or `--unlocked --sender <addr>` on a local Anvil
/// fork). Addresses of Chainlink and Uniswap v4 are NOT in this file: the runner extracts them
/// from docs/deploy/sepolia-sources.md into LS_* env vars and every one is re-verified on-chain
/// below before any transaction.
///
/// DETERMINISM. All four contracts (two mock tokens, adapter, hook) are deployed through the
/// standard CREATE2 deployer with salts fixed by LS_SALT_VERSION, so the PoolKey is known before
/// the first transaction. Pool creation and the first liquidity are ONE PositionManager.multicall
/// with exact-principal maxima, so a front-run initialize at a different price reverts the whole
/// call (TH-025). Unlike `script/local/**`, this script is for a public network; it carries no
/// node-unlocked assumption.
contract DeploySepolia {
    using PoolIdLibrary for PoolKey;

    SepoliaVm internal constant vm =
        SepoliaVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant CONSOLE = 0x000000000000000000636F6e736F6c652e6c6f67;
    /// @dev Same standard CREATE2 deployer constant as script/local/P4TradeGuardLocal.s.sol:61;
    ///      its presence on-chain is checked in `_preChecks`.
    address internal constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    uint256 internal constant SEPOLIA = 11155111;
    // Fixed P7 parameters (Owner-approved; reviewed fixture values for PoolKey/hook).
    int24 internal constant SPACING = 60; // P4TradeGuardLocal.s.sol:63
    uint256 internal constant MAX_MINE = 160_444; // same bound as HookMiner.MAX_LOOP
    uint256 internal constant MAX_AGE = 7200; // hook AND adapter, equal (effective = min)
    uint256 internal constant MAX_DEV = 200; // bps
    uint8 internal constant FEED_DECIMALS = 8;
    int24 internal constant HALF_WIDTH = 6000; // fixture ranges are 12000 ticks wide
    uint128 internal constant LIQ = 1e18; // deep pool: free mock tokens make price moves costly (A-02)
    uint256 internal constant TTL = 3600;
    uint256 internal constant MIN_P18 = 1e18; // sanity bounds on the oracle price: 1 .. 1e6 USD
    uint256 internal constant MAX_P18 = 1e24;

    error WrongChain(uint256 chainid);
    error MissingCode(string what, address account);
    error FeedMismatch(string what);
    error GetterMismatch(string what, address got, address expected);
    error GasPriceAboveCap(uint256 gasPrice, uint256 cap);
    error AddressMismatch(string what, address got, address expected);
    error HookBitsWrong(address hook);
    error PriceOutOfBounds(uint256 price18);
    error PriceRoundTrip(uint256 expected, uint256 got);
    error RangeOutOfBounds(int24 lower, int24 upper);
    error PostCheckFailed(string what);
    error HookSaltNotFound();
    error StageRequired(string got);
    error ManifestMissing(string name);
    error ManifestMismatch(string what, address got, address expected);
    error ManifestVersionMismatch(string got, string expected);
    error PrevCheckFailed(string what);

    struct Env {
        address feed;
        address poolManager;
        address posm;
        address permit2;
        address sender;
        string version;
    }

    struct Plan {
        address weth;
        address usdc;
        address adapter;
        address hook;
        bytes32 wethSalt;
        bytes32 usdcSalt;
        bytes32 adapterSalt;
        bytes32 hookSalt;
        uint256 hookIterations;
        PoolKey key;
        bool wethIs0;
    }

    struct Price {
        uint256 price18;
        uint256 updatedAt;
        uint160 sqrtP;
        int24 tick;
        int24 lower;
        int24 upper;
        uint256 max0;
        uint256 max1;
    }

    struct Gas {
        uint256 tokens;
        uint256 adapter;
        uint256 hook;
        uint256 mintApprove;
        uint256 initMint;
    }

    /// @dev What the previous stage's manifest claims (LS_PREV_* env vars); all of it is re-verified on-chain.
    struct Prev {
        address weth;
        address usdc;
        address adapter;
        address hook;
        address sender;
        string version;
    }

    function run() external {
        uint8 stage = _stage();
        Env memory e = _env();
        _preChecks(e);

        Plan memory p = _plan(e);
        _logPlan(e, p, stage);

        if (stage == 1) _stageA(e, p);
        else if (stage == 2) _stageB(e, p);
        else _stageC(e, p);
    }

    // ------------------------------------------------------------------ the three stages

    /// @dev Stage A: tokens + adapter. A rerun on a finished stage sends nothing.
    function _stageA(Env memory e, Plan memory p) private {
        Gas memory g;
        Price memory q;
        if (p.weth.code.length != 0 && p.usdc.code.length != 0 && p.adapter.code.length != 0) {
            _log("stage A already complete on-chain: nothing to send (read-only re-verification)");
        } else {
            _poolGuard(e, p);
            uint256 gs = gasleft();
            vm.startBroadcast();
            _deployTokens(p);
            g.tokens = gs - gasleft();
            gs = gasleft();
            _deployAdapter(e, p);
            g.adapter = gs - gasleft();
            vm.stopBroadcast();
        }
        _verifyTokens(p.weth, p.usdc);
        _verifyAdapter(e, p.adapter, p.weth, p.usdc);
        _logGas(g);
        _manifest(e, p, q, 0, g, 1);
    }

    /// @dev Stage B: the hook. Needs and re-verifies stage A. A rerun on a finished stage sends nothing.
    function _stageB(Env memory e, Plan memory p) private {
        _verifyPrev(e, p, _prev(false), false);
        Gas memory g;
        Price memory q;
        if (p.hook.code.length != 0) {
            _log("stage B already complete on-chain: nothing to send (read-only re-verification)");
        } else {
            _poolGuard(e, p);
            uint256 gs = gasleft();
            vm.startBroadcast();
            _deployHook(e, p);
            vm.stopBroadcast();
            g.hook = gs - gasleft();
        }
        _verifyHook(e, p.hook, p.adapter, p.weth, p.usdc);
        _logGas(g);
        _manifest(e, p, q, 0, g, 2);
    }

    /// @dev Stage C: fund, approve, initialise + mint (atomic). Needs and re-verifies stages A and B.
    function _stageC(Env memory e, Plan memory p) private {
        _verifyPrev(e, p, _prev(true), true);
        // R2-L3: never continue past an already-initialised pool on our own (read right before sending).
        _poolGuard(e, p);

        Price memory q = _price(p);
        _logPrice(q);

        Gas memory g;
        uint256 gs = gasleft();
        vm.startBroadcast();
        _fundAndApprove(e, p, q);
        g.mintApprove = gs - gasleft();
        gs = gasleft();
        uint256 tokenId = IPosmReads(e.posm).nextTokenId();
        IPositionManager(e.posm).multicall(_calls(p, q, e.sender));
        g.initMint = gs - gasleft();
        vm.stopBroadcast();

        _postChecks(e, p, q, tokenId);
        _logGas(g);
        _manifest(e, p, q, tokenId, g, 3);
    }

    function _poolGuard(Env memory e, Plan memory p) private view {
        (uint160 existing,,,) = StateLibrary.getSlot0(IPoolManager(e.poolManager), p.key.toId());
        if (existing != 0) {
            _log(string.concat("STOP: poolId ", vm.toString(PoolId.unwrap(p.key.toId()))));
            revert(
                unicode"STOP: pool đã khởi tạo, xử lý theo RUNBOOK R2-L3 (không tiếp tục)"
            );
        }
    }

    // ------------------------------------------------------------------ inputs and checks

    function _env() private view returns (Env memory e) {
        e.feed = vm.envAddress("LS_CHAINLINK_ETH_USD");
        e.poolManager = vm.envAddress("LS_POOL_MANAGER");
        e.posm = vm.envAddress("LS_POSITION_MANAGER");
        e.permit2 = vm.envAddress("LS_PERMIT2");
        e.sender = msg.sender; // forge: the --sender / --account signer
        e.version = vm.envOr("LS_SALT_VERSION", string("v1"));
    }

    function _preChecks(Env memory e) private view {
        if (block.chainid != SEPOLIA) revert WrongChain(block.chainid);
        _needCode("Chainlink ETH/USD feed", e.feed);
        _needCode("standard CREATE2 deployer", CREATE2_DEPLOYER);
        _needCode("PoolManager", e.poolManager);
        _needCode("PositionManager", e.posm);
        _needCode("Permit2", e.permit2);
        IAggregatorV3Minimal f = IAggregatorV3Minimal(e.feed);
        if (f.decimals() != FEED_DECIMALS) revert FeedMismatch("decimals != 8");
        if (keccak256(bytes(f.description())) != keccak256("ETH / USD")) {
            revert FeedMismatch('description != "ETH / USD"');
        }
        (, int256 answer,, uint256 updatedAt,) = f.latestRoundData();
        if (
            answer <= 0 || updatedAt == 0 || updatedAt > block.timestamp
                || block.timestamp - updatedAt > MAX_AGE
        ) revert FeedMismatch("feed answer <= 0 or older than maxAge (7200 s)");
        address pm = IPosmReads(e.posm).poolManager();
        if (pm != e.poolManager) revert GetterMismatch("posm.poolManager()", pm, e.poolManager);
        address p2 = IPosmReads(e.posm).permit2();
        if (p2 != e.permit2) revert GetterMismatch("posm.permit2()", p2, e.permit2);

        uint256 capGwei = vm.envOr("GAS_PRICE_CAP_GWEI", uint256(5));
        if (tx.gasprice > capGwei * 1 gwei) revert GasPriceAboveCap(tx.gasprice, capGwei * 1 gwei);
        _log(
            string.concat(
                "gasprice(wei)=", vm.toString(tx.gasprice), " cap(gwei)=", vm.toString(capGwei)
            )
        );
    }

    function _needCode(string memory what, address a) private view {
        if (a.code.length == 0) revert MissingCode(what, a);
    }

    function _stage() private view returns (uint8) {
        string memory s = vm.envOr("LS_STAGE", string(""));
        bytes32 h = keccak256(bytes(s));
        if (h == keccak256("A")) return 1;
        if (h == keccak256("B")) return 2;
        if (h == keccak256("C")) return 3;
        revert StageRequired(s);
    }

    function _prev(bool withHook) private view returns (Prev memory v) {
        v.weth = _needAddr("LS_PREV_WETH");
        v.usdc = _needAddr("LS_PREV_USDC");
        v.adapter = _needAddr("LS_PREV_ADAPTER");
        if (withHook) v.hook = _needAddr("LS_PREV_HOOK");
        v.sender = _needAddr("LS_PREV_SENDER");
        v.version = vm.envOr("LS_PREV_SALT_VERSION", string(""));
        if (bytes(v.version).length == 0) revert ManifestMissing("LS_PREV_SALT_VERSION");
    }

    function _needAddr(string memory name) private view returns (address a) {
        a = vm.envOr(name, address(0));
        if (a == address(0)) revert ManifestMissing(name);
    }

    // ------------------------------------------------------------------ on-chain re-verification

    /// @dev The previous manifest is only a claim: first check on-chain what it points at (code and
    ///      every getter), then check that it equals the deterministic plan, the signer and the salt version.
    function _verifyPrev(Env memory e, Plan memory p, Prev memory v, bool withHook) private view {
        _needCode("mock WETH (manifest)", v.weth);
        _needCode("mock USDC (manifest)", v.usdc);
        _needCode("adapter (manifest)", v.adapter);
        _verifyTokens(v.weth, v.usdc);
        _verifyAdapter(e, v.adapter, v.weth, v.usdc);
        if (withHook) {
            _needCode("hook (manifest)", v.hook);
            _verifyHook(e, v.hook, v.adapter, v.weth, v.usdc);
        }
        if (v.weth != p.weth) revert ManifestMismatch("mock WETH vs plan", v.weth, p.weth);
        if (v.usdc != p.usdc) revert ManifestMismatch("mock USDC vs plan", v.usdc, p.usdc);
        if (v.adapter != p.adapter) {
            revert ManifestMismatch("adapter vs plan", v.adapter, p.adapter);
        }
        if (withHook && v.hook != p.hook) revert ManifestMismatch("hook vs plan", v.hook, p.hook);
        if (keccak256(bytes(v.version)) != keccak256(bytes(e.version))) {
            revert ManifestVersionMismatch(v.version, e.version);
        }
        if (v.sender != e.sender) {
            revert ManifestMismatch("signer differs from the previous stage", e.sender, v.sender);
        }
        _log("previous stage re-verified on-chain and equal to the plan");
    }

    function _verifyTokens(address weth, address usdc) private view {
        if (_read(weth, abi.encodeWithSignature("decimals()"), "MockWETH.decimals()") != 18) {
            revert PrevCheckFailed("MockWETH.decimals() != 18");
        }
        if (_read(usdc, abi.encodeWithSignature("decimals()"), "MockUSDC.decimals()") != 6) {
            revert PrevCheckFailed("MockUSDC.decimals() != 6");
        }
    }

    function _verifyAdapter(Env memory e, address a, address weth, address usdc) private view {
        _needCode("adapter", a);
        if (_readAddr(a, "feed()", "adapter.feed()") != e.feed) {
            revert PrevCheckFailed("adapter.feed() != Chainlink ETH/USD");
        }
        if (
            _read(a, abi.encodeWithSignature("expectedDecimals()"), "adapter.expectedDecimals()")
                != FEED_DECIMALS
        ) {
            revert PrevCheckFailed("adapter.expectedDecimals() != 8");
        }
        if (_read(a, abi.encodeWithSignature("maxAge()"), "adapter.maxAge()") != MAX_AGE) {
            revert PrevCheckFailed("adapter.maxAge() != 7200");
        }
        if (_readAddr(a, "baseToken()", "adapter.baseToken()") != weth) {
            revert PrevCheckFailed("adapter.baseToken() != MockWETH");
        }
        if (_readAddr(a, "quoteToken()", "adapter.quoteToken()") != usdc) {
            revert PrevCheckFailed("adapter.quoteToken() != MockUSDC");
        }
        (bool ok,) = a.staticcall(abi.encodeWithSignature("latestPrice18(uint256)", MAX_AGE));
        if (!ok) {
            revert PrevCheckFailed("adapter.latestPrice18(7200) reverts (feed stale or invalid)");
        }
    }

    function _verifyHook(Env memory e, address h, address adapter, address weth, address usdc)
        private
        view
    {
        _needCode("hook", h);
        if (uint160(h) & Hooks.ALL_HOOK_MASK != Hooks.BEFORE_SWAP_FLAG) revert HookBitsWrong(h);
        if (_readAddr(h, "oracle()", "hook.oracle()") != adapter) {
            revert PrevCheckFailed("hook.oracle() != adapter");
        }
        if (_readAddr(h, "poolManager()", "hook.poolManager()") != e.poolManager) {
            revert PrevCheckFailed("hook.poolManager() != PoolManager");
        }
        if (_readAddr(h, "weth()", "hook.weth()") != weth) {
            revert PrevCheckFailed("hook.weth() != MockWETH");
        }
        if (_readAddr(h, "quoteToken()", "hook.quoteToken()") != usdc) {
            revert PrevCheckFailed("hook.quoteToken() != MockUSDC");
        }
        if (
            _read(h, abi.encodeWithSignature("tickSpacing()"), "hook.tickSpacing()")
                != uint256(uint24(SPACING))
        ) {
            revert PrevCheckFailed("hook.tickSpacing() != 60");
        }
        if (_read(h, abi.encodeWithSignature("maxAge()"), "hook.maxAge()") != MAX_AGE) {
            revert PrevCheckFailed("hook.maxAge() != 7200");
        }
        if (
            _read(h, abi.encodeWithSignature("maxDeviationBps()"), "hook.maxDeviationBps()")
                != MAX_DEV
        ) {
            revert PrevCheckFailed("hook.maxDeviationBps() != 200");
        }
        uint256 w0 =
            _read(h, abi.encodeWithSignature("wethIsCurrency0()"), "hook.wethIsCurrency0()");
        if ((w0 == 1) != (weth < usdc) || w0 > 1) {
            revert PrevCheckFailed("hook.wethIsCurrency0() wrong");
        }
        if (
            _read(h, abi.encodeWithSignature("maxAge()"), "hook.maxAge()")
                != _read(adapter, abi.encodeWithSignature("maxAge()"), "adapter.maxAge()")
        ) revert PrevCheckFailed("hook.maxAge() != adapter.maxAge()");
    }

    /// @dev One 32-byte word from a view getter; anything else (revert, short or long data) fails closed.
    function _read(address t, bytes memory callData, string memory what)
        private
        view
        returns (uint256 w)
    {
        (bool ok, bytes memory r) = t.staticcall(callData);
        if (!ok || r.length != 32) revert PrevCheckFailed(what);
        w = abi.decode(r, (uint256));
    }

    function _readAddr(address t, string memory sig, string memory what)
        private
        view
        returns (address)
    {
        uint256 w = _read(t, abi.encodeWithSignature(sig), what);
        if (w >> 160 != 0) revert PrevCheckFailed(what);
        return address(uint160(w));
    }

    // ------------------------------------------------------------------ plan (pure address math)

    function _salt(string memory version, string memory label) private pure returns (bytes32) {
        return keccak256(abi.encodePacked("liqsentry/p7/sepolia/", version, "/", label));
    }

    function _addr(bytes32 salt, bytes memory initcode) private pure returns (address) {
        return address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(bytes1(0xff), CREATE2_DEPLOYER, salt, keccak256(initcode))
                    )
                )
            )
        );
    }

    function _plan(Env memory e) private view returns (Plan memory p) {
        p.wethSalt = _salt(e.version, "MockWETH");
        p.usdcSalt = _salt(e.version, "MockUSDC");
        p.adapterSalt = _salt(e.version, "ChainlinkOracleAdapter");
        p.weth = _addr(p.wethSalt, _wethInit());
        p.usdc = _addr(p.usdcSalt, type(MockUSDC).creationCode);
        p.adapter = _addr(p.adapterSalt, _adapterInit(e, p));

        (p.hook, p.hookSalt) =
            _mineHook(abi.encodePacked(type(LiqSentryHook).creationCode, _hookArgs(e, p)));
        p.hookIterations = uint256(p.hookSalt) + 1; // salts 0, 1, 2, ... are tried in order
        if (uint160(p.hook) & Hooks.ALL_HOOK_MASK != Hooks.BEFORE_SWAP_FLAG) {
            revert HookBitsWrong(p.hook);
        }
        p.wethIs0 = p.weth < p.usdc;
        p.key = PoolKey(
            Currency.wrap(p.wethIs0 ? p.weth : p.usdc),
            Currency.wrap(p.wethIs0 ? p.usdc : p.weth),
            LPFeeLibrary.DYNAMIC_FEE_FLAG,
            SPACING,
            IHooks(p.hook)
        );
    }

    /// @dev Salt mining with v4-periphery's `HookMiner.computeAddress`, NOT `HookMiner.find`: `find` skips
    ///      every address that already has code (HookMiner.sol:36), so after the first run it mines a
    ///      DIFFERENT salt, i.e. a second hook and a second pool, and the slot0 check would never fire
    ///      (observed in the first dry-run). This loop returns the first salt whose address carries
    ///      exactly the beforeSwap flag, independent of chain state; on a clean chain it equals the
    ///      salt `find` would return (same bound and same address formula).
    function _mineHook(bytes memory initcode) private pure returns (address hook, bytes32 salt) {
        for (uint256 i; i < MAX_MINE; ++i) {
            address a = HookMiner.computeAddress(CREATE2_DEPLOYER, i, initcode);
            if (uint160(a) & Hooks.ALL_HOOK_MASK == Hooks.BEFORE_SWAP_FLAG) return (a, bytes32(i));
        }
        revert HookSaltNotFound();
    }

    function _wethInit() private pure returns (bytes memory) {
        return abi.encodePacked(
            type(MockERC20).creationCode, abi.encode("MockWETH DEMO", "mWETH", uint8(18))
        );
    }

    function _adapterInit(Env memory e, Plan memory p) private pure returns (bytes memory) {
        return abi.encodePacked(
            type(ChainlinkOracleAdapter).creationCode,
            abi.encode(e.feed, FEED_DECIMALS, MAX_AGE, p.weth, p.usdc)
        );
    }

    function _hookArgs(Env memory e, Plan memory p) private pure returns (bytes memory) {
        return abi.encode(
            IPoolManager(e.poolManager),
            IPriceOracle(p.adapter),
            p.weth,
            p.usdc,
            SPACING,
            MAX_AGE,
            MAX_DEV
        );
    }

    // ------------------------------------------------------------------ deployments

    function _deployTokens(Plan memory p) private {
        if (p.weth.code.length == 0) {
            address w = address(new MockERC20{salt: p.wethSalt}("MockWETH DEMO", "mWETH", 18));
            if (w != p.weth) revert AddressMismatch("MockWETH", w, p.weth);
        }
        if (p.usdc.code.length == 0) {
            address u = address(new MockUSDC{salt: p.usdcSalt}());
            if (u != p.usdc) revert AddressMismatch("MockUSDC", u, p.usdc);
        }
    }

    function _deployAdapter(Env memory e, Plan memory p) private {
        if (p.adapter.code.length == 0) {
            address a = address(
                new ChainlinkOracleAdapter{salt: p.adapterSalt}(
                    e.feed, FEED_DECIMALS, MAX_AGE, p.weth, p.usdc
                )
            );
            if (a != p.adapter) revert AddressMismatch("adapter", a, p.adapter);
        }
    }

    function _deployHook(Env memory e, Plan memory p) private {
        if (p.hook.code.length == 0) {
            address h = address(
                new LiqSentryHook{salt: p.hookSalt}(
                    IPoolManager(e.poolManager),
                    IPriceOracle(p.adapter),
                    p.weth,
                    p.usdc,
                    SPACING,
                    MAX_AGE,
                    MAX_DEV
                )
            );
            if (h != p.hook) revert AddressMismatch("hook", h, p.hook);
        }
    }

    // ------------------------------------------------------------------ price, range, amounts

    function _price(Plan memory p) private view returns (Price memory q) {
        (q.price18, q.updatedAt) = IPriceOracle(p.adapter).latestPrice18(MAX_AGE);
        if (q.price18 < MIN_P18 || q.price18 > MAX_P18) revert PriceOutOfBounds(q.price18);
        // sqrtP^2 = raw token1/token0 * 2^192; P18 = USDC-per-WETH * 1e18 (FixturePrice.canonicalPrice18).
        uint256 n = p.wethIs0
            ? FullMath.mulDiv(q.price18, 1 << 192, 1e30)
            : FullMath.mulDiv(1 << 192, 1e30, q.price18);
        q.sqrtP = SafeCast.toUint160(_sqrt(n));
        uint256 back = FixturePrice.canonicalPrice18(p.wethIs0, q.sqrtP);
        uint256 diff = back > q.price18 ? back - q.price18 : q.price18 - back;
        if (diff * 10_000 > q.price18) revert PriceRoundTrip(q.price18, back); // > 1 bp
        q.tick = TickMath.getTickAtSqrtPrice(q.sqrtP);

        int24 t = q.tick - HALF_WIDTH;
        int24 m = t % SPACING;
        if (m < 0) m += SPACING;
        q.lower = t - m;
        q.upper = q.lower + 2 * HALF_WIDTH;
        if (
            q.lower < TickMath.minUsableTick(SPACING) || q.upper > TickMath.maxUsableTick(SPACING)
                || q.lower >= q.tick || q.upper <= q.tick
        ) revert RangeOutOfBounds(q.lower, q.upper);
        // Exact principal at sqrtP (core rounds up): token0 on [P, upper], token1 on [lower, P].
        q.max0 =
            SqrtPriceMath.getAmount0Delta(q.sqrtP, TickMath.getSqrtPriceAtTick(q.upper), LIQ, true);
        q.max1 =
            SqrtPriceMath.getAmount1Delta(TickMath.getSqrtPriceAtTick(q.lower), q.sqrtP, LIQ, true);
    }

    function _sqrt(uint256 n) private pure returns (uint256 x) {
        x = n;
        uint256 next = (n + 1) / 2;
        while (next < x) {
            x = next;
            next = (x + n / x) / 2;
        }
    }

    // ------------------------------------------------------------------ fund, approve, init + mint

    function _fundAndApprove(Env memory e, Plan memory p, Price memory q) private {
        (address t0, address t1) = p.wethIs0 ? (p.weth, p.usdc) : (p.usdc, p.weth);
        IMintable(t0).mint(e.sender, q.max0);
        IMintable(t1).mint(e.sender, q.max1);
        uint48 expiry = uint48(block.timestamp + TTL);
        ERC20(t0).approve(e.permit2, q.max0);
        IPermit2(e.permit2).approve(t0, e.posm, SafeCast.toUint160(q.max0), expiry);
        ERC20(t1).approve(e.permit2, q.max1);
        IPermit2(e.permit2).approve(t1, e.posm, SafeCast.toUint160(q.max1), expiry);
    }

    /// [initializePool(key, sqrtP), modifyLiquidities(MINT_POSITION + SETTLE_PAIR)] for ONE multicall.
    function _calls(Plan memory p, Price memory q, address owner)
        private
        view
        returns (bytes[] memory calls)
    {
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(
            p.key,
            q.lower,
            q.upper,
            uint256(LIQ),
            SafeCast.toUint128(q.max0),
            SafeCast.toUint128(q.max1),
            owner,
            bytes("")
        );
        params[1] = abi.encode(p.key.currency0, p.key.currency1);
        bytes memory unlockData = abi.encode(
            abi.encodePacked(uint8(Actions.MINT_POSITION), uint8(Actions.SETTLE_PAIR)), params
        );
        calls = new bytes[](2);
        calls[0] = abi.encodeCall(IPoolInitializer_v4.initializePool, (p.key, q.sqrtP));
        calls[1] =
            abi.encodeCall(IPositionManager.modifyLiquidities, (unlockData, block.timestamp + TTL));
    }

    // ------------------------------------------------------------------ simulation-state asserts

    function _postChecks(Env memory e, Plan memory p, Price memory q, uint256 tokenId)
        private
        view
    {
        PoolId id = p.key.toId();
        (uint160 sp,,,) = StateLibrary.getSlot0(IPoolManager(e.poolManager), id);
        if (sp != q.sqrtP) revert PostCheckFailed("slot0.sqrtPriceX96 != planned price");
        if (StateLibrary.getLiquidity(IPoolManager(e.poolManager), id) < LIQ) {
            revert PostCheckFailed("pool liquidity < LIQ");
        }
        if (IPosmReads(e.posm).ownerOf(tokenId) != e.sender) {
            revert PostCheckFailed("NFT owner != sender");
        }
        if (LiqSentryHook(p.hook).maxAge() != MAX_AGE) {
            revert PostCheckFailed("hook.maxAge != 7200");
        }
        if (ChainlinkOracleAdapter(p.adapter).maxAge() != MAX_AGE) {
            revert PostCheckFailed("adapter.maxAge != 7200");
        }
        if (LiqSentryHook(p.hook).maxAge() != ChainlinkOracleAdapter(p.adapter).maxAge()) {
            revert PostCheckFailed("hook.maxAge != adapter.maxAge");
        }
        if (uint160(p.hook) & Hooks.ALL_HOOK_MASK != Hooks.BEFORE_SWAP_FLAG) {
            revert HookBitsWrong(p.hook);
        }
        // sha256 of the creation code, comparable with docs/deploy/freeze-manifest.md section 4.
        _log(
            string.concat(
                "creationCode.sha256 hook=", vm.toString(sha256(type(LiqSentryHook).creationCode))
            )
        );
        _log(
            string.concat(
                "creationCode.sha256 adapter=",
                vm.toString(sha256(type(ChainlinkOracleAdapter).creationCode))
            )
        );
    }

    // ------------------------------------------------------------------ output

    function _logPlan(Env memory e, Plan memory p, uint8 stage) private view {
        _log(
            string.concat(
                "stage=",
                stage == 1 ? "A" : stage == 2 ? "B" : "C",
                " chainid=",
                vm.toString(block.chainid),
                " block=",
                vm.toString(block.number)
            )
        );
        _log(string.concat("sender=", vm.toString(e.sender), " saltVersion=", e.version));
        _log(string.concat("mockWETH=", vm.toString(p.weth), " mockUSDC=", vm.toString(p.usdc)));
        _log(string.concat("adapter=", vm.toString(p.adapter), " hook=", vm.toString(p.hook)));
        _log(
            string.concat(
                "hookSalt=",
                vm.toString(p.hookSalt),
                " minedIterations=",
                vm.toString(p.hookIterations)
            )
        );
        _log(
            string.concat(
                "poolId=",
                vm.toString(PoolId.unwrap(p.key.toId())),
                " wethIs0=",
                p.wethIs0 ? "true" : "false"
            )
        );
    }

    function _logPrice(Price memory q) private view {
        _log(
            string.concat(
                "oracle price18=",
                vm.toString(q.price18),
                " updatedAt=",
                vm.toString(q.updatedAt),
                " age=",
                vm.toString(block.timestamp - q.updatedAt)
            )
        );
        _log(
            string.concat(
                "sqrtPriceX96=",
                vm.toString(uint256(q.sqrtP)),
                " tick=",
                vm.toString(int256(q.tick)),
                " range=[",
                vm.toString(int256(q.lower)),
                ",",
                vm.toString(int256(q.upper)),
                "]"
            )
        );
        _log(
            string.concat(
                "max0=",
                vm.toString(q.max0),
                " max1=",
                vm.toString(q.max1),
                " L=",
                vm.toString(uint256(LIQ))
            )
        );
    }

    function _logGas(Gas memory g) private view {
        uint256 total = g.tokens + g.adapter + g.hook + g.mintApprove + g.initMint;
        _log(
            string.concat(
                "gas(simulation) tokens=",
                vm.toString(g.tokens),
                " adapter=",
                vm.toString(g.adapter),
                " hook=",
                vm.toString(g.hook),
                " mintApprove=",
                vm.toString(g.mintApprove),
                " initMint=",
                vm.toString(g.initMint),
                " total=",
                vm.toString(total)
            )
        );
        _log(
            string.concat(
                "estimated cost at cap price (wei)=",
                vm.toString(total * vm.envOr("GAS_PRICE_CAP_GWEI", uint256(5)) * 1 gwei)
            )
        );
    }

    /// @dev foundry.toml (frozen) grants no write permission: the manifest goes to stdout, one line,
    ///      marker `LS_MANIFEST_JSON`; the runner saves it OUTSIDE the repository. Same schema for all
    ///      stages; it only holds what the stage has deployed (A: no hook, no pool; B: no pool).
    function _manifest(
        Env memory e,
        Plan memory p,
        Price memory q,
        uint256 tokenId,
        Gas memory g,
        uint8 stage
    ) private view {
        _log(
            string.concat(
                "LS_MANIFEST_JSON ",
                _mHead(e, p, stage),
                _mSalts(e, p),
                _mParams(e),
                stage == 3 ? _mPool(p, q, tokenId) : "",
                _mTail(q, g, stage)
            )
        );
    }

    function _mHead(Env memory e, Plan memory p, uint8 stage) private view returns (string memory) {
        return string.concat(
            '{"schema":"liqsentry-p7-deploy-manifest/1","stage":"',
            stage == 1 ? "A" : stage == 2 ? "B" : "C",
            '","chainId":',
            vm.toString(block.chainid),
            ',"forkBlock":',
            vm.toString(block.number),
            ',"sender":"',
            vm.toString(e.sender),
            '","saltVersion":"',
            e.version,
            '","contracts":{"mockWeth":"',
            vm.toString(p.weth),
            '","mockUsdc":"',
            vm.toString(p.usdc),
            '","adapter":"',
            vm.toString(p.adapter),
            '"',
            stage >= 2 ? string.concat(',"hook":"', vm.toString(p.hook), '"') : "",
            "}"
        );
    }

    function _mSalts(Env memory e, Plan memory p) private view returns (string memory) {
        return string.concat(
            ',"salts":{"mockWeth":"',
            vm.toString(p.wethSalt),
            '","mockUsdc":"',
            vm.toString(p.usdcSalt),
            '","adapter":"',
            vm.toString(p.adapterSalt),
            '","hook":"',
            vm.toString(p.hookSalt),
            '"},"hookMinedIterations":',
            vm.toString(p.hookIterations),
            ',"uniswap":{"poolManager":"',
            vm.toString(e.poolManager),
            '","positionManager":"',
            vm.toString(e.posm),
            '","permit2":"',
            vm.toString(e.permit2),
            '"}'
        );
    }

    function _mParams(Env memory e) private view returns (string memory) {
        return string.concat(
            ',"feed":"',
            vm.toString(e.feed),
            '","parameters":{"maxAge":',
            vm.toString(MAX_AGE),
            ',"maxDeviationBps":',
            vm.toString(MAX_DEV),
            ',"expectedDecimals":',
            vm.toString(uint256(FEED_DECIMALS)),
            ',"tickSpacing":',
            vm.toString(int256(SPACING)),
            ',"fee":"DYNAMIC_FEE_FLAG"}'
        );
    }

    function _mPool(Plan memory p, Price memory q, uint256 tokenId)
        private
        view
        returns (string memory)
    {
        return string.concat(
            ',"pool":{"poolId":"',
            vm.toString(PoolId.unwrap(p.key.toId())),
            '","currency0":"',
            vm.toString(Currency.unwrap(p.key.currency0)),
            '","currency1":"',
            vm.toString(Currency.unwrap(p.key.currency1)),
            '","wethIsCurrency0":',
            p.wethIs0 ? "true" : "false",
            ',"sqrtPriceX96":"',
            vm.toString(uint256(q.sqrtP)),
            '","tickLower":',
            vm.toString(int256(q.lower)),
            ',"tickUpper":',
            vm.toString(int256(q.upper)),
            ',"liquidity":"',
            vm.toString(uint256(LIQ)),
            '","tokenId":',
            vm.toString(tokenId),
            "}"
        );
    }

    /// @dev `gas` holds the simulated gas of THIS stage's windows only (0 for windows that did not run).
    function _mTail(Price memory q, Gas memory g, uint8 stage)
        private
        view
        returns (string memory)
    {
        return string.concat(
            stage == 3
                ? string.concat(
                    ',"oracle":{"price18":"',
                    vm.toString(q.price18),
                    '","updatedAt":',
                    vm.toString(q.updatedAt),
                    "}"
                )
                : "",
            ',"gas":{"tokens":',
            vm.toString(g.tokens),
            ',"adapter":',
            vm.toString(g.adapter),
            ',"hook":',
            vm.toString(g.hook),
            ',"mintApprove":',
            vm.toString(g.mintApprove),
            ',"initMint":',
            vm.toString(g.initMint),
            "}}"
        );
    }

    function _log(string memory s) private view {
        (bool ok,) = CONSOLE.staticcall(abi.encodeWithSignature("log(string)", s));
        ok; // logging is best effort; never affects control flow
    }
}
