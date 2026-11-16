#!/usr/bin/env python3
"""P4-01 independent reference for TradeGuard math (Master Spec §6.8 / §8.2 / §8.3).

Written separately from the Solidity libraries: it works on exact rationals
(fractions.Fraction) from the DEFINITIONS, not from the mulDiv formulas in PriceMath.sol:

    raw1/raw0           = (S / 2^96)^2                                    (TickMath.sol:52-55)
    human c1 per c0     = raw1/raw0 * 10^(d0 - d1)
    canonical P         = quote per one WETH = human c1/c0 if WETH is c0, else its inverse
    P18                 = floor(P * 10^18);  domain: MIN_SQRT_PRICE <= S <= 2^128-1, 1 <= P18 <= 2^192-1
    O18                 = answer * 10^(18 - d),  d <= 18,  1 <= O18 <= 2^192-1
    D (bps, rational)   = |P18 - O18| / O18 * 10^4; deviationBps = ceil(D)
    fee pips            = 1000 if D <= 50, 3000 if D <= 200, else 6000
    improving           = (P18 > O18 and swap decreases P) or (P18 < O18 and swap increases P)

Usage:
    python3 -I tradeguard_reference.py           # print the generated Solidity vector file
    python3 -I tradeguard_reference.py --write   # (re)write TradeGuardVectors.sol next to tests
    python3 -I tradeguard_reference.py --check   # exit 1 if the committed file differs
"""
from fractions import Fraction
import math
import os
import sys

MIN_SQRT_PRICE = 4295128739
S_CAP = 2**128 - 1
P_MAX = 2**192 - 1
Q96 = Fraction(2**96)


def canonical_p18(s, weth_is_c0, d_weth, d_quote):
    """Return floor(P*1e18), or None when outside the bounded domain."""
    if s < MIN_SQRT_PRICE or s > S_CAP:
        return None
    raw1_per_raw0 = (Fraction(s) / Q96) ** 2
    d0, d1 = (d_weth, d_quote) if weth_is_c0 else (d_quote, d_weth)
    human1_per0 = raw1_per_raw0 * Fraction(10) ** (d0 - d1)
    p = human1_per0 if weth_is_c0 else 1 / human1_per0
    p18 = math.floor(p * 10**18)
    if p18 < 1 or p18 > P_MAX:
        return None
    return p18


def normalize_oracle(answer, d):
    if d > 18 or answer < 1:
        return None
    o18 = answer * 10 ** (18 - d)
    return o18 if o18 <= P_MAX else None


def deviation(p18, o18):
    return Fraction(abs(p18 - o18) * 10_000, o18)


def ceil_bps(p18, o18):
    return math.ceil(deviation(p18, o18))


def fee_pips(p18, o18):
    d = deviation(p18, o18)
    if d <= 50:
        return 1000
    if d <= 200:
        return 3000
    return 6000


def improving(p18, o18, decreases):
    return (p18 > o18 and decreases) or (p18 < o18 and not decreases)


# ------------------------------------------------------------------ vectors

# (sqrtPriceX96, wethIsC0, wethDecimals, quoteDecimals)
PRICE_CASES = [
    # Spec §8.2.2: S chosen so that normalized P18 == 3000e18 in both orders (18/6).
    (4339505179874779489431522, True, 18, 6),
    (1446501726624926496477173928747177, False, 18, 6),
    # Domain edges.
    (MIN_SQRT_PRICE, True, 18, 6),
    (MIN_SQRT_PRICE, False, 18, 6),
    (MIN_SQRT_PRICE - 1, True, 18, 6),
    (S_CAP, True, 18, 6),
    (S_CAP, False, 18, 6),
    (S_CAP + 1, True, 18, 6),
    (S_CAP + 1, False, 18, 6),
    (2**96, True, 18, 6),
    (2**96, False, 18, 6),
    (2**96, True, 18, 18),
    (2**96, False, 18, 18),
    # Other decimals (fuzz-adjacent fixed points): 6/18 inverted, 8/6, 0/18, 18/0.
    (2**96, True, 6, 18),
    (2**96, False, 6, 18),
    (79228162514264337593543950336 * 3, True, 8, 6),
    (79228162514264337593543950336 // 7, False, 0, 18),
    (123456789012345678901234567890, True, 18, 0),
    (123456789012345678901234567890, False, 18, 0),
    # Arbitrary in-domain prices around the 18/6 fixture.
    (4339505179874779489431522 + 1, True, 18, 6),
    (4339505179874779489431522 - 1, True, 18, 6),
    (1446501726624926496477173928747177 + 1, False, 18, 6),
    (1446501726624926496477173928747177 - 1, False, 18, 6),
    (4560000000000000000000000, True, 18, 6),
    (1400000000000000000000000000000000, False, 18, 6),
    (9876543210987654321098765, True, 18, 6),
    (987654321098765432109876543210987, False, 18, 6),
]

# (answer, decimals)
ORACLE_CASES = [
    (300000000000, 8),           # spec decimal-normalization vector
    (3000 * 10**18, 18),
    (3000, 0),
    (1, 18),
    (1, 0),
    (0, 8),
    (P_MAX, 18),
    (P_MAX + 1, 18),
    (P_MAX // 10**10, 8),
    (P_MAX // 10**10 + 1, 8),
    (5, 19),
]

O = 3000 * 10**18
U = 10**18 // 10**18  # one P18 unit = 1


def bps_price(bps_times_10, above):
    """O * (1 +/- bps/1e4) for bps given in tenths (so 505 == 50.5 bps)."""
    delta = O * bps_times_10 // 100_000
    return O + delta if above else O - delta


DEV_CASES = [(O, O)]
for tenth in (490, 500, 505, 510, 1990, 2000, 2005, 2010, 1000):
    DEV_CASES.append((bps_price(tenth, True), O))
    DEV_CASES.append((bps_price(tenth, False), O))
for edge in (50, 200):
    for above in (True, False):
        p = bps_price(edge * 10, above)
        DEV_CASES.append((p + 1, O))
        DEV_CASES.append((p - 1, O))
DEV_CASES += [
    (1, 1),
    (1, 2),
    (2, 1),
    (P_MAX, 1),
    (1, P_MAX),
    (P_MAX, P_MAX),
    (P_MAX - 1, P_MAX),
    (3300 * 10**18, O),
    (2700 * 10**18, O),
    (3015150000000000000000, O),  # spec fractional fee boundary: 50.5 bps
]


def sol_bool(b):
    return "true" if b else "false"


def generate():
    out = []
    w = out.append
    w("// SPDX-License-Identifier: MIT")
    w("// GENERATED by test/tradeguard/reference/tradeguard_reference.py -- DO NOT EDIT BY HAND.")
    w("// Independent exact-rational (fractions.Fraction) reference for P4-01 TradeGuard math.")
    w("pragma solidity 0.8.26;")
    w("")
    w("// forgefmt: disable-start")
    w("library TradeGuardVectors {")
    w("    struct PriceCase {")
    w("        uint160 sqrtPriceX96;")
    w("        bool wethIsCurrency0;")
    w("        uint8 wethDecimals;")
    w("        uint8 quoteDecimals;")
    w("        bool ok;")
    w("        uint256 p18;")
    w("    }")
    w("")
    w("    struct OracleCase {")
    w("        uint256 answer;")
    w("        uint8 decimals;")
    w("        bool ok;")
    w("        uint256 o18;")
    w("    }")
    w("")
    w("    struct DevCase {")
    w("        uint256 p18;")
    w("        uint256 o18;")
    w("        uint256 ceilBps;")
    w("        uint24 feePips;")
    w("        bool within50;")
    w("        bool within200;")
    w("        bool improvingIfDecreases;")
    w("        bool improvingIfIncreases;")
    w("    }")
    w("")
    w("    function priceCases() internal pure returns (PriceCase[] memory c) {")
    w(f"        c = new PriceCase[]({len(PRICE_CASES)});")
    for i, (s, c0, dw, dq) in enumerate(PRICE_CASES):
        if s > 2**160 - 1:
            raise SystemExit("sqrtPrice does not fit uint160")
        p = canonical_p18(s, c0, dw, dq)
        w(
            f"        c[{i}] = PriceCase({s}, {sol_bool(c0)}, {dw}, {dq}, "
            f"{sol_bool(p is not None)}, {p or 0});"
        )
    w("    }")
    w("")
    w("    function oracleCases() internal pure returns (OracleCase[] memory c) {")
    w(f"        c = new OracleCase[]({len(ORACLE_CASES)});")
    for i, (a, d) in enumerate(ORACLE_CASES):
        if d > 255:
            raise SystemExit("decimals overflow")
        o = normalize_oracle(a, d)
        w(f"        c[{i}] = OracleCase({a}, {d}, {sol_bool(o is not None)}, {o or 0});")
    w("    }")
    w("")
    w("    function devCases() internal pure returns (DevCase[] memory c) {")
    w(f"        c = new DevCase[]({len(DEV_CASES)});")
    for i, (p, o) in enumerate(DEV_CASES):
        d = deviation(p, o)
        w(
            f"        c[{i}] = DevCase({p}, {o}, {ceil_bps(p, o)}, {fee_pips(p, o)}, "
            f"{sol_bool(d <= 50)}, {sol_bool(d <= 200)}, "
            f"{sol_bool(improving(p, o, True))}, {sol_bool(improving(p, o, False))});"
        )
    w("    }")
    w("}")
    w("// forgefmt: disable-end")
    return "\n".join(out) + "\n"


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    target = os.path.join(os.path.dirname(here), "vectors", "TradeGuardVectors.sol")
    text = generate()
    if "--write" in sys.argv:
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w") as f:
            f.write(text)
        print(f"wrote {target}: {len(PRICE_CASES)} price, {len(ORACLE_CASES)} oracle, "
              f"{len(DEV_CASES)} deviation vectors")
    elif "--check" in sys.argv:
        with open(target) as f:
            if f.read() != text:
                print("TRADEGUARD_VECTORS: STALE (regenerate with --write)")
                sys.exit(1)
        print("TRADEGUARD_VECTORS: MATCH")
    else:
        sys.stdout.write(text)


if __name__ == "__main__":
    main()
