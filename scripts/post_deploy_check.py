#!/usr/bin/env python3
"""P7-3b part B (H3): READ-ONLY post-deploy check of the LiqSentry Sepolia deployment.

Self-review by the model family that wrote it, NOT an independent review.

    python3 -I scripts/post_deploy_check.py --manifest FILE                    full check (= stage C)
    python3 -I scripts/post_deploy_check.py --manifest FILE --stage A|B|C      the part that exists after that deploy stage
    python3 -I scripts/post_deploy_check.py --sources-only                      pre-deploy: reference infra only
    options: --expect-owner ADDR   expected owner of the position NFT (default: manifest "sender")
             --rpc-url http://127.0.0.1:PORT   a LOCAL node (real network: LIQSENTRY_SEPOLIA_RPC_URL)

It sends NO transaction and holds NO key: it only runs `cast chain-id|block-number|block|code|call|storage`.
It cannot sign. The RPC URL is read from the environment, handed to cast through the child process
environment only, and never printed (every message passes a URL filter).

STAGES (P7-3b part C). Stage A = mock tokens + adapter (no hook, no pool yet): checks N01, S01-S10, C01-C03,
C05, B01, A01, A02, A04-A07. Stage B adds the hook: C04, H01-H07, A03. Stage C (or no --stage) is the full
set, including the pool and the position NFT. A stage manifest only has to contain what that stage deployed.

Every check is a row PASS/FAIL. Any FAIL, any unreadable value, any exception => exit 1 (fail-closed).
Exit codes: 0 all PASS | 1 at least one FAIL | 2 usage | 3 NOT RUN (no node, no `cast`) | 4 manifest or
reference document problem.

BYTECODE METHOD. The artifact in out/ lists the byte ranges where solc leaves immutables
(`deployedBytecode.immutableReferences`). The on-chain runtime code is taken with `cast code`, those
ranges are set to zero, and the result is compared (length and sha256) with the runtime digest recorded
in docs/deploy/freeze-manifest.md section 4. The local artifact is compared with the same digest
(check B01), so a stale local build cannot produce a false verdict. The immutable VALUES are not part of
that comparison; each one that has a public getter is checked separately (feed, maxAge, decimals, tokens,
PoolManager, oracle ...). Private immutables (derived constants) are covered only through the constructor
arguments they derive from. This is NOT a source-level verification (that is the explorer step of P7-4).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass
from typing import Any, Callable

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SEPOLIA = 11155111
EXPECT_MAX_AGE = 7200
EXPECT_DEV_BPS = 200
EXPECT_FEED_DECIMALS = 8
EXPECT_FEED_DESCRIPTION = "ETH / USD"
EXPECT_SPACING = 60
EXPECT_WETH_DECIMALS = 18
EXPECT_QUOTE_DECIMALS = 6
HOOK_MASK = 0x3FFF
HOOK_BITS = 0x0080  # beforeSwap only
DYNAMIC_FEE_FLAG = 0x800000
POOLS_SLOT = 6  # PoolManager `_pools` (v4-core StateLibrary.POOLS_SLOT)
LIQUIDITY_OFFSET = 3  # v4-core StateLibrary.LIQUIDITY_OFFSET
SCHEMA = "liqsentry-p7-deploy-manifest/1"
_HOOK_CHECKS = {"C04", "H01", "H02", "H03", "H04", "H05", "H06", "H07", "A03"}
_POOL_CHECKS = {"P01", "P02", "P03", "P04", "P05", "P06", "P07"}
# Check ids that do NOT exist yet after a given deploy stage (A: tokens + adapter; B: + hook; C: + pool/NFT).
STAGE_SKIP = {"A": _HOOK_CHECKS | _POOL_CHECKS, "B": _POOL_CHECKS, "C": set()}

Q192 = 1 << 192
P_MAX = Q192 - 1
MIN_SQRT_PRICE = 4295128739
MAX_SQRT_PRICE_IN_DOMAIN = (1 << 128) - 1
BPS = 10_000

# Labels of docs/deploy/sepolia-sources.md; the same rows script/sepolia/addresses_env.sh reads.
SOURCE_LABELS = {
    "feed": "Proxy",
    "poolManager": "PoolManager",
    "positionManager": "PositionManager",
    "universalRouter": "Universal Router 2.1.2",
    "permit2": "Permit2",
}
ARTIFACTS = {
    "LiqSentryHook": "LiqSentryHook.sol/LiqSentryHook.json",
    "ChainlinkOracleAdapter": "ChainlinkOracleAdapter.sol/ChainlinkOracleAdapter.json",
}


class DocError(Exception):
    """A reference document or the manifest does not have the expected shape (exit 4)."""


class CastError(Exception):
    """cast failed (revert, unreachable node, bad output)."""


# ---------------------------------------------------------------------------------------- output safety
_URL = re.compile(r"[a-zA-Z][a-zA-Z0-9+.-]*://[^\s\"']+")


def clean(msg: object, limit: int = 220) -> str:
    """One line, any URL replaced: a node URL must never reach the output."""
    s = _URL.sub("<url-filtered>", str(msg)).replace("\n", " ").strip()
    return s if len(s) <= limit else s[: limit - 3] + "..."


# -------------------------------------------------------------------------------------------- keccak256
_RC = [
    0x0000000000000001, 0x0000000000008082, 0x800000000000808A, 0x8000000080008000,
    0x000000000000808B, 0x0000000080000001, 0x8000000080008081, 0x8000000000008009,
    0x000000000000008A, 0x0000000000000088, 0x0000000080008009, 0x000000008000000A,
    0x000000008000808B, 0x800000000000008B, 0x8000000000008089, 0x8000000000008003,
    0x8000000000008002, 0x8000000000000080, 0x000000000000800A, 0x800000008000000A,
    0x8000000080008081, 0x8000000000008080, 0x0000000080000001, 0x8000000080008008,
]
_ROT = [
    [0, 36, 3, 41, 18],
    [1, 44, 10, 45, 2],
    [62, 6, 43, 15, 61],
    [28, 55, 25, 21, 56],
    [27, 20, 39, 8, 14],
]
_M64 = (1 << 64) - 1


def _rol(x: int, n: int) -> int:
    return ((x << n) | (x >> (64 - n))) & _M64 if n else x


def _permute(a: list[list[int]]) -> list[list[int]]:
    for rc in _RC:
        c = [a[x][0] ^ a[x][1] ^ a[x][2] ^ a[x][3] ^ a[x][4] for x in range(5)]
        d = [c[(x - 1) % 5] ^ _rol(c[(x + 1) % 5], 1) for x in range(5)]
        a = [[a[x][y] ^ d[x] for y in range(5)] for x in range(5)]
        b = [[0] * 5 for _ in range(5)]
        for x in range(5):
            for y in range(5):
                b[y][(2 * x + 3 * y) % 5] = _rol(a[x][y], _ROT[x][y])
        a = [[b[x][y] ^ ((~b[(x + 1) % 5][y]) & b[(x + 2) % 5][y]) for y in range(5)] for x in range(5)]
        a[0][0] ^= rc
    return a


def keccak256(data: bytes) -> bytes:
    """Keccak-256 (the Ethereum one, padding 0x01, NOT NIST sha3). Checked against `cast keccak` in the tests."""
    rate = 136
    padded = bytearray(data) + b"\x01"
    while len(padded) % rate:
        padded.append(0)
    padded[-1] |= 0x80
    a = [[0] * 5 for _ in range(5)]
    for off in range(0, len(padded), rate):
        block = padded[off : off + rate]
        for i in range(rate // 8):
            a[i % 5][i // 5] ^= int.from_bytes(block[8 * i : 8 * i + 8], "little")
        a = _permute(a)
    out = b"".join(a[i % 5][i // 5].to_bytes(8, "little") for i in range(4))
    return out[:32]


def _word(value: int) -> bytes:
    return (value % (1 << 256)).to_bytes(32, "big")


def pool_id(currency0: str, currency1: str, fee: int, spacing: int, hooks: str) -> bytes:
    """keccak256(abi.encode(PoolKey)): five 32-byte words (address, address, uint24, int24, address)."""
    return keccak256(
        _word(int(currency0, 16)) + _word(int(currency1, 16)) + _word(fee) + _word(spacing) + _word(int(hooks, 16))
    )


def pool_state_slot(pid: bytes) -> int:
    """StateLibrary._getPoolStateSlot: keccak256(abi.encodePacked(poolId, POOLS_SLOT))."""
    return int.from_bytes(keccak256(pid + _word(POOLS_SLOT)), "big")


# --------------------------------------------------------------------------------------------- price math
def canonical_price18(sqrt_price: int, weth_is0: bool, weth_dec: int, quote_dec: int) -> tuple[str, int]:
    """PriceMath.canonicalPrice18Saturating: (domain, P18) where P18 = quote units per whole WETH * 1e18."""
    scale = 10 ** (18 + weth_dec - quote_dec)
    if sqrt_price < MIN_SQRT_PRICE:
        return ("below" if weth_is0 else "above", 0)
    if sqrt_price > MAX_SQRT_PRICE_IN_DOMAIN:
        return ("above" if weth_is0 else "below", 0)
    r = sqrt_price * sqrt_price
    p = (r * scale) // Q192 if weth_is0 else (Q192 * scale) // r
    if p == 0:
        return ("below", 0)
    if p > P_MAX:
        return ("above", 0)
    return ("inside", p)


def deviation_bps(p18: int, o18: int) -> int:
    """DeviationMath: ceil(|p - o| * 1e4 / o)."""
    if not (0 < p18 <= P_MAX and 0 < o18 <= P_MAX):
        raise ValueError("price outside the hook domain")
    n = abs(p18 - o18) * BPS
    return n // o18 + (1 if n % o18 else 0)


# ---------------------------------------------------------------------------------- reference documents
def parse_sources(text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, label in SOURCE_LABELS.items():
        pat = re.compile(r"^\|\s*" + re.escape(label) + r"\s*\|\s*`(0x[0-9a-fA-F]{40})`", re.M)
        hits = pat.findall(text)
        if len(hits) != 1:
            raise DocError("sepolia-sources.md: label %r matched %d rows (need exactly 1)" % (label, len(hits)))
        out[key] = hits[0]
    return out


def parse_freeze(text: str) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for name in ARTIFACTS:
        pat = re.compile(
            r"^\|\s*`" + name + r"`\s*\|\s*(\d+)\s*\|\s*`([0-9a-f]{64})`\s*\|\s*(\d+)\s*\|\s*`([0-9a-f]{64})`\s*\|",
            re.M,
        )
        hits = pat.findall(text)
        if len(hits) != 1:
            raise DocError("freeze-manifest.md section 4: %s matched %d rows (need exactly 1)" % (name, len(hits)))
        c_len, c_sha, r_len, r_sha = hits[0]
        out[name] = {"creationLen": int(c_len), "creationSha": c_sha, "runtimeLen": int(r_len), "runtimeSha": r_sha}
    return out


def load_artifact(path: str) -> tuple[bytes, list[tuple[int, int]]]:
    """Runtime bytecode of a forge artifact (immutables are zero there) and its immutable byte ranges."""
    with open(path, encoding="utf-8") as f:
        db = json.load(f)["deployedBytecode"]
    code = bytes.fromhex(db["object"][2:])
    refs = [(r["start"], r["length"]) for v in db.get("immutableReferences", {}).values() for r in v]
    return code, refs


def mask_immutables(code: bytes, refs: list[tuple[int, int]]) -> bytes:
    b = bytearray(code)
    for start, length in refs:
        if start < 0 or length <= 0 or start + length > len(b):
            raise ValueError("immutable range outside the code")
        b[start : start + length] = bytes(length)
    return bytes(b)


def sha256_hex(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


# --------------------------------------------------------------------------------------------- node access
class CastRpc:
    """Read-only node access through `cast`. The URL lives only in the child environment."""

    def __init__(self, url: str) -> None:
        self._env = dict(os.environ, ETH_RPC_URL=url)

    def _run(self, *args: str) -> str:
        try:
            p = subprocess.run(["cast", *args], env=self._env, capture_output=True, text=True, timeout=90)
        except FileNotFoundError as e:
            raise CastError("cast not found") from e
        except subprocess.TimeoutExpired as e:
            raise CastError("cast timed out") from e
        if p.returncode != 0:
            raise CastError(clean(p.stderr or p.stdout or "cast failed"))
        return p.stdout.strip()

    def chain_id(self) -> int:
        return int(self._run("chain-id"))

    def block_number(self) -> int:
        return int(self._run("block-number"))

    def block_timestamp(self) -> int:
        return int(self._run("block", "latest", "--field", "timestamp"))

    def code(self, addr: str) -> bytes:
        out = self._run("code", addr)
        return bytes.fromhex(out[2:]) if out.startswith("0x") else b""

    def call(self, addr: str, sig: str, *args: object) -> list[Any]:
        out = self._run("call", addr, sig, *[str(a) for a in args], "--json")
        val = json.loads(out)
        if not isinstance(val, list):
            raise CastError("unexpected cast output")
        return val

    def storage(self, addr: str, slot: int) -> int:
        return int(self._run("storage", addr, "0x%064x" % slot), 16)


# ------------------------------------------------------------------------------------------ check engine
@dataclass
class Result:
    id: str
    desc: str
    expected: str
    actual: str
    ok: bool


def eq_addr(a: object, b: object) -> bool:
    return str(a).lower() == str(b).lower()


def as_int(v: object) -> int:
    return int(str(v), 0) if isinstance(v, str) else int(v)  # type: ignore[arg-type]


class Runner:
    def __init__(self) -> None:
        self.results: list[Result] = []
        self._memo: dict[str, Any] = {}
        self.skip: set[str] = set()  # check ids that do not exist yet at the requested stage

    def memo(self, key: str, fn: Callable[[], Any]) -> Any:
        if key in self._memo:
            v = self._memo[key]
            if isinstance(v, Exception):
                raise v
            return v
        try:
            v = fn()
        except Exception as e:  # remembered: dependent checks fail with the same reason
            self._memo[key] = e
            raise
        self._memo[key] = v
        return v

    def check(self, cid: str, desc: str, expected: object, fn: Callable[[], tuple[bool, object]]) -> None:
        if cid in self.skip:
            return
        try:
            ok, actual = fn()
        except Exception as e:  # fail-closed: anything unreadable is a FAIL, never a pass
            ok, actual = False, "ERROR: " + clean(e)
        self.results.append(Result(cid, desc, clean(expected, 120), clean(actual, 160), bool(ok)))


@dataclass
class Context:
    sources: dict[str, str]
    freeze: dict[str, dict[str, Any]]
    artifacts_dir: str
    manifest: dict[str, Any] | None
    expect_owner: str | None
    stage: str | None = None  # None = full (same as "C")


def run_checks(rpc: Any, ctx: Context) -> list[Result]:
    r = Runner()
    src = ctx.sources
    m = ctx.manifest
    stage = ctx.stage or "C"
    if stage not in STAGE_SKIP:
        raise DocError("unknown stage " + repr(stage))
    r.skip = set(STAGE_SKIP[stage])

    # ---------------------------------------------------------------------------------- N: network
    def node_chain() -> int:
        return r.memo("chain", rpc.chain_id)

    def n01() -> tuple[bool, object]:
        node = node_chain()
        if m is None:
            return node == SEPOLIA, "node %d" % node
        return node == SEPOLIA and as_int(m["chainId"]) == node, "node %d, manifest %s" % (node, m["chainId"])

    r.check("N01", "chain id (node%s = Sepolia)" % ("" if m is None else " = manifest"), SEPOLIA, n01)

    def now() -> int:
        return r.memo("now", rpc.block_timestamp)

    # ---------------------------------------------------------------------- S: reference infrastructure
    def has_code(addr: str) -> tuple[bool, object]:
        n = len(rpc.code(addr))
        return n > 0, "%d bytes" % n

    for cid, key, label in (
        ("S01", "feed", "Chainlink ETH/USD proxy"),
        ("S02", "poolManager", "PoolManager"),
        ("S03", "positionManager", "PositionManager"),
        ("S04", "universalRouter", "UniversalRouter"),
        ("S05", "permit2", "Permit2"),
    ):
        r.check(cid, "code at " + label + " (sepolia-sources.md)", "> 0 bytes", lambda a=src[key]: has_code(a))

    def s06() -> tuple[bool, object]:
        v = as_int(rpc.call(src["feed"], "decimals()(uint8)")[0])
        return v == EXPECT_FEED_DECIMALS, v

    def s07() -> tuple[bool, object]:
        v = rpc.call(src["feed"], "description()(string)")[0]
        return v == EXPECT_FEED_DESCRIPTION, repr(v)

    def s08() -> tuple[bool, object]:
        rd = rpc.call(src["feed"], "latestRoundData()(uint80,int256,uint256,uint256,uint80)")
        answer, updated = as_int(rd[1]), as_int(rd[3])
        age = now() - updated
        return answer > 0 and 0 <= age <= EXPECT_MAX_AGE, "answer %d, age %d s" % (answer, age)

    def s09() -> tuple[bool, object]:
        v = rpc.call(src["positionManager"], "poolManager()(address)")[0]
        return eq_addr(v, src["poolManager"]), v

    def s10() -> tuple[bool, object]:
        v = rpc.call(src["positionManager"], "permit2()(address)")[0]
        return eq_addr(v, src["permit2"]), v

    r.check("S06", "feed.decimals()", EXPECT_FEED_DECIMALS, s06)
    r.check("S07", "feed.description()", repr(EXPECT_FEED_DESCRIPTION), s07)
    r.check("S08", "feed answer > 0 and fresh (age <= maxAge)", "age <= %d s" % EXPECT_MAX_AGE, s08)
    r.check("S09", "PositionManager.poolManager() == PoolManager", src["poolManager"], s09)
    r.check("S10", "PositionManager.permit2() == Permit2", src["permit2"], s10)

    if m is None:
        return r.results  # --sources-only: nothing deployed yet

    ct = m["contracts"]
    weth, usdc, adapter, hook = ct["mockWeth"], ct["mockUsdc"], ct["adapter"], ct.get("hook")
    pool = m.get("pool", {})  # a stage A/B manifest has no pool yet

    # ------------------------------------------------------------------------- C: deployed contracts
    for cid, label, addr in (
        ("C01", "MockWETH", weth),
        ("C02", "MockUSDC", usdc),
        ("C03", "ChainlinkOracleAdapter", adapter),
        ("C04", "LiqSentryHook", hook),
    ):
        r.check(cid, "code at " + label + " (manifest)", "> 0 bytes", lambda a=addr: has_code(a))

    def c05() -> tuple[bool, object]:
        w = as_int(rpc.call(weth, "decimals()(uint8)")[0])
        q = as_int(rpc.call(usdc, "decimals()(uint8)")[0])
        return (w, q) == (EXPECT_WETH_DECIMALS, EXPECT_QUOTE_DECIMALS), "WETH %d, USDC %d" % (w, q)

    r.check("C05", "mock token decimals", "WETH 18, USDC 6", c05)

    # ---------------------------------------------------------------------------------------- bytecode
    def artifact(name: str) -> tuple[bytes, list[tuple[int, int]]]:
        return r.memo("art:" + name, lambda: load_artifact(os.path.join(ctx.artifacts_dir, ARTIFACTS[name])))

    def b01() -> tuple[bool, object]:
        bad = []
        for name in ARTIFACTS:
            code, refs = artifact(name)
            if sha256_hex(mask_immutables(code, refs)) != ctx.freeze[name]["runtimeSha"] or len(code) != ctx.freeze[name]["runtimeLen"]:
                bad.append(name)
        return not bad, "differs: " + ", ".join(bad) if bad else "both artifacts match"

    r.check("B01", "local artifacts (out/) match the freeze-manifest runtime digests", "both match", b01)

    def code_check(name: str, addr: str) -> Callable[[], tuple[bool, object]]:
        def f() -> tuple[bool, object]:
            _, refs = artifact(name)
            onchain = mask_immutables(rpc.code(addr), refs)
            want = ctx.freeze[name]
            ok = len(onchain) == want["runtimeLen"] and sha256_hex(onchain) == want["runtimeSha"]
            return ok, "%d bytes, sha256 %s" % (len(onchain), sha256_hex(onchain)[:16] + "...")

        return f

    # -------------------------------------------------------------------------------------------- hook
    def h01() -> tuple[bool, object]:
        low = int(hook, 16) & HOOK_MASK
        return low == HOOK_BITS, "0x%04X" % low

    r.check("H01", "hook address & 0x3FFF (beforeSwap only)", "0x%04X" % HOOK_BITS, h01)
    r.check("H02", "hook runtime code (immutables zeroed) == frozen", "freeze-manifest sha256", code_check("LiqSentryHook", hook))

    def hook_int(fn: str) -> int:
        return as_int(rpc.call(hook, fn + "()(uint256)")[0])

    def h03() -> tuple[bool, object]:
        v = r.memo("hookMaxAge", lambda: hook_int("maxAge"))
        return v == EXPECT_MAX_AGE, v

    def h04() -> tuple[bool, object]:
        v = hook_int("maxDeviationBps")
        return v == EXPECT_DEV_BPS, v

    def h05() -> tuple[bool, object]:
        v = rpc.call(hook, "oracle()(address)")[0]
        return eq_addr(v, adapter), v

    def h06() -> tuple[bool, object]:
        v = rpc.call(hook, "poolManager()(address)")[0]
        return eq_addr(v, src["poolManager"]), v

    def h07() -> tuple[bool, object]:
        w = rpc.call(hook, "weth()(address)")[0]
        q = rpc.call(hook, "quoteToken()(address)")[0]
        sp = as_int(rpc.call(hook, "tickSpacing()(int24)")[0])
        w0 = rpc.call(hook, "wethIsCurrency0()(bool)")[0]
        ok = eq_addr(w, weth) and eq_addr(q, usdc) and sp == EXPECT_SPACING and w0 == (int(weth, 16) < int(usdc, 16))
        return ok, "weth %s, quote %s, spacing %d, wethIsCurrency0 %s" % (w, q, sp, w0)

    r.check("H03", "hook.maxAge()", EXPECT_MAX_AGE, h03)
    r.check("H04", "hook.maxDeviationBps() (M)", EXPECT_DEV_BPS, h04)
    r.check("H05", "hook.oracle() == adapter", adapter, h05)
    r.check("H06", "hook.poolManager() == PoolManager", src["poolManager"], h06)
    r.check("H07", "hook tokens, tickSpacing 60, token order", "match manifest", h07)

    # ----------------------------------------------------------------------------------------- adapter
    def adapter_int(fn: str, t: str = "uint256") -> int:
        return as_int(rpc.call(adapter, "%s()(%s)" % (fn, t))[0])

    def a02() -> tuple[bool, object]:
        v = r.memo("adapterMaxAge", lambda: adapter_int("maxAge"))
        return v == EXPECT_MAX_AGE, v

    def a03() -> tuple[bool, object]:
        a = r.memo("adapterMaxAge", lambda: adapter_int("maxAge"))
        h = r.memo("hookMaxAge", lambda: hook_int("maxAge"))
        return a == h, "adapter %d, hook %d" % (a, h)

    def a04() -> tuple[bool, object]:
        v = rpc.call(adapter, "feed()(address)")[0]
        return eq_addr(v, src["feed"]), v

    def a05() -> tuple[bool, object]:
        v = adapter_int("expectedDecimals", "uint8")
        return v == EXPECT_FEED_DECIMALS, v

    def a06() -> tuple[bool, object]:
        b = rpc.call(adapter, "baseToken()(address)")[0]
        q = rpc.call(adapter, "quoteToken()(address)")[0]
        return eq_addr(b, weth) and eq_addr(q, usdc), "base %s, quote %s" % (b, q)

    def oracle_price() -> tuple[int, int]:
        def read() -> tuple[int, int]:
            v = rpc.call(adapter, "latestPrice18(uint256)(uint256,uint256)", EXPECT_MAX_AGE)
            return as_int(v[0]), as_int(v[1])

        return r.memo("oracle", read)

    def a07() -> tuple[bool, object]:
        price, updated = oracle_price()
        return price > 0, "price18 %d, age %d s" % (price, now() - updated)

    r.check("A01", "adapter runtime code (immutables zeroed) == frozen", "freeze-manifest sha256", code_check("ChainlinkOracleAdapter", adapter))
    r.check("A02", "adapter.maxAge()", EXPECT_MAX_AGE, a02)
    r.check("A03", "adapter.maxAge() == hook.maxAge()", "equal", a03)
    r.check("A04", "adapter.feed() == feed in sepolia-sources.md", src["feed"], a04)
    r.check("A05", "adapter.expectedDecimals()", EXPECT_FEED_DECIMALS, a05)
    r.check("A06", "adapter base/quote == mock WETH/USDC", "match manifest", a06)
    r.check("A07", "adapter.latestPrice18(7200) answers (fresh, in range)", "price > 0", a07)

    # ------------------------------------------------------------------------------------------- pool
    pair = (min(weth, usdc, key=lambda a: int(a, 16)), max(weth, usdc, key=lambda a: int(a, 16)))

    def pid() -> bytes:
        return pool_id(pair[0], pair[1], DYNAMIC_FEE_FLAG, EXPECT_SPACING, hook)

    def slot() -> int:
        return pool_state_slot(pid())

    def p01() -> tuple[bool, object]:
        got = "0x" + pid().hex()
        return got == str(pool.get("poolId", "")).lower(), got

    def slot0() -> int:
        return r.memo("slot0", lambda: rpc.storage(src["poolManager"], slot()))

    def p02() -> tuple[bool, object]:
        sqrt = slot0() & ((1 << 160) - 1)
        return sqrt != 0, "sqrtPriceX96 %d" % sqrt

    def p03() -> tuple[bool, object]:
        sqrt = slot0() & ((1 << 160) - 1)
        w0 = int(weth, 16) < int(usdc, 16)
        domain, p18 = canonical_price18(sqrt, w0, EXPECT_WETH_DECIMALS, EXPECT_QUOTE_DECIMALS)
        o18, _ = oracle_price()
        if domain != "inside":
            return False, "pool price outside the hook domain (%s)" % domain
        dev = deviation_bps(p18, o18)
        return dev <= EXPECT_DEV_BPS, "%d bps (pool %d, oracle %d)" % (dev, p18, o18)

    def p04() -> tuple[bool, object]:
        liq = rpc.storage(src["poolManager"], slot() + LIQUIDITY_OFFSET) & ((1 << 128) - 1)
        return liq > 0, "liquidity %d" % liq

    token_id = pool.get("tokenId")
    owner = ctx.expect_owner or m["sender"]

    def p05() -> tuple[bool, object]:
        v = rpc.call(src["positionManager"], "ownerOf(uint256)(address)", token_id)[0]
        return eq_addr(v, owner), v

    def p06() -> tuple[bool, object]:
        res = rpc.call(src["positionManager"], "getPoolAndPositionInfo(uint256)((address,address,uint24,int24,address),uint256)", token_id)
        k = res[0]
        got = "0x" + pool_id(str(k[0]), str(k[1]), as_int(k[2]), as_int(k[3]), str(k[4])).hex()
        return got == "0x" + pid().hex(), got

    def p07() -> tuple[bool, object]:
        liq = as_int(rpc.call(src["positionManager"], "getPositionLiquidity(uint256)(uint128)", token_id)[0])
        return liq > 0, "liquidity %d" % liq

    r.check("P01", "poolId recomputed from the deployed addresses == manifest", str(pool.get("poolId", "")).lower(), p01)
    r.check("P02", "pool initialised (sqrtPriceX96 != 0)", "!= 0", p02)
    r.check("P03", "pool price within M of the oracle (deviation <= %d bps)" % EXPECT_DEV_BPS, "<= %d bps" % EXPECT_DEV_BPS, p03)
    r.check("P04", "pool liquidity > 0", "> 0", p04)
    r.check("P05", "position NFT #%s owner" % token_id, owner, p05)
    r.check("P06", "position NFT belongs to this pool (poolId of its PoolKey)", "0x" + pid().hex() if hook else "n/a", p06)
    r.check("P07", "position liquidity > 0", "> 0", p07)
    return r.results


# ---------------------------------------------------------------------------------------------- output
def render(results: list[Result]) -> str:
    w_id, w_res = 4, 6
    w_desc = min(max(len(x.desc) for x in results), 74)
    lines = ["%-*s %-*s %-*s %s" % (w_id, "ID", w_res, "RESULT", w_desc, "CHECK", "ACTUAL")]
    lines.append("-" * 110)
    for x in results:
        lines.append("%-*s %-*s %-*s %s" % (w_id, x.id, w_res, "PASS" if x.ok else "FAIL", w_desc, x.desc[:w_desc], x.actual))
    failed = [x for x in results if not x.ok]
    if failed:
        lines.append("")
        lines.append("FAIL details (expected vs actual):")
        for x in failed:
            lines.append("  %s %s" % (x.id, x.desc))
            lines.append("      expected: %s" % x.expected)
            lines.append("      actual  : %s" % x.actual)
    lines.append("")
    if failed:
        lines.append("RESULT: FAIL (%d of %d checks failed)" % (len(failed), len(results)))
        lines.append("FAILED_IDS=" + ",".join(x.id for x in failed))
    else:
        lines.append("RESULT: PASS (%d checks)" % len(results))
        lines.append("FAILED_IDS=")
    return "\n".join(lines)


def exit_code(results: list[Result]) -> int:
    return 0 if results and all(x.ok for x in results) else 1


# -------------------------------------------------------------------------------------------------- CLI
def _inside_repo(path: str) -> bool:
    p = os.path.realpath(path)
    return p == REPO or p.startswith(REPO + os.sep)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(add_help=True, allow_abbrev=False, description="read-only post-deploy check (no key, no transaction)")
    ap.add_argument("--manifest", help="deploy manifest JSON kept OUTSIDE the repository")
    ap.add_argument("--sources-only", action="store_true", help="pre-deploy: only the reference infrastructure")
    ap.add_argument("--stage", choices=sorted(STAGE_SKIP), help="check only what deploy stage A, B or C has created (default: full = C)")
    ap.add_argument("--expect-owner", help="expected owner of the position NFT (default: manifest sender)")
    ap.add_argument("--rpc-url", help="a LOCAL node, http://127.0.0.1:PORT (otherwise LIQSENTRY_SEPOLIA_RPC_URL)")
    ap.add_argument("--sources", default=os.path.join(REPO, "docs/deploy/sepolia-sources.md"))
    ap.add_argument("--freeze", default=os.path.join(REPO, "docs/deploy/freeze-manifest.md"))
    ap.add_argument("--artifacts", default=os.path.join(REPO, "out"))
    try:
        a = ap.parse_args(argv)
    except SystemExit as e:
        return 0 if e.code == 0 else 2

    if bool(a.manifest) == bool(a.sources_only):
        print("STOP: give exactly one of --manifest FILE or --sources-only", file=sys.stderr)
        return 2
    if a.stage and not a.manifest:
        print("STOP: --stage needs --manifest FILE", file=sys.stderr)
        return 2
    if a.expect_owner and not re.fullmatch(r"0x[0-9a-fA-F]{40}", a.expect_owner):
        print("STOP: --expect-owner must be an address", file=sys.stderr)
        return 2
    if a.manifest and _inside_repo(a.manifest):
        print("STOP: the manifest must live OUTSIDE the repository", file=sys.stderr)
        return 2

    if a.rpc_url:
        if not re.fullmatch(r"http://(127\.0\.0\.1|localhost):[0-9]{2,5}/?", a.rpc_url):
            print("STOP: --rpc-url accepts only http://127.0.0.1:PORT (real network: LIQSENTRY_SEPOLIA_RPC_URL)", file=sys.stderr)
            return 2
        url = a.rpc_url
    else:
        url = os.environ.get("LIQSENTRY_SEPOLIA_RPC_URL", "")
        if not url:
            print("NOT RUN: no node (pass --rpc-url http://127.0.0.1:PORT or set LIQSENTRY_SEPOLIA_RPC_URL; this is not a pass)")
            return 3

    try:
        with open(a.sources, encoding="utf-8") as f:
            sources = parse_sources(f.read())
        with open(a.freeze, encoding="utf-8") as f:
            freeze = parse_freeze(f.read())
        manifest = None
        if a.manifest:
            with open(a.manifest, encoding="utf-8") as f:
                manifest = json.load(f)
            if manifest.get("schema") != SCHEMA:
                raise DocError("manifest schema is not " + SCHEMA)
            stage = a.stage or "C"
            for k in ("mockWeth", "mockUsdc", "adapter") + (("hook",) if stage in ("B", "C") else ()):
                if not re.fullmatch(r"0x[0-9a-fA-F]{40}", str(manifest["contracts"][k])):
                    raise DocError("manifest contracts.%s is not an address" % k)
            if not re.fullmatch(r"0x[0-9a-fA-F]{40}", str(manifest["sender"])):
                raise DocError("manifest sender is not an address")
            if stage == "C":
                as_int(manifest["pool"]["tokenId"])
            as_int(manifest["chainId"])
    except (DocError, OSError, KeyError, TypeError, ValueError) as e:
        print("STOP: reference document or manifest problem: " + clean(e), file=sys.stderr)
        return 4

    rpc = CastRpc(url)
    try:
        number = rpc.block_number()
    except CastError as e:
        if "cast not found" in str(e):
            print("NOT RUN: cast is not installed (this is not a pass)")
            return 3
        print("STOP: node unreachable: " + clean(e), file=sys.stderr)
        return 1

    print("LiqSentry post-deploy check (READ-ONLY: no key, no transaction) | mode=%s | block %d" % ("sources-only" if a.sources_only else ("stage " + a.stage if a.stage else "full"), number))
    if manifest is not None:
        print("manifest: %s | owner expected: %s" % (os.path.basename(a.manifest), a.expect_owner or manifest["sender"]))
    results = run_checks(rpc, Context(sources, freeze, a.artifacts, manifest, a.expect_owner, a.stage))
    print(render(results))
    return exit_code(results)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
