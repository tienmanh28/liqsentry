#!/usr/bin/env python3
"""Offline unit tests of scripts/post_deploy_check.py (no network, no node, no key).

    python3 -I scripts/post_deploy_check_test.py

Self-review by the model family that wrote it, NOT an independent review. Independent oracles used:
  - `cast keccak` / `cast abi-encode` (offline) for keccak256, poolId and the PoolManager slot;
  - scripts/repin-vectors.json (generated from exact rationals) for the price math;
  - hand-built fake nodes for the check engine: a good deployment must be all PASS, and every
    deliberate defect must turn exactly the expected rows FAIL.
"""
from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("pdc", os.path.join(HERE, "post_deploy_check.py"))
pdc = importlib.util.module_from_spec(spec)
sys.modules["pdc"] = pdc
spec.loader.exec_module(pdc)  # type: ignore[union-attr]


def cast_keccak(data: bytes) -> bytes:
    out = subprocess.run(["cast", "keccak", "0x" + data.hex()], capture_output=True, text=True, check=True).stdout.strip()
    return bytes.fromhex(out[2:])


# ---------------------------------------------------------------------------------------------- keccak
class KeccakTests(unittest.TestCase):
    def test_known_prefixes(self) -> None:
        self.assertEqual(pdc.keccak256(b"").hex()[:8], "c5d24601")  # empty input
        self.assertEqual(pdc.keccak256(b"transfer(address,uint256)").hex()[:8], "a9059cbb")  # ERC-20 selector

    def test_not_nist_sha3(self) -> None:
        import hashlib

        self.assertNotEqual(pdc.keccak256(b"abc"), hashlib.sha3_256(b"abc").digest())

    def test_against_cast_across_block_boundaries(self) -> None:
        for n in (0, 1, 31, 32, 135, 136, 137, 271, 272, 273, 1000):
            data = bytes((i * 7 + 3) % 256 for i in range(n))
            self.assertEqual(pdc.keccak256(data), cast_keccak(data), "length %d" % n)


# ------------------------------------------------------------------------------------- poolId and slot
class PoolIdTests(unittest.TestCase):
    C0 = "0x1111111111111111111111111111111111111111"
    C1 = "0x2222222222222222222222222222222222222222"
    HK = "0x00000000000000000000000000000000000000a0"

    def test_pool_id_matches_cast_abi_encode(self) -> None:
        enc = subprocess.run(
            ["cast", "abi-encode", "f(address,address,uint24,int24,address)", self.C0, self.C1, "8388608", "60", self.HK],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        want = cast_keccak(bytes.fromhex(enc[2:]))
        self.assertEqual(pdc.pool_id(self.C0, self.C1, 0x800000, 60, self.HK), want)

    def test_negative_tick_spacing_is_sign_extended(self) -> None:
        enc = subprocess.run(
            ["cast", "abi-encode", "f(address,address,uint24,int24,address)", self.C0, self.C1, "3000", "-10", self.HK],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        self.assertEqual(pdc.pool_id(self.C0, self.C1, 3000, -10, self.HK), cast_keccak(bytes.fromhex(enc[2:])))

    def test_slot_is_keccak_of_id_then_slot_six(self) -> None:
        pid = pdc.pool_id(self.C0, self.C1, 0x800000, 60, self.HK)
        want = int.from_bytes(cast_keccak(pid + (6).to_bytes(32, "big")), "big")
        self.assertEqual(pdc.pool_state_slot(pid), want)


# -------------------------------------------------------------------------------------------- price math
class PriceMathTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        with open(os.path.join(HERE, "repin-vectors.json"), encoding="utf-8") as f:
            cls.vectors = json.load(f)["vectors"]

    def test_round_trip_against_independent_vectors(self) -> None:
        self.assertEqual(len(self.vectors), 21)
        for v in self.vectors:
            domain, p = pdc.canonical_price18(int(v["sqrtPriceX96"]), v["wethIsCurrency0"], int(v["wethDecimals"]), int(v["quoteDecimals"]))
            want = int(v["price18"])
            if v["label"].startswith(("price 1 wei", "price near 2^192-1")):
                self.assertIn(domain, ("below", "above"), v["label"])  # domain edges saturate
                continue
            self.assertEqual(domain, "inside", v["label"])
            if v["exact"]:
                self.assertEqual(p, want, v["label"])
            else:  # the target sqrt is a floor: the price read back is within 1e-9 relative
                self.assertLess(abs(p - want) * 10**9, want, v["label"])

    def test_orientation_swaps_the_direction(self) -> None:
        s = 2**96  # raw price 1: both orientations read the same number
        self.assertEqual(pdc.canonical_price18(s, True, 18, 18), ("inside", 10**18))
        self.assertEqual(pdc.canonical_price18(s, False, 18, 18), ("inside", 10**18))
        self.assertEqual(pdc.canonical_price18(s, True, 18, 6), ("inside", 10**30))
        self.assertEqual(pdc.canonical_price18(s, False, 18, 6), ("inside", 10**30))
        # raw price 4 (sqrt = 2 * 2^96): WETH=currency0 multiplies, WETH=currency1 divides
        s4 = 2 * 2**96
        self.assertEqual(pdc.canonical_price18(s4, True, 18, 6), ("inside", 4 * 10**30))
        self.assertEqual(pdc.canonical_price18(s4, False, 18, 6), ("inside", 10**30 // 4))

    def test_domain_limits(self) -> None:
        self.assertEqual(pdc.canonical_price18(pdc.MIN_SQRT_PRICE - 1, True, 18, 6)[0], "below")
        self.assertEqual(pdc.canonical_price18(pdc.MIN_SQRT_PRICE - 1, False, 18, 6)[0], "above")
        self.assertEqual(pdc.canonical_price18(pdc.MAX_SQRT_PRICE_IN_DOMAIN + 1, True, 18, 6)[0], "above")
        self.assertEqual(pdc.canonical_price18(pdc.MAX_SQRT_PRICE_IN_DOMAIN + 1, False, 18, 6)[0], "below")

    def test_deviation_rounds_up_and_boundary_is_exact(self) -> None:
        o = 1658179082360000000000
        self.assertEqual(pdc.deviation_bps(o, o), 0)
        self.assertEqual(pdc.deviation_bps(o + o * 200 // 10_000, o), 200)  # exactly M
        self.assertEqual(pdc.deviation_bps(o + o * 200 // 10_000 + 1, o), 201)  # one wei over -> ceil
        self.assertEqual(pdc.deviation_bps(o - o * 200 // 10_000, o), 200)  # below, symmetric
        self.assertEqual(pdc.deviation_bps(o + 1, o), 1)  # any non-zero delta is at least 1 bps
        self.assertEqual(pdc.deviation_bps(o * 2, o), 10_000)

    def test_deviation_rejects_values_outside_the_domain(self) -> None:
        for bad in ((0, 5), (5, 0), (pdc.P_MAX + 1, 5), (5, pdc.P_MAX + 1)):
            with self.assertRaises(ValueError):
                pdc.deviation_bps(*bad)


# -------------------------------------------------------------------------------- immutables and masking
class MaskTests(unittest.TestCase):
    def test_zeroes_only_the_listed_ranges(self) -> None:
        code = bytes([1] * 20)
        out = pdc.mask_immutables(code, [(2, 4), (10, 2)])
        self.assertEqual(out, bytes([1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0] + [1] * 8))
        self.assertEqual(len(out), len(code))

    def test_value_change_inside_a_range_is_invisible_but_outside_is_not(self) -> None:
        a = bytes([7] * 16)
        b = bytearray(a)
        b[4:8] = b"\xaa\xbb\xcc\xdd"
        self.assertEqual(pdc.mask_immutables(a, [(4, 4)]), pdc.mask_immutables(bytes(b), [(4, 4)]))
        b[9] ^= 1
        self.assertNotEqual(pdc.mask_immutables(a, [(4, 4)]), pdc.mask_immutables(bytes(b), [(4, 4)]))

    def test_out_of_range_is_an_error(self) -> None:
        for refs in ([(10, 8)], [(-1, 2)], [(0, 0)]):
            with self.assertRaises(ValueError):
                pdc.mask_immutables(bytes(16), refs)

    def test_artifact_loader(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "a.json")
            with open(p, "w", encoding="utf-8") as f:
                json.dump({"deployedBytecode": {"object": "0x" + "11" * 8, "immutableReferences": {"1": [{"start": 2, "length": 4}]}}}, f)
            code, refs = pdc.load_artifact(p)
            self.assertEqual((len(code), refs), (8, [(2, 4)]))


# ----------------------------------------------------------------------------------- reference documents
class DocTests(unittest.TestCase):
    def test_real_sources_document(self) -> None:
        with open(os.path.join(pdc.REPO, "docs/deploy/sepolia-sources.md"), encoding="utf-8") as f:
            s = pdc.parse_sources(f.read())
        self.assertEqual(sorted(s), sorted(pdc.SOURCE_LABELS))
        self.assertEqual(len({a.lower() for a in s.values()}), 5)

    def test_sources_agree_with_the_shell_helper(self) -> None:
        out = subprocess.run(
            ["bash", "-c", ". script/sepolia/addresses_env.sh >/dev/null && echo $LS_CHAINLINK_ETH_USD $LS_POOL_MANAGER $LS_POSITION_MANAGER $LS_PERMIT2"],
            cwd=pdc.REPO, capture_output=True, text=True, check=True,
        ).stdout.split()
        with open(os.path.join(pdc.REPO, "docs/deploy/sepolia-sources.md"), encoding="utf-8") as f:
            s = pdc.parse_sources(f.read())
        self.assertEqual([x.lower() for x in out], [s[k].lower() for k in ("feed", "poolManager", "positionManager", "permit2")])

    def test_real_freeze_document(self) -> None:
        with open(os.path.join(pdc.REPO, "docs/deploy/freeze-manifest.md"), encoding="utf-8") as f:
            fz = pdc.parse_freeze(f.read())
        self.assertEqual(fz["LiqSentryHook"]["runtimeLen"], 4707)
        self.assertEqual(fz["ChainlinkOracleAdapter"]["runtimeLen"], 1187)
        for v in fz.values():
            self.assertEqual(len(v["runtimeSha"]), 64)

    def test_local_artifacts_match_the_freeze_digests(self) -> None:
        out = os.path.join(pdc.REPO, "out")
        if not os.path.isdir(out):
            self.skipTest("out/ not built (run script/ci/staged_build.sh)")
        with open(os.path.join(pdc.REPO, "docs/deploy/freeze-manifest.md"), encoding="utf-8") as f:
            fz = pdc.parse_freeze(f.read())
        for name, rel in pdc.ARTIFACTS.items():
            code, refs = pdc.load_artifact(os.path.join(out, rel))
            masked = pdc.mask_immutables(code, refs)
            self.assertEqual((len(masked), pdc.sha256_hex(masked)), (fz[name]["runtimeLen"], fz[name]["runtimeSha"]), name)

    def test_malformed_documents_are_refused(self) -> None:
        with self.assertRaises(pdc.DocError):
            pdc.parse_sources("| Proxy | `0x" + "1" * 40 + "` |\n")  # four labels missing
        row = "| Proxy | `0x" + "1" * 40 + "` |\n"
        with self.assertRaises(pdc.DocError):
            pdc.parse_sources(row * 2)  # ambiguous label
        with self.assertRaises(pdc.DocError):
            pdc.parse_freeze("| `LiqSentryHook` | 1 | `abc` | 2 | `def` |\n")  # not 64 hex


# ------------------------------------------------------------------------------------------ fake node
A = {  # fixed fake addresses (no relation to any real deployment)
    "feed": "0x00000000000000000000000000000000000f0001",
    "pm": "0x00000000000000000000000000000000000f0002",
    "posm": "0x00000000000000000000000000000000000f0003",
    "ur": "0x00000000000000000000000000000000000f0004",
    "p2": "0x00000000000000000000000000000000000f0005",
    "weth": "0x00000000000000000000000000000000000c0001",
    "usdc": "0x00000000000000000000000000000000000c0002",
    "adapter": "0x00000000000000000000000000000000000c0003",
    "hook": "0x00000000000000000000000000000000000c0080",  # address & 0x3FFF == 0x0080 (beforeSwap only)
    "owner": "0x00000000000000000000000000000000000a0001",
    "other": "0x00000000000000000000000000000000000a0002",
}
TOKEN_ID = 77
NOW = 1_800_000_000
ORACLE = 1658179082360000000000  # price18 of the fake oracle
HOOK_CODE = bytes(range(1, 101)) + bytes(32) + bytes(range(1, 51))  # 182 bytes, one 32-byte immutable at 100
ADAPTER_CODE = bytes(range(1, 61)) + bytes(32) + bytes(range(1, 41))  # one immutable at 60
HOOK_REFS = [(100, 32)]
ADAPTER_REFS = [(60, 32)]


class FakeRpc:
    """A scriptable node. `calls` maps (address, signature) to a list (a cast --json answer) or an Exception."""

    def __init__(self) -> None:
        self.chain = pdc.SEPOLIA
        self.now = NOW
        self.codes: dict[str, bytes] = {}
        self.calls: dict[tuple[str, str], object] = {}
        self.slots: dict[tuple[str, int], int] = {}
        self.fail_all = False
        self.called: set[tuple[str, str]] = set()  # (address, signature) pairs actually called
        self.storage_reads = 0  # pool slot0/liquidity reads
        self.touched: set[str] = set()  # every address the engine actually read (code, call or storage)
        self.slot0_key: tuple[str, int] = ("", 0)
        self.liq_key: tuple[str, int] = ("", 0)

    def chain_id(self) -> int:
        return self.chain

    def block_number(self) -> int:
        return 1

    def block_timestamp(self) -> int:
        return self.now

    def code(self, addr: str) -> bytes:
        self.touched.add(addr.lower())
        if self.fail_all:
            raise pdc.CastError("node down at http://127.0.0.1:1")
        return self.codes.get(addr.lower(), b"")

    def call(self, addr: str, sig: str, *args: object) -> list:
        self.touched.add(addr.lower())
        self.called.add((addr.lower(), sig))
        if self.fail_all:
            raise pdc.CastError("node down")
        v = self.calls.get((addr.lower(), sig))
        if v is None or isinstance(v, Exception):
            raise pdc.CastError("execution reverted" if v is None else str(v))
        return v  # type: ignore[return-value]

    def storage(self, addr: str, slot: int) -> int:
        self.touched.add(addr.lower())
        self.storage_reads += 1
        return self.slots.get((addr.lower(), slot), 0)

    def set(self, addr: str, sig: str, *vals: object) -> None:
        self.calls[(addr.lower(), sig)] = list(vals)


def sqrt_for_price(p18: int, weth_is0: bool) -> int:
    """Integer sqrt search for a sqrtPriceX96 whose canonical price is p18 (6-decimals quote, 18-decimals WETH)."""
    scale = 10**30
    target = p18 * (1 << 192) // scale if weth_is0 else (1 << 192) * scale // p18
    lo, hi = 1, 1 << 160
    while lo < hi:
        mid = (lo + hi) // 2
        if mid * mid < target:
            lo = mid + 1
        else:
            hi = mid
    return lo


def build(artifacts_dir: str, pool_price18: int = ORACLE, flip: bool = False) -> tuple[FakeRpc, pdc.Context]:
    """A consistent, healthy fake deployment and the matching Context (flip=True swaps the token order)."""
    weth, usdc = (A["usdc"], A["weth"]) if flip else (A["weth"], A["usdc"])
    weth_is0 = int(weth, 16) < int(usdc, 16)
    freeze = {}
    for name, (code, refs) in (("LiqSentryHook", (HOOK_CODE, HOOK_REFS)), ("ChainlinkOracleAdapter", (ADAPTER_CODE, ADAPTER_REFS))):
        masked = pdc.mask_immutables(code, refs)
        freeze[name] = {"runtimeLen": len(masked), "runtimeSha": pdc.sha256_hex(masked)}
        path = os.path.join(artifacts_dir, pdc.ARTIFACTS[name])  # <dir>/X.sol/X.json, as forge lays it out
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"deployedBytecode": {"object": "0x" + code.hex(), "immutableReferences": {"1": [{"start": s, "length": l} for s, l in refs]}}}, f)

    n = FakeRpc()
    for addr in (A["feed"], A["pm"], A["posm"], A["ur"], A["p2"], weth, usdc):
        n.codes[addr.lower()] = b"\x60\x00"
    n.codes[A["hook"].lower()] = HOOK_CODE
    n.codes[A["adapter"].lower()] = ADAPTER_CODE

    n.set(A["feed"], "decimals()(uint8)", 8)
    n.set(A["feed"], "description()(string)", "ETH / USD")
    n.set(A["feed"], "latestRoundData()(uint80,int256,uint256,uint256,uint80)", "1", "165817908236", str(NOW - 100), str(NOW - 100), "1")
    n.set(A["posm"], "poolManager()(address)", A["pm"])
    n.set(A["posm"], "permit2()(address)", A["p2"])
    n.set(weth, "decimals()(uint8)", 18)
    n.set(usdc, "decimals()(uint8)", 6)
    h = A["hook"]
    n.set(h, "maxAge()(uint256)", "7200")
    n.set(h, "maxDeviationBps()(uint256)", "200")
    n.set(h, "oracle()(address)", A["adapter"])
    n.set(h, "poolManager()(address)", A["pm"])
    n.set(h, "weth()(address)", weth)
    n.set(h, "quoteToken()(address)", usdc)
    n.set(h, "tickSpacing()(int24)", 60)
    n.set(h, "wethIsCurrency0()(bool)", weth_is0)
    a = A["adapter"]
    n.set(a, "maxAge()(uint256)", "7200")
    n.set(a, "feed()(address)", A["feed"])
    n.set(a, "expectedDecimals()(uint8)", 8)
    n.set(a, "baseToken()(address)", weth)
    n.set(a, "quoteToken()(address)", usdc)
    n.set(a, "latestPrice18(uint256)(uint256,uint256)", str(ORACLE), str(NOW - 100))

    c0, c1 = sorted((weth, usdc), key=lambda x: int(x, 16))
    pid = pdc.pool_id(c0, c1, pdc.DYNAMIC_FEE_FLAG, 60, h)
    slot = pdc.pool_state_slot(pid)
    n.slot0_key, n.liq_key = (A["pm"].lower(), slot), (A["pm"].lower(), slot + 3)
    n.slots[n.slot0_key] = sqrt_for_price(pool_price18, weth_is0)
    n.slots[n.liq_key] = 10**18
    n.set(A["posm"], "ownerOf(uint256)(address)", A["owner"])
    n.set(A["posm"], "getPoolAndPositionInfo(uint256)((address,address,uint24,int24,address),uint256)", [c0, c1, pdc.DYNAMIC_FEE_FLAG, 60, h], "0")
    n.set(A["posm"], "getPositionLiquidity(uint256)(uint128)", "1000000000000000000")

    manifest = {
        "schema": pdc.SCHEMA,
        "chainId": pdc.SEPOLIA,
        "sender": A["owner"],
        "contracts": {"mockWeth": weth, "mockUsdc": usdc, "adapter": a, "hook": h},
        "pool": {"poolId": "0x" + pid.hex(), "tokenId": TOKEN_ID},
    }
    sources = {"feed": A["feed"], "poolManager": A["pm"], "positionManager": A["posm"], "universalRouter": A["ur"], "permit2": A["p2"]}
    return n, pdc.Context(sources, freeze, artifacts_dir, manifest, None)


def failed(results: list) -> list[str]:
    return [r.id for r in results if not r.ok]


class EngineTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = self._tmp.name

    def run_engine(self, mutate=None, price=ORACLE, flip=False):  # type: ignore[no-untyped-def]
        n, ctx = build(self.dir, price, flip)
        if mutate:
            mutate(n, ctx)
        return pdc.run_checks(n, ctx), n, ctx

    def test_healthy_deployment_is_all_pass(self) -> None:
        res, _, _ = self.run_engine()
        self.assertEqual(failed(res), [])
        self.assertEqual(len(res), 38)
        self.assertEqual(pdc.exit_code(res), 0)
        self.assertEqual(len({r.id for r in res}), 38, "ids are unique")

    def test_both_token_orders(self) -> None:
        for flip in (False, True):
            res, n, _ = self.run_engine(flip=flip)
            self.assertEqual(failed(res), [], "flip=%s" % flip)
            self.assertEqual(n.calls[(A["hook"].lower(), "wethIsCurrency0()(bool)")], [not flip])
            res, _, _ = self.run_engine(price=ORACLE * 110 // 100, flip=flip)
            self.assertEqual(failed(res), ["P03"], "flip=%s" % flip)
            res, _, _ = self.run_engine(price=ORACLE * 90 // 100, flip=flip)
            self.assertEqual(failed(res), ["P03"], "flip=%s" % flip)

    def test_sources_only_has_only_reference_rows(self) -> None:
        n, ctx = build(self.dir)
        ctx.manifest = None
        res = pdc.run_checks(n, ctx)
        self.assertEqual([r.id for r in res], ["N01"] + ["S%02d" % i for i in range(1, 11)])
        self.assertEqual(failed(res), [])

    def test_sources_only_fails_when_the_feed_is_stale(self) -> None:
        n, ctx = build(self.dir)
        ctx.manifest = None
        n.now = NOW - 100 + 7201  # answer age = 7201 s, one second over maxAge
        self.assertEqual(failed(pdc.run_checks(n, ctx)), ["S08"])

    def test_hook_max_age_changed(self) -> None:  # break B1
        res, _, _ = self.run_engine(lambda n, c: n.set(A["hook"], "maxAge()(uint256)", "3600"))
        self.assertEqual(failed(res), ["H03", "A03"])
        self.assertEqual(pdc.exit_code(res), 1)

    def test_adapter_max_age_changed(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.set(A["adapter"], "maxAge()(uint256)", "86400"))
        self.assertEqual(failed(res), ["A02", "A03"])

    def test_wrong_feed(self) -> None:  # break B2 (the oracle then cannot read the feed)
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            n.set(A["adapter"], "feed()(address)", A["p2"])
            n.calls[(A["adapter"].lower(), "latestPrice18(uint256)(uint256,uint256)")] = pdc.CastError("revert")

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["A04", "A07", "P03"])

    def test_pool_price_off_by_ten_percent(self) -> None:  # break B3
        res, _, _ = self.run_engine(price=ORACLE * 110 // 100)
        self.assertEqual(failed(res), ["P03"])
        row = [r for r in res if r.id == "P03"][0]
        self.assertIn("bps", row.actual)

    def test_pool_price_on_the_boundary(self) -> None:
        res, _, _ = self.run_engine(price=ORACLE * 10_199 // 10_000)  # 199 bps
        self.assertEqual(failed(res), [])
        res, _, _ = self.run_engine(price=ORACLE * 10_250 // 10_000)  # 250 bps
        self.assertEqual(failed(res), ["P03"])

    def test_engine_boundary_is_inclusive_at_exactly_m(self) -> None:
        # exactly M (200 bps) passes, one bps more fails; the bps value is pinned because a sqrt price
        # cannot be built that lands on exactly 200 (the unit tests above cover deviation_bps itself)
        for bps, want in ((200, []), (201, ["P03"])):
            with mock.patch.object(pdc, "deviation_bps", return_value=bps):
                res, _, _ = self.run_engine()
            self.assertEqual(failed(res), want, "bps=%d" % bps)

    def test_pool_not_initialised(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            n.slots.clear()

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["P02", "P03", "P04"])

    def test_zero_liquidity(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.slots.__setitem__(n.liq_key, 0))
        self.assertEqual(failed(res), ["P04"])

    def test_bytecode_changed_outside_the_immutables(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            b = bytearray(HOOK_CODE)
            b[5] ^= 0xFF
            n.codes[A["hook"].lower()] = bytes(b)

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["H02"])

    def test_immutable_value_change_is_invisible_to_the_digest(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            b = bytearray(HOOK_CODE)
            b[100:132] = (3600).to_bytes(32, "big")
            n.codes[A["hook"].lower()] = bytes(b)

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), [], "masked digest is the same; the VALUE is checked through the getter")

    def test_wrong_length_code_fails(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.codes.__setitem__(A["adapter"].lower(), ADAPTER_CODE + b"\x00"))
        self.assertEqual(failed(res), ["A01"])

    def test_stale_local_artifact_fails_b01_only(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            real = c.freeze["LiqSentryHook"]["runtimeSha"]
            c.freeze["LiqSentryHook"] = dict(c.freeze["LiqSentryHook"], runtimeSha=real[::-1])  # a different digest

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["B01", "H02"])

    def test_hook_address_bits(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            bad = "0x00000000000000000000000000000000000c00c0"
            n.codes[bad] = HOOK_CODE
            c.manifest["contracts"]["hook"] = bad  # type: ignore[index]
            for (a, sig), v in list(n.calls.items()):
                if a == A["hook"].lower():
                    n.calls[(bad, sig)] = v

        res, _, _ = self.run_engine(mut)
        self.assertIn("H01", failed(res))

    def test_wrong_oracle_and_pool_manager_wiring(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.set(A["hook"], "oracle()(address)", A["other"]))
        self.assertEqual(failed(res), ["H05"])
        res, _, _ = self.run_engine(lambda n, c: n.set(A["hook"], "poolManager()(address)", A["other"]))
        self.assertEqual(failed(res), ["H06"])
        res, _, _ = self.run_engine(lambda n, c: n.set(A["posm"], "poolManager()(address)", A["other"]))
        self.assertEqual(failed(res), ["S09"])

    def test_nft_owner_and_expectation(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.set(A["posm"], "ownerOf(uint256)(address)", A["other"]))
        self.assertEqual(failed(res), ["P05"])

        def mut(n: FakeRpc, c: pdc.Context) -> None:
            c.expect_owner = A["other"]

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["P05"])

    def test_nft_of_another_pool(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            sig = "getPoolAndPositionInfo(uint256)((address,address,uint24,int24,address),uint256)"
            k = list(n.calls[(A["posm"].lower(), sig)][0])  # type: ignore[index]
            k[3] = 10
            n.set(A["posm"], sig, k, "0")

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["P06"])

    def test_pool_id_mismatch_with_manifest(self) -> None:
        def mut(n: FakeRpc, c: pdc.Context) -> None:
            real = str(c.manifest["pool"]["poolId"])  # type: ignore[index]
            c.manifest["pool"]["poolId"] = "0x" + real[:1:-1]  # type: ignore[index]  # reversed digits: another id

        res, _, _ = self.run_engine(mut)
        self.assertEqual(failed(res), ["P01"])

    def test_chain_id(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: setattr(n, "chain", 1))
        self.assertEqual(failed(res), ["N01"])
        res, _, _ = self.run_engine(lambda n, c: c.manifest.__setitem__("chainId", 1))  # type: ignore[union-attr]
        self.assertEqual(failed(res), ["N01"])

    def test_token_decimals(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.set(A["usdc"], "decimals()(uint8)", 18))
        self.assertEqual(failed(res), ["C05"])

    def test_missing_code_everywhere_fails_closed(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.codes.clear())
        bad = failed(res)
        for cid in ("S01", "S02", "S03", "S04", "S05", "C01", "C02", "C03", "C04", "H02", "A01"):
            self.assertIn(cid, bad)
        self.assertEqual(pdc.exit_code(res), 1)

    def test_node_failure_is_fail_never_pass_and_never_leaks_a_url(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: setattr(n, "fail_all", True))
        self.assertGreater(len(failed(res)), 20)
        text = pdc.render(res)
        self.assertNotIn("http://", text)
        self.assertIn("RESULT: FAIL", text)

    def test_exit_code_of_empty_results_is_failure(self) -> None:
        self.assertEqual(pdc.exit_code([]), 1)

    def test_render_marks_failures(self) -> None:
        res, _, _ = self.run_engine(lambda n, c: n.set(A["hook"], "maxAge()(uint256)", "3600"))
        text = pdc.render(res)
        self.assertIn("FAILED_IDS=H03,A03", text)
        self.assertIn("RESULT: FAIL (2 of 38 checks failed)", text)
        self.assertRegex(text, r"(?m)^H03 +FAIL ")
        self.assertRegex(text, r"(?m)^H04 +PASS ")

    def test_clean_filters_urls(self) -> None:
        s = pdc.clean("error sending request for url (https://node.invalid/v3/abc123) failed\nsecond line")
        self.assertNotIn("node.invalid", s)
        self.assertNotIn("abc123", s)
        self.assertNotIn("\n", s)


# ----------------------------------------------------------------------------------------------- stages
class StageTests(unittest.TestCase):
    """P7-3b part C: `--stage A|B|C` runs only what that deploy stage has created."""

    IDS_A = ["N01"] + ["S%02d" % i for i in range(1, 11)] + ["C01", "C02", "C03", "C05", "B01", "A01", "A02", "A04", "A05", "A06", "A07"]

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = self._tmp.name

    def run_stage(self, stage, mutate=None, price=ORACLE, strip=True):  # type: ignore[no-untyped-def]
        n, ctx = build(self.dir, price)
        ctx.stage = stage
        if strip and stage in ("A", "B"):  # a stage manifest only holds what that stage deployed
            if stage == "A":
                del ctx.manifest["contracts"]["hook"]
                n.codes.pop(A["hook"].lower())
            del ctx.manifest["pool"]
            n.slots.clear()
        if mutate:
            mutate(n, ctx)
        return pdc.run_checks(n, ctx), n, ctx

    def test_id_sets(self) -> None:
        res, _, _ = self.run_stage("A")
        self.assertEqual([r.id for r in res], self.IDS_A)
        self.assertEqual(len(res), 22)
        self.assertEqual(failed(res), [])
        res, _, _ = self.run_stage("B")
        ids = [r.id for r in res]
        self.assertEqual(len(res), 31)
        self.assertEqual(failed(res), [])
        self.assertEqual(sorted(ids), sorted(self.IDS_A + ["C04", "A03"] + ["H%02d" % i for i in range(1, 8)]))
        self.assertFalse([i for i in ids if i.startswith("P")])
        for stage in ("C", None):
            res, _, _ = self.run_stage(stage, strip=False)
            self.assertEqual(len(res), 38)
            self.assertEqual(failed(res), [])

    def test_stage_c_is_exactly_the_full_check(self) -> None:
        full, _, _ = self.run_stage(None, strip=False)
        c, _, _ = self.run_stage("C", strip=False)
        self.assertEqual([(r.id, r.ok, r.actual) for r in full], [(r.id, r.ok, r.actual) for r in c])

    def test_unknown_stage_is_refused(self) -> None:
        n, ctx = build(self.dir)
        ctx.stage = "D"
        with self.assertRaises(pdc.DocError):
            pdc.run_checks(n, ctx)

    def test_stage_a_does_not_touch_the_hook_or_the_pool(self) -> None:
        _, n, _ = self.run_stage("A")
        self.assertNotIn(A["hook"].lower(), n.touched)
        self.assertEqual(n.storage_reads, 0, "no pool state is read before the pool exists")
        self.assertEqual([c for c in n.called if c[1].startswith(("ownerOf", "getPosition"))], [], "no NFT read before the NFT exists")
        _, n, _ = self.run_stage("B")
        self.assertIn(A["hook"].lower(), n.touched)
        self.assertEqual(n.storage_reads, 0, "stage B still has no pool")

    def test_stage_a_still_catches_a_wrong_adapter(self) -> None:
        res, _, _ = self.run_stage("A", lambda n, c: n.set(A["adapter"], "feed()(address)", A["usdc"]))
        self.assertEqual(failed(res), ["A04"])
        res, _, _ = self.run_stage("A", lambda n, c: n.set(A["adapter"], "maxAge()(uint256)", "3600"))
        self.assertEqual(failed(res), ["A02"])
        res, _, _ = self.run_stage("A", lambda n, c: n.codes.pop(A["adapter"].lower()))
        self.assertIn("C03", failed(res))
        self.assertIn("A01", failed(res))

    def test_stage_b_catches_a_hook_that_disagrees_with_the_adapter(self) -> None:
        res, _, _ = self.run_stage("B", lambda n, c: n.set(A["hook"], "maxAge()(uint256)", "3600"))
        self.assertEqual(failed(res), ["H03", "A03"])
        res, _, _ = self.run_stage("B", lambda n, c: n.set(A["hook"], "oracle()(address)", A["usdc"]))
        self.assertEqual(failed(res), ["H05"])

    def test_stage_c_needs_the_pool(self) -> None:
        res, _, _ = self.run_stage("C", lambda n, c: n.slots.clear(), strip=False)
        self.assertIn("P02", failed(res))
        self.assertIn("P04", failed(res))


# --------------------------------------------------------------------------------------------------- CLI
class CliTests(unittest.TestCase):
    def run_main(self, argv: list[str], env_rpc: str | None = None) -> tuple[int, str, str]:
        import contextlib
        import io

        out, err = io.StringIO(), io.StringIO()
        env = {k: v for k, v in os.environ.items() if k != "LIQSENTRY_SEPOLIA_RPC_URL"}
        if env_rpc is not None:
            env["LIQSENTRY_SEPOLIA_RPC_URL"] = env_rpc
        with mock.patch.dict(os.environ, env, clear=True), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            rc = pdc.main(argv)
        return rc, out.getvalue(), err.getvalue()

    def test_no_mode(self) -> None:
        self.assertEqual(self.run_main([], "http://127.0.0.1:1")[0], 2)

    def test_both_modes(self) -> None:
        self.assertEqual(self.run_main(["--sources-only", "--manifest", "/tmp/x.json"], "http://127.0.0.1:1")[0], 2)

    def test_unknown_option_and_no_key_option(self) -> None:
        for flag in ("--signer", "--password", "--account", "--broadcast", "--keystore", "--secret", "--unlocked"):
            self.assertEqual(self.run_main(["--sources-only", flag, "x"], "http://127.0.0.1:1")[0], 2, flag)

    def test_manifest_inside_the_repo_is_refused(self) -> None:
        self.assertEqual(self.run_main(["--manifest", os.path.join(pdc.REPO, "README.md")], "http://127.0.0.1:1")[0], 2)

    def test_non_loopback_rpc_url_is_refused(self) -> None:
        for url in ("http://10.0.0.5:8545", "https://127.0.0.1:8545", "http://127.0.0.1.evil.test:8545", "http://127.0.0.1"):
            rc, out, err = self.run_main(["--sources-only", "--rpc-url", url])
            self.assertEqual(rc, 2, url)
            self.assertNotIn(url, (out + err).replace("http://127.0.0.1:PORT", ""), "a refused URL is not echoed")

    def test_no_node_is_not_run_exit_three(self) -> None:
        rc, out, _ = self.run_main(["--sources-only"])
        self.assertEqual(rc, 3)
        self.assertIn("NOT RUN", out)

    def test_bad_expect_owner(self) -> None:
        self.assertEqual(self.run_main(["--sources-only", "--expect-owner", "nope"], "http://127.0.0.1:1")[0], 2)

    def test_manifest_problems_exit_four(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            for body in ("not json", json.dumps({"schema": "other/1"}), json.dumps({"schema": pdc.SCHEMA})):
                p = os.path.join(d, "m.json")
                with open(p, "w", encoding="utf-8") as f:
                    f.write(body)
                rc, _, err = self.run_main(["--manifest", p], "http://127.0.0.1:1")
                self.assertEqual(rc, 4, body)
            self.assertEqual(self.run_main(["--manifest", os.path.join(d, "missing.json")], "http://127.0.0.1:1")[0], 4)

    def test_unreachable_node_is_a_failure_exit_one(self) -> None:
        rc, out, err = self.run_main(["--sources-only", "--rpc-url", "http://127.0.0.1:19"])
        self.assertIn(rc, (1, 3))  # 1 = node unreachable; 3 only if `cast` is missing
        self.assertNotIn("http://", out + err)


    def test_stage_needs_a_manifest_and_a_known_value(self) -> None:
        self.assertEqual(self.run_main(["--sources-only", "--stage", "A"], "http://127.0.0.1:1")[0], 2)
        self.assertEqual(self.run_main(["--stage", "A"], "http://127.0.0.1:1")[0], 2)
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "m.json")
            with open(p, "w", encoding="utf-8") as f:
                f.write("{}")
            self.assertEqual(self.run_main(["--manifest", p, "--stage", "D"], "http://127.0.0.1:1")[0], 2)

    def test_stage_manifest_requirements(self) -> None:
        addr = "0x" + "11" * 20
        base = {"schema": pdc.SCHEMA, "chainId": pdc.SEPOLIA, "sender": addr}
        a_only = dict(base, contracts={"mockWeth": addr, "mockUsdc": addr, "adapter": addr})
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "m.json")
            with open(p, "w", encoding="utf-8") as f:
                json.dump(a_only, f)
            # stage A accepts a manifest without hook/pool: it gets past the manifest step (node then unreachable)
            rc, _, _ = self.run_main(["--manifest", p, "--stage", "A", "--rpc-url", "http://127.0.0.1:19"])
            self.assertIn(rc, (1, 3))
            # stage B and the full check refuse it (no hook), exit 4
            self.assertEqual(self.run_main(["--manifest", p, "--stage", "B"], "http://127.0.0.1:19")[0], 4)
            self.assertEqual(self.run_main(["--manifest", p], "http://127.0.0.1:19")[0], 4)


if __name__ == "__main__":
    unittest.main(verbosity=1)
