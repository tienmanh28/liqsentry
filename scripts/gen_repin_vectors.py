#!/usr/bin/env python3
"""P7-3b part B (H1a): independent vectors for the re-pin math (scripts/repin-math.ts).

The expected values are derived from the DEFINITIONS with exact rationals (fractions.Fraction),
not from the formulas of repin-math.ts or PriceMath.sol:

    canonical price P   = quote units (human) per ONE whole WETH;  oracle O18 = floor(P * 1e18)
    raw1/raw0           = (S / 2^96)^2                                         (TickMath.sol)
    human c1 per c0     = raw1/raw0 * 10^(d0 - d1)
    WETH = currency0    : P = human c1/c0                          => S^2 = P * 10^(dQ-dW) * 2^192
    WETH = currency1    : P = 1 / (human c1/c0), raw1/raw0 = WETH per quote
                                                                   => S^2 = 2^192 / (P * 10^(dQ-dW))
    target S            = floor(sqrt(S^2)); proven by  S^2 <= x < (S+1)^2  on the exact Fraction x
    target tick         = floor(ln(x) / ln(1.0001)) at 80 digits (decimal), x = S^2 / 2^192 = raw1/raw0

`tickApprox` is only an anchor: repin-math.ts must agree with it, and a knife-edge disagreement
between the 80-digit value and TickMath's own rounding would show up as a failing vector (none do).

Usage:
    python3 -I scripts/gen_repin_vectors.py           # print scripts/repin-vectors.json
    python3 -I scripts/gen_repin_vectors.py --write   # (re)write the file
    python3 -I scripts/gen_repin_vectors.py --check   # exit 1 if the committed file differs
"""
from decimal import Decimal, getcontext
from fractions import Fraction
import json
import math
import os
import sys

getcontext().prec = 80
Q192 = 2**192
MIN_TICK, MAX_TICK = -887272, 887272

# (label, price18, wethDecimals, quoteDecimals). price18 = USD per WETH * 1e18; the real oracle has
# 8 decimals, so a live value is `answer * 10**10`; the extremes below are far outside any real feed.
PRICES = [
    ("price 2500.00", 2500 * 10**18, 18, 6),
    ("price 2345.67890123 (8-decimals shape)", 234567890123 * 10**10, 18, 6),
    ("price 1.00", 10**18, 18, 6),
    ("price 0.01", 10**16, 18, 6),
    ("price 1e6 (1 000 000)", 10**6 * 10**18, 18, 6),
    ("price 123456789.12345678", 12345678912345678 * 10**10, 18, 6),
    ("price 1e-8 (the 8-decimals feed minimum, 1 unit)", 10**10, 18, 6),
    ("price 3100.5 under 18/18 decimals", 31005 * 10**17, 18, 18),
    ("price 2500 under 18/8 decimals", 2500 * 10**18, 18, 8),
    ("price 2500 under 8/6 decimals", 2500 * 10**18, 8, 6),
    ("price 1 wei (O18 = 1, domain floor)", 1, 18, 6),
    ("price near 2^192-1 (domain cap, saturation edge)", 2**192 - 1, 18, 6),
]


def isqrt_proved(x: Fraction) -> int:
    """floor(sqrt(x)) for a positive Fraction, proved by the two inequalities."""
    s = math.isqrt(x.numerator // x.denominator)  # floor(sqrt(floor(x))) == floor(sqrt(x))
    assert Fraction(s * s) <= x < Fraction((s + 1) * (s + 1)), (s, x)
    return s


def tick_approx(s: int) -> int:
    x = Decimal(s * s) / Decimal(Q192)  # exact enough at 80 digits: ratio of two integers
    t = (x.ln() / Decimal("1.0001").ln()).to_integral_value(rounding="ROUND_FLOOR")
    return int(t)


def vector(label, price18, wd, qd, weth_is0):
    p = Fraction(price18, 10**18)  # human quote per WETH
    dec = Fraction(10) ** (qd - wd)
    x = p * dec * Q192 if weth_is0 else Q192 / (p * dec)  # S^2 as an exact rational
    s = isqrt_proved(x)
    return {
        "label": label + (" | WETH=currency0" if weth_is0 else " | WETH=currency1"),
        "price18": str(price18),
        "wethDecimals": wd,
        "quoteDecimals": qd,
        "wethIsCurrency0": weth_is0,
        "sqrtPriceX96": str(s),
        "tickApprox": tick_approx(s),
        "exact": x.denominator == 1 and math.isqrt(x.numerator) ** 2 == x.numerator,
    }


def build():
    out = []
    for label, price18, wd, qd in PRICES:
        for weth_is0 in (True, False):
            out.append(vector(label, price18, wd, qd, weth_is0))
    # A target must lie in (MIN_SQRT_PRICE, 2^128-1]: strictly inside the v4 swap-limit range and
    # inside the hook's S domain (PriceMath). The others are "must throw" cases in the test.
    min_s, s_cap = 4295128739, 2**128 - 1
    ok = [v for v in out if min_s < int(v["sqrtPriceX96"]) <= s_cap]
    bad = [v for v in out if v not in ok]
    for v in bad:
        del v["tickApprox"]  # no usable tick: the target is rejected
    return {
        "schema": "liqsentry-p7-repin-vectors/1",
        "generator": "scripts/gen_repin_vectors.py (exact Fractions, python3 -I)",
        "vectors": ok,
        "mustThrow": bad,
    }


def render() -> str:
    return json.dumps(build(), indent=2) + "\n"


def main() -> int:
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, "repin-vectors.json")
    text = render()
    if "--write" in sys.argv:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print("wrote", path)
        return 0
    if "--check" in sys.argv:
        with open(path, encoding="utf-8") as f:
            same = f.read() == text
        print("repin-vectors.json:", "up to date" if same else "DIFFERS (rerun with --write)")
        return 0 if same else 1
    sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
