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
    tier pips           = 1000 if D <= 50, 3000 if D <= 200, else 6000      (ADR-0003 table)
    improving           = (P18 > O18 and swap decreases P) or (P18 < O18 and swap increases P)
    swap fee (F-02)     = 1000 if improving (any deviation, also a saturated out-of-domain spot),
                          else the tier; a worsening swap beyond M is blocked (no fee)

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


def swap_fee_pips(p18, o18, decreases):
    """F-02 (p4-13): a swap whose first wei moves P toward O pays the lowest tier; every other
    allowed swap pays the deviation tier. Equality P18 == O18 is not improving (tier = 1000)."""
    return 1000 if improving(p18, o18, decreases) else fee_pips(p18, o18)


# ------------------------------------------------------------------ TH-025 saturation (p4-09)
# Derived from the DEFINITIONS only (exact rationals), not from PriceMath/DeviationMath code:
#   inside  <=> MIN <= S <= CAP and 1 <= floor(P*1e18) <= P_MAX
#   outside -> side = below/above by comparing the exact P with the exact P of an interior point;
#              the side is "certain" iff EVERY attainable out-of-domain price on that side lies
#              strictly beyond O; then only the swap moving P toward O is allowed (F-02: lowest
#              fee, 1000 pips, like every improving swap).
# Outcome codes: 0 allow, 1 worsening (blocked), 2 side uncertain (fail-closed).
S_EDGE = S_CAP + 1  # = 2^128, the first S beyond the cap


def exact_p(s, weth_is_c0, d_weth, d_quote):
    raw = (Fraction(s) / Q96) ** 2
    d0, d1 = (d_weth, d_quote) if weth_is_c0 else (d_quote, d_weth)
    h = raw * Fraction(10) ** (d0 - d1)
    return h if weth_is_c0 else 1 / h


def domain_side(s, c0, dw, dq):
    """('inside', p18) or ('below'|'above', None)."""
    p18 = canonical_p18(s, c0, dw, dq)
    if p18 is not None:
        return 'inside', p18
    ref = exact_p(2**96, c0, dw, dq)  # interior point for 18/6 (checked in generate())
    return ('below' if exact_p(s, c0, dw, dq) < ref else 'above'), None


def side_certain(side, o18, c0, dw, dq):
    o = Fraction(o18, 10**18)
    if side == 'below':
        # out-of-domain below prices: floor(P*1e18) == 0 (all P < 1e-18) and, when P falls with S
        # (WETH = c1), every S >= 2^128 whose largest price is attained at S = 2^128.
        ok = o >= Fraction(1, 10**18)
        if not c0:
            ok = ok and exact_p(S_EDGE, c0, dw, dq) < o
        return ok
    # above: floor(P*1e18) >= P_MAX+1, and when P rises with S (WETH = c0) every S >= 2^128.
    ok = Fraction(P_MAX + 1, 10**18) > o
    if c0:
        ok = ok and exact_p(S_EDGE, c0, dw, dq) > o
    return ok


def decision(s, c0, dw, dq, o18, decreases, m_bps):
    side, p18 = domain_side(s, c0, dw, dq)
    if side == 'inside':
        within = abs(p18 - o18) * 10_000 <= m_bps * o18
        if not (within or improving(p18, o18, decreases)):
            return side, p18, 1, 0
        return side, p18, 0, swap_fee_pips(p18, o18, decreases)
    if not side_certain(side, o18, c0, dw, dq):
        return side, p18, 2, 0
    toward = (side == 'above') == decreases
    return side, p18, (0 if toward else 1), (1000 if toward else 0)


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


MIN_SQRT_PLUS_1 = MIN_SQRT_PRICE + 1
MAX_SQRT_MINUS_1 = 1461446703485210103287273052203988822378723970342 - 1
EDGE_C0 = 2**64 * 10**30          # exact P(2^128)*1e18 for WETH = c0, 18/6
EDGE_C1_FLOOR = 10**30 // 2**64   # floor of P(2^128)*1e18 for WETH = c1, 18/6
DECISION_S = {
    True: [MIN_SQRT_PLUS_1, 79228162514264337593543950336 // 10**15, S_CAP, S_EDGE,
           MAX_SQRT_MINUS_1, 4339505179874779489431522],
    False: [MIN_SQRT_PLUS_1, S_CAP, S_EDGE, MAX_SQRT_MINUS_1,
            1446501726624926496477173928747177],
}
DECISION_O = {
    True: [O, 1, P_MAX, EDGE_C0 - 1, EDGE_C0, EDGE_C0 + 1],
    False: [O, 1, P_MAX, EDGE_C1_FLOOR, EDGE_C1_FLOOR + 1],
}
DECISION_CASES = [
    (s_, c0_, o_, dec_)
    for c0_ in (True, False) for s_ in DECISION_S[c0_] for o_ in DECISION_O[c0_]
    for dec_ in (True, False)
]
SIDE_CODE = {'below': 0, 'inside': 1, 'above': 2}


# ------------------------------------------------------------------ guard boundary at M (p4-12)
# ADR-0002 §8.2.2: within <=> delta*1e4 <= M*O18 (equality is WITHIN); blocked <=> NOT within AND
# NOT improving. Vectors are built on the ACTUAL hooked fixture pools (WETH 18 / MockUSDC 6, 3000
# MockUSDC per WETH) so the Solidity test can run each one through the live hook. The fixture S is
# re-derived here from its definition, S = floor(sqrt(floor(rawUsdc * 2^192 / rawWeth)))
# (or the inverse ratio when WETH is currency1); the vectors use the nearest S whose P18 makes the
# exact-equality case reachable (equality_sqrt). The Solidity test initializes a fresh hooked pool
# at that S and asserts slot0 == S and pool P18 == the reference P18.
M_FIXTURE = 200


def fixture_sqrt(weth_is_c0, usdc_per_weth=3000):
    a_weth, a_usdc = 10**18, usdc_per_weth * 10**6
    a0, a1 = (a_weth, a_usdc) if weth_is_c0 else (a_usdc, a_weth)
    return math.isqrt(a1 * 2**192 // a0)


def equality_sqrt(weth_is_c0):
    """Smallest S >= the fixture S whose P18 is divisible by 51*49, so that an integer O18 puts the
    pool EXACTLY M = 200 bps away on both sides (delta*1e4 == M*O18):
    above: O = P*1e4/10200 = P*50/51;  below: O = P*1e4/9800 = P*50/49.
    On the fixture S itself no such O exists, so the equality case could not be exercised live."""
    s = fixture_sqrt(weth_is_c0)
    step = 1 if weth_is_c0 else -1  # move S so that P18 grows (WETH = c1: P falls with S)
    p18 = canonical_p18(s, weth_is_c0, 18, 6)
    target = -(-p18 // 2499) * 2499
    if weth_is_c0:  # P18 = floor(S^2 * 1e30 / 2^192): smallest S with P18 >= target
        s = math.isqrt(target * 2**192 // 10**30)
    else:  # P18 = floor(2^192 * 1e30 / S^2): largest S with P18 >= target
        s = math.isqrt(2**192 * 10**30 // target)
    while canonical_p18(s, weth_is_c0, 18, 6) < target:
        s += step
    while canonical_p18(s - step, weth_is_c0, 18, 6) >= target:
        s -= step
    if canonical_p18(s, weth_is_c0, 18, 6) != target:
        raise SystemExit("no S hits the equality target exactly")
    return s


def oracle_for_ceil(p18, k, pool_above):
    """Oracle O18 that puts the pool k bps away with deviation in (k-1, k] (so ceil == k):
    pool above (p > o): smallest o with (p-o)*1e4 <= k*o  ->  o = ceil(p*1e4 / (1e4+k));
    pool below (p < o): largest  o with (o-p)*1e4 <= k*o  ->  o = floor(p*1e4 / (1e4-k))."""
    if pool_above:
        return -(-p18 * 10_000 // (10_000 + k))
    return p18 * 10_000 // (10_000 - k)


def boundary_cases():
    """(S, wethIsC0, p18, o18, decreases, ceilBps, outcome, feePips, label). Level "200" is an
    EXACT equality delta*1e4 == M*O18 (must be allowed both ways), "200+1unit" one O18 unit past."""
    out = []
    for c0 in (True, False):
        s = equality_sqrt(c0)
        p18 = canonical_p18(s, c0, 18, 6)
        for pool_above in (True, False):
            levels = []
            for k in (M_FIXTURE - 1, M_FIXTURE, M_FIXTURE + 1):
                levels.append((f"{k}", oracle_for_ceil(p18, k, pool_above)))
            # One P18 unit past M: deviation in (M, M+1) -> ceil == M+1 but barely outside.
            o_m = oracle_for_ceil(p18, M_FIXTURE, pool_above)
            levels.append((f"{M_FIXTURE}+1unit", o_m - 1 if pool_above else o_m + 1))
            for label, o18 in levels:
                want = M_FIXTURE + 1 if label.endswith("unit") else int(label)
                if ceil_bps(p18, o18) != want or (p18 > o18) != pool_above:
                    raise SystemExit(f"boundary vector {label} does not have ceil == {want}")
                if label == f"{M_FIXTURE}" and deviation(p18, o18) != M_FIXTURE:
                    raise SystemExit("M level is not an exact equality")
                for dec in (True, False):
                    side, p_, outcome, fee = decision(s, c0, 18, 6, o18, dec, M_FIXTURE)
                    if side != 'inside' or p_ != p18:
                        raise SystemExit("boundary vector left the bounded domain")
                    out.append((s, c0, p18, o18, dec, want, outcome, fee,
                                f"{'w0' if c0 else 'w1'} {'above' if pool_above else 'below'} "
                                f"{label} {'sellWETH' if dec else 'buyWETH'}"))
    return out


BOUNDARY_CASES = boundary_cases()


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
    w("        uint24 swapFeeIfDecreases;")
    w("        uint24 swapFeeIfIncreases;")
    w("    }")
    w("")
    w("    struct DecisionCase {")
    w("        uint160 sqrtPriceX96;")
    w("        bool wethIsCurrency0;")
    w("        uint256 o18;")
    w("        bool decreases;")
    w("        uint8 side;")
    w("        uint256 p18;")
    w("        uint8 outcome;")
    w("        uint24 feePips;")
    w("    }")
    w("")
    w("    struct BoundaryCase {")
    w("        uint160 sqrtPriceX96;")
    w("        bool wethIsCurrency0;")
    w("        uint256 p18;")
    w("        uint256 o18;")
    w("        bool decreases;")
    w("        uint256 ceilBps;")
    w("        uint8 outcome;")
    w("        uint24 feePips;")
    w("        string label;")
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
            f"{sol_bool(improving(p, o, True))}, {sol_bool(improving(p, o, False))}, "
            f"{swap_fee_pips(p, o, True)}, {swap_fee_pips(p, o, False)});"
        )
    w("    }")
    w("")
    w("    /// TH-025 saturation decisions, WETH 18 / quote 6, M = 200 bps.")
    w("    function decisionCases() internal pure returns (DecisionCase[] memory c) {")
    w(f"        c = new DecisionCase[]({len(DECISION_CASES)});")
    for c0_ in (True, False):
        if domain_side(2**96, c0_, 18, 6)[0] != 'inside':
            raise SystemExit("reference interior point is not inside the domain")
    for i, (s_, c0_, o_, dec_) in enumerate(DECISION_CASES):
        side, p18, outcome, fee = decision(s_, c0_, 18, 6, o_, dec_, 200)
        sent = p18 if side == 'inside' else (0 if side == 'below' else 2**256 - 1)
        w(
            f"        c[{i}] = DecisionCase({s_}, {sol_bool(c0_)}, {o_}, {sol_bool(dec_)}, "
            f"{SIDE_CODE[side]}, {sent}, {outcome}, {fee});"
        )
    w("    }")
    w("")
    w("    /// p4-12 guard boundary at M = 200 bps on the live fixture pools (ceil 199/200/201 and")
    w("    /// 200 + one P18 unit), both token orders, pool above/below the oracle, both directions.")
    w("    function boundaryCases() internal pure returns (BoundaryCase[] memory c) {")
    w(f"        c = new BoundaryCase[]({len(BOUNDARY_CASES)});")
    for i, (s_, c0_, p_, o_, dec_, k_, out_, fee_, lab_) in enumerate(BOUNDARY_CASES):
        w(
            f"        c[{i}] = BoundaryCase({s_}, {sol_bool(c0_)}, {p_}, {o_}, {sol_bool(dec_)}, "
            f"{k_}, {out_}, {fee_}, \"{lab_}\");"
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
              f"{len(DEV_CASES)} deviation, {len(DECISION_CASES)} decision, "
              f"{len(BOUNDARY_CASES)} boundary vectors")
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
