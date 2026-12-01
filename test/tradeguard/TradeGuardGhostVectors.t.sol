// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TradeGuardFixture} from "./helpers/TradeGuardFixture.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {PriceMath} from "../../src/tradeguard/libraries/PriceMath.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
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
///   2. a COPY of the ghost model of TradeGuardHandler (classify / predict / predictOutside),
///      so a drift in the ghost's formula or constants is caught here, not only by the invariant.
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

    // ================================================================ 2. copy of the ghost model
    // Verbatim logic of TradeGuardHandler.classify/predict/predictOutside and FixturePrice
    // .canonicalPrice18 (18/6 decimals, M = MAX_DEV), with the spot S and O18 as inputs.

    uint256 private constant G_Q192 = 1 << 192;
    uint256 private constant G_SCALE = 1e30;
    uint256 private constant G_P_MAX = type(uint192).max;

    function _ghostPrice(bool wethIs0, uint160 sp) private pure returns (uint256) {
        uint256 s2 = uint256(sp) * uint256(sp);
        return wethIs0 ? FullMath.mulDiv(s2, G_SCALE, G_Q192) : FullMath.mulDiv(G_Q192, G_SCALE, s2);
    }

    function _ghostClassify(bool wethIs0, uint160 sp)
        private
        pure
        returns (uint8 side, uint256 p18)
    {
        if (sp > type(uint128).max) return (wethIs0 ? 2 : 0, 0);
        p18 = _ghostPrice(wethIs0, sp);
        if (p18 == 0) return (0, 0);
        if (p18 > G_P_MAX) return (2, 0);
        return (1, p18);
    }

    /// (kind, fee, p18 payload) as the ghost predicts them.
    function _ghost(bool wethIs0, uint160 sp, uint256 o, bool wethIn)
        private
        pure
        returns (bytes32 kind, uint24 fee, uint256 p)
    {
        (uint8 side, uint256 p18) = _ghostClassify(wethIs0, sp);
        if (side != 1) {
            bool certain = side == 2
                ? (!wethIs0 || o < (uint256(1) << 64) * G_SCALE)
                : (wethIs0 || o * (uint256(1) << 64) > G_SCALE);
            if (!certain) return (UNCERTAIN, 0, 0);
            if (wethIn == (side == 2)) return (ALLOW, 1000, 0);
            return (WORSENING, 0, side == 2 ? type(uint256).max : 0);
        }
        uint256 delta = p18 > o ? p18 - o : o - p18;
        bool within = delta * 10_000 <= MAX_DEV * o;
        bool improving = wethIn ? p18 > o : p18 < o;
        if (!within && !improving) return (WORSENING, 0, p18);
        if (improving) return (ALLOW, 1000, p18);
        fee = delta * 10_000 <= 50 * o ? 1000 : (delta * 10_000 <= 200 * o ? 3000 : 6000);
        return (ALLOW, fee, p18);
    }

    function test_A01_ghostModelCopy_matchesIndependentBigIntVectors() public view {
        string memory json = gvm.readFile(FIXTURE);
        uint256 n = _count(json);
        eq(n, 240, "fixture vector count");
        for (uint256 i; i < n; ++i) {
            Vec memory v = _load(json, i);
            (bytes32 kind, uint24 fee, uint256 p) = _ghost(v.wethIs0, v.s, v.o18, v.wethIn);
            check(kind == v.kind, string.concat(v.label, ": ghost kind"));
            eq(fee, v.fee, string.concat(v.label, ": ghost fee"));
            if (kind == WORSENING) eq(p, v.p18, string.concat(v.label, ": ghost p18 payload"));
        }
    }
}
