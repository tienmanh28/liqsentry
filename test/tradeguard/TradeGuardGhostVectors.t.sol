// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";
import {UniversalRouter} from "@uniswap/universal-router/contracts/UniversalRouter.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {TradeGuardHandler} from "./invariant/TradeGuardHandler.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";

interface GhostVm {
    function readFile(string calldata path) external view returns (string memory);
    function parseJsonString(string calldata json, string calldata key)
        external
        pure
        returns (string memory);
    function parseJsonUint(string calldata json, string calldata key)
        external
        pure
        returns (uint256);
    function parseUint(string calldata s) external pure returns (uint256);
    function parseBool(string calldata s) external pure returns (bool);
    function toString(uint256 v) external pure returns (string memory);
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
    function clearMockedCalls() external;
    function prank(address sender) external;
}

/// FB-2 item 4 (Review A-01): the invariant ghost model prices the pool with the same floor-mulDiv
/// primitive as the hook, so it was independent only at the code-path level. These vectors are
/// produced OUTSIDE the hook and outside Solidity, by exact BigInt rationals from the definitions
/// (test/tradeguard/reference/ghost_vectors.mjs, `--check` keeps the JSON in sync). Each vector
/// is checked against:
///   1. the REAL hook's beforeSwap (pranked as the PoolManager, slot0 sqrtPriceX96 mocked to S);
///   2. the REAL ghost model: TradeGuardHandler.predict (classify / predictOutside inside it) of a
///      deployed handler, so a drift in the handler's formula or constants is caught here, not
///      only by the invariant (R-15: this used to be a copy of that logic).
/// Only tests: no hook source is touched.
contract TradeGuardGhostVectorsTest is TradeGuardFixture {
    GhostVm private constant gvm = GhostVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    string private constant FIXTURE = "test/tradeguard/vectors/ghost-model.json";

    struct Vec {
        string label;
        bool wethIs0;
        uint160 s;
        uint256 o18;
        bool wethIn;
        bytes32 kind;
        uint24 fee;
        uint256 p18;
    }

    bytes32 private constant ALLOW = keccak256("allow");
    bytes32 private constant WORSENING = keccak256("worsening");
    bytes32 private constant UNCERTAIN = keccak256("uncertain");

    function _field(string memory json, uint256 i, string memory f)
        private
        pure
        returns (string memory)
    {
        return gvm.parseJsonString(json, string.concat(".vectors[", gvm.toString(i), "].", f));
    }

    function _load(string memory json, uint256 i) private pure returns (Vec memory v) {
        v.label = _field(json, i, "label");
        v.wethIs0 = gvm.parseBool(_field(json, i, "wethIs0"));
        v.s = uint160(gvm.parseUint(_field(json, i, "sqrtPriceX96")));
        v.o18 = gvm.parseUint(_field(json, i, "o18"));
        v.wethIn = gvm.parseBool(_field(json, i, "wethIn"));
        v.kind = keccak256(bytes(_field(json, i, "kind")));
        v.fee = uint24(gvm.parseUint(_field(json, i, "fee")));
        string memory p = _field(json, i, "p18");
        v.p18 =
            keccak256(bytes(p)) == keccak256("UINT256_MAX") ? type(uint256).max : gvm.parseUint(p);
    }

    function _count(string memory json) private pure returns (uint256) {
        return gvm.parseJsonUint(json, ".count");
    }

    // ================================================================ 1. the real hook

    function _hook(Vec memory v) private returns (bool ok, uint24 fee, bytes memory reason) {
        Market memory m = hooked(v.wethIs0);
        setOracle18(v.wethIs0, v.o18);
        // StateLibrary.getSlot0 -> PoolManager.extsload(bytes32): sqrtPriceX96 is the low 160 bits.
        // The hook reads nothing else from the manager, so a selector-wide mock is enough.
        gvm.mockCall(
            address(manager),
            abi.encodeWithSelector(bytes4(keccak256("extsload(bytes32)"))),
            abi.encode(bytes32(uint256(v.s)))
        );
        bool zfo = v.wethIn == v.wethIs0;
        SwapParams memory sp = SwapParams({
            zeroForOne: zfo,
            amountSpecified: -1e15,
            sqrtPriceLimitX96: zfo ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
        });
        gvm.prank(address(manager));
        try hookFor(v.wethIs0).beforeSwap(address(this), m.key, sp, "") returns (
            bytes4, BeforeSwapDelta, uint24 f
        ) {
            ok = true;
            fee = f;
        } catch (bytes memory r) {
            reason = r;
        }
        gvm.clearMockedCalls();
    }

    function test_A01_realHook_matchesIndependentBigIntVectors() public {
        string memory json = gvm.readFile(FIXTURE);
        uint256 n = _count(json);
        eq(n, 240, "fixture vector count");
        for (uint256 i; i < n; ++i) {
            Vec memory v = _load(json, i);
            (bool ok, uint24 fee, bytes memory reason) = _hook(v);
            if (v.kind == ALLOW) {
                check(ok, string.concat(v.label, ": hook must allow"));
                eq(fee, v.fee | LPFeeLibrary.OVERRIDE_FEE_FLAG, string.concat(v.label, ": fee"));
            } else if (v.kind == WORSENING) {
                check(!ok, string.concat(v.label, ": hook must block"));
                check(
                    keccak256(reason)
                        == keccak256(
                            abi.encodeWithSelector(
                                LiqSentryHook.WorseningSwapBlocked.selector, v.p18, v.o18
                            )
                        ),
                    string.concat(v.label, ": WorseningSwapBlocked(p18, o18) payload")
                );
            } else {
                check(v.kind == UNCERTAIN, string.concat(v.label, ": known kind"));
                check(!ok, string.concat(v.label, ": hook must fail closed"));
                check(
                    keccak256(reason)
                        == keccak256(
                            abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, v.s)
                        ),
                    string.concat(v.label, ": PriceDomainUnsupported(S) payload")
                );
            }
        }
    }

    // ================================================================ 2. the REAL ghost model
    // R-15 (PRE-P7-A gate 3): part 2 used to check a COPY of the handler's classify / predict /
    // predictOutside, so a drift in TradeGuardHandler itself went unseen here. It now deploys the
    // real TradeGuardHandler (the contract the invariant suite runs) and asks ITS `predict` for
    // every vector: ghost round = (o18, 18 decimals, updatedAt = now), slot0 sqrtPriceX96 mocked
    // to S exactly as in part 1. Env fields that `predict` never reads (router, Permit2, PosM,
    // tokens, actors) are zero: the handler's actions are not called.

    function _handler(Vec memory v) private returns (TradeGuardHandler h) {
        Market memory m = hooked(v.wethIs0);
        TradeGuardHandler.Env memory env = TradeGuardHandler.Env({
            manager: IPoolManager(address(manager)),
            router: UniversalRouter(payable(address(0))),
            permit2: IPermit2(address(0)),
            posm: PositionManager(payable(address(0))),
            hook: hookFor(v.wethIs0),
            oracle: oracleFor(v.wethIs0),
            updater: address(0),
            key: m.key,
            wethIs0: v.wethIs0,
            weth: ERC20(address(0)),
            usdc: ERC20(address(0)),
            trader: address(0),
            lp: address(0),
            lpId: 0,
            maxAge: MAX_AGE,
            maxDev: MAX_DEV
        });
        h = new TradeGuardHandler(env, int256(v.o18), ORACLE_DECIMALS, block.timestamp);
    }

    /// (kind, fee, p18 payload) decoded from the real handler's predict(wethIn).
    function _ghost(Vec memory v) private returns (bytes32 kind, uint24 fee, uint256 p) {
        TradeGuardHandler h = _handler(v);
        gvm.mockCall(
            address(manager),
            abi.encodeWithSelector(bytes4(keccak256("extsload(bytes32)"))),
            abi.encode(bytes32(uint256(v.s)))
        );
        bytes memory rev;
        (rev, fee) = h.predict(v.wethIn);
        gvm.clearMockedCalls();
        if (rev.length == 0) return (ALLOW, fee, 0);
        check(bytes4(rev) == CustomRevert.WrappedError.selector, string.concat(v.label, ": wrap"));
        (address target, bytes4 sel, bytes memory inner, bytes memory extra) =
            abi.decode(_args(rev), (address, bytes4, bytes, bytes));
        check(target == address(hookFor(v.wethIs0)), string.concat(v.label, ": wrap target"));
        check(sel == IHooks.beforeSwap.selector, string.concat(v.label, ": wrap selector"));
        check(
            keccak256(extra) == keccak256(abi.encodePacked(Hooks.HookCallFailed.selector)),
            string.concat(v.label, ": wrap HookCallFailed")
        );
        if (bytes4(inner) == LiqSentryHook.WorseningSwapBlocked.selector) {
            uint256 o;
            (p, o) = abi.decode(_args(inner), (uint256, uint256));
            eq(o, v.o18, string.concat(v.label, ": ghost o18 payload"));
            return (WORSENING, fee, p);
        }
        check(
            keccak256(inner)
                == keccak256(
                    abi.encodeWithSelector(PriceMath.PriceDomainUnsupported.selector, v.s)
                ),
            string.concat(v.label, ": ghost PriceDomainUnsupported(S) payload")
        );
        return (UNCERTAIN, fee, 0);
    }

    function _args(bytes memory r) private pure returns (bytes memory out) {
        out = new bytes(r.length - 4);
        for (uint256 i; i < out.length; ++i) {
            out[i] = r[i + 4];
        }
    }

    function test_A01_realHandlerGhostModel_matchesIndependentBigIntVectors() public {
        string memory json = gvm.readFile(FIXTURE);
        uint256 n = _count(json);
        eq(n, 240, "fixture vector count");
        for (uint256 i; i < n; ++i) {
            Vec memory v = _load(json, i);
            (bytes32 kind, uint24 fee, uint256 p) = _ghost(v);
            check(kind == v.kind, string.concat(v.label, ": ghost kind"));
            eq(fee, v.fee, string.concat(v.label, ": ghost fee"));
            if (kind == WORSENING) eq(p, v.p18, string.concat(v.label, ": ghost p18 payload"));
        }
    }
}
