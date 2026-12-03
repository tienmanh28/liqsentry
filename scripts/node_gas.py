#!/usr/bin/env python3
"""P7-4 gas fix: take every gas limit of a deploy stage from the REAL node, show it, and STOP before signing if unsafe.

Self-review by the model family that wrote it, NOT an independent review.

Why this exists: the local simulation of `forge script` (revm / Anvil) does not apply the gas rules of the real Sepolia
node. On the real chain the same transactions needed about 3 to 7 times more gas, and the first signed transaction
reverted (gas limit 985,367, needed about 4.7 million). So no number measured locally may be used as a gas limit.

What it does (READ-ONLY: only eth_simulateV1 is sent to the node, nothing is signed or broadcast, no key is read):
  1. reads the list of pending transactions from forge's dry-run record (from, to, calldata, value);
  2. asks the node for ONE eth_simulateV1 with all of them in order, so that a later transaction sees the state left by the
     earlier ones (stage C needs this: approve/mint come before the PositionManager multicall) and gets gasUsed for each;
  3. limit of each transaction = node gasUsed x 1.30 (rounded up). The local forge number is shown for reference only;
  4. prints the PENDING TRANSACTIONS table with the limit, its source, the total and the worst-case cost;
  5. exit code tells the wrapper whether it may go on to the typed confirmation.

Exit codes:  0 ok | 2 bad arguments | 3 no transaction list from forge | 4 stage already complete (nothing to sign)
             14 the node could not be asked / gave an unusable answer | 15 a transaction REVERTS on the node
             16 a transaction needs more than the per-transaction cap (EIP-7825) | 17 worst-case cost above the budget,
             or the gas price is unknown so the cost cannot be bounded.
Every non-zero code means: NOTHING was sent.

The node URL is read from the environment variable LS_NODE_GAS_RPC (never from argv) and is never printed.
Usage (called by script/sepolia/deploy_stage.sh and script/sepolia/repin.sh):
  LS_NODE_GAS_RPC=... python3 -I -B scripts/node_gas.py --record FILE --start-ms N --stage A|B|C|R --sim-log FILE \
      --gas-price WEI --price-cap-gwei N --budget-eth X --out JSON
Stage R is the pool re-pin (script/sepolia/repin.sh, P7-4b): the same mechanism and the same exit codes as a deploy stage.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from decimal import Decimal, InvalidOperation

CAP = 16_777_216            # EIP-7825 per-transaction gas cap (Sepolia node: Osaka/Glamsterdam-class rules)
MARGIN_PCT = 130            # limit = node gasUsed x 1.30, the same headroom forge applies by default
PRICE_FACTOR = 2            # reference price for the cost bound = 2 x the price now (room for a base-fee rise)
NEAR_CAP_PCT = 80           # warn (not stop) when the largest limit is at or above this share of the cap
ENV_RPC = "LS_NODE_GAS_RPC"
SCHEMA = "liqsentry-p7-node-gas/1"
PRIORITY = (15, 16, 17)


class NodeError(Exception):
    """The node could not be asked, or its answer is unusable. The message never contains a URL."""


def scrub(s: object) -> str:
    return re.sub(r"[A-Za-z][A-Za-z0-9+.-]*://\S+", "<url>", str(s))


def limit_from_used(used: int) -> int:
    return -(-used * MARGIN_PCT // 100)


# ------------------------------------------------------------------------------------------------ node access
def rpc(url: str, method: str, params: list, timeout: int = 120):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    req = urllib.request.Request(url, data=body, headers={"content-type": "application/json"})
    try:
        raw = urllib.request.urlopen(req, timeout=timeout).read()
    except urllib.error.HTTPError as exc:
        raise NodeError("%s: HTTP status %s" % (method, exc.code)) from None
    except Exception as exc:  # URLError, timeout, reset ... (the text may carry the URL: scrub it)
        raise NodeError("%s: %s" % (method, scrub(type(exc).__name__ + " " + str(getattr(exc, "reason", "")))) ) from None
    try:
        obj = json.loads(raw)
    except Exception:
        raise NodeError("%s: the answer is not JSON" % method) from None
    if not isinstance(obj, dict):
        raise NodeError("%s: unexpected answer" % method)
    if obj.get("error"):
        e = obj["error"]
        msg = e.get("message") if isinstance(e, dict) else e
        code = e.get("code") if isinstance(e, dict) else "?"
        raise NodeError("%s: the node answered an error (%s): %s" % (method, code, scrub(msg)))
    if "result" not in obj:
        raise NodeError("%s: no result in the answer" % method)
    return obj["result"]


def simulate(url: str, txs: list[dict], cap: int = CAP) -> list[dict]:
    """One eth_simulateV1 for all transactions, in order, state carried from call to call. Returns one dict per call."""
    calls = []
    for t in txs:
        c = {"from": t["from"], "data": t["input"], "gas": hex(cap)}
        if t.get("to"):
            c["to"] = t["to"]
        if int(t.get("value") or "0x0", 16):
            c["value"] = t["value"]
        calls.append(c)
    payload = {"blockStateCalls": [{"blockOverrides": {"gasLimit": hex(len(calls) * cap)}, "calls": calls}], "validation": False}
    res = rpc(url, "eth_simulateV1", [payload, "latest"])
    try:
        got = res[0]["calls"]
        if len(got) != len(txs):
            raise ValueError("count")
        out = []
        for c in got:
            err = c.get("error")
            msg = err.get("message") if isinstance(err, dict) else (err or "")
            out.append({"ok": c["status"] in ("0x1", 1), "used": int(c["gasUsed"], 16), "error": scrub(msg)})
        return out
    except Exception:
        raise NodeError("eth_simulateV1: the answer does not have one result per transaction") from None


# ------------------------------------------------------------------------------------------------ the record
def load_record(path: str, start_ms: int) -> tuple[list[dict], bool]:
    """(transactions, stale). A record older than the start of this run is never used (see deploy_stage.sh)."""
    if not os.path.exists(path):
        return [], False
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    if int(d.get("timestamp", 0)) >= start_ms:
        return d.get("transactions", []), False
    return [], True


def label(stage: str) -> str:
    return "re-pin (stage R)" if stage == "R" else "stage %s" % stage


def short(v: object, n: int = 44) -> str:
    v = str(v)
    return v if len(v) <= n else v[: n - 12] + "…(" + str(len(v)) + " chars)"


def rows_from(txs: list[dict]) -> list[dict]:
    rows = []
    for i, t in enumerate(txs, 1):
        tx = t["transaction"]
        kind = t.get("transactionType") or "?"
        create = kind.startswith("CREATE")
        rows.append({
            "n": i, "kind": kind, "target": t.get("contractAddress") if create else tx.get("to"),
            "name": t.get("contractName") or "",
            "function": t.get("function") or ("constructor" if create else (tx.get("input") or "0x")[:10]),
            "args": t.get("arguments") or [], "value": int(tx.get("value", "0x0"), 16),
            "from": tx.get("from"), "to": tx.get("to"), "input": tx.get("input") or "0x", "value_hex": tx.get("value") or "0x0",
            "local_sim_gas": int(tx.get("gas", "0x0"), 16),
            "node_gas_used": None, "limit": None, "source": None, "ok": None, "error": "",
        })
    return rows


# ------------------------------------------------------------------------------------------------ the plan
def plan(rows: list[dict], sim: list[dict] | None, gas_price: int, budget_wei: int, price_cap_gwei: Decimal) -> dict:
    reasons: list[tuple[int, str]] = []
    if sim is not None:
        for r, s in zip(rows, sim):
            r["node_gas_used"], r["ok"], r["error"], r["source"] = s["used"], s["ok"], s["error"], "node"
            if s["ok"]:
                r["limit"] = limit_from_used(s["used"])
                if r["limit"] > CAP:
                    reasons.append((16, "transaction %d needs a limit of %s (node gasUsed %s x 1.30), above the per-transaction cap %s" % (
                        r["n"], "{:,}".format(r["limit"]), "{:,}".format(s["used"]), "{:,}".format(CAP))))
            elif s["used"] >= CAP or "out of gas" in s["error"].lower():
                reasons.append((16, "transaction %d ran out of gas at the per-transaction cap %s: it needs more than the cap" % (r["n"], "{:,}".format(CAP))))
            else:
                reasons.append((15, "transaction %d REVERTS on the node (%s)" % (r["n"], s["error"] or "no reason given")))
    have_all = sim is not None and all(r["limit"] is not None for r in rows)
    total_limit = sum(r["limit"] for r in rows if r["limit"] is not None)
    total_used = sum(r["node_gas_used"] for r in rows if r["node_gas_used"] is not None)
    ref_price = PRICE_FACTOR * gas_price
    max_cost = total_limit * ref_price
    cap_price_wei = int(price_cap_gwei * Decimal(10) ** 9)
    cost_at_cap = total_limit * cap_price_wei
    if have_all:
        if gas_price <= 0:
            reasons.append((17, "the gas price now is unknown (0): the worst-case cost cannot be bounded"))
        elif max_cost > budget_wei:
            reasons.append((17, "worst-case cost %.9f ETH is above the budget %.9f ETH" % (max_cost / 1e18, budget_wei / 1e18)))
    code = min((c for c, _ in reasons), key=PRIORITY.index) if reasons else 0
    verdict = {0: "ok", 15: "reverts", 16: "above_cap", 17: "over_budget"}[code]
    largest = max((r["limit"] for r in rows if r["limit"] is not None), default=0)
    return {"code": code, "verdict": verdict, "reasons": reasons, "total_limit": total_limit, "total_used": total_used,
            "gas_price_wei": gas_price, "reference_price_wei": ref_price, "max_cost_wei": max_cost,
            "cost_at_price_cap_wei": cost_at_cap, "budget_wei": budget_wei, "largest_limit": largest, "price_cap_gwei": price_cap_gwei}


# ------------------------------------------------------------------------------------------------ output
def render(stage: str, rows: list[dict], p: dict | None, local_sim_total: int | None, asked: bool) -> None:
    print()
    print("PENDING TRANSACTIONS, %s" % label(stage))
    for r in rows:
        print("%2d) %-7s %s %s" % (r["n"], r["kind"], r["target"], ("(" + r["name"] + ")") if r["name"] else ""))
        lim = "{:,}".format(r["limit"]) if r["limit"] is not None else ("UNKNOWN (the node was not asked)" if not asked else "NONE (the node says this transaction fails)")
        print("    function: %s | gas limit: %s | value: %s wei" % (r["function"], lim, r["value"]))
        for a in r["args"]:
            print("      arg: %s" % short(a))
        if r["limit"] is not None:
            print("    gas: source: node (eth_simulateV1, gasUsed %s x 1.30) | local forge simulation, NOT used: %s" % (
                "{:,}".format(r["node_gas_used"]), "{:,}".format(r["local_sim_gas"])))
        elif r["source"] == "node":
            print("    gas: source: node (eth_simulateV1) | node says: %s | local forge simulation, NOT used: %s" % (
                "failed" + (": " + r["error"] if r["error"] else ""), "{:,}".format(r["local_sim_gas"])))
    if not rows:
        print("     (none)")
    print()
    if p is None:
        return
    print("total gas LIMIT (node gasUsed x 1.30; source: node eth_simulateV1): {:,}".format(p["total_limit"]))
    print("gas the node says these transactions use (sum of node gasUsed): {:,}".format(p["total_used"]))
    if local_sim_total:
        print("gas the local forge simulation measured (reference only, NOT used for any limit): {:,}".format(local_sim_total))
    gp = p["gas_price_wei"]
    if gp > 0:
        print("gas price now: %d wei (%.9f gwei) | reference price for the cost bound (2 x now): %d wei" % (gp, gp / 1e9, p["reference_price_wei"]))
        print("max cost at the limits and the reference price: %.9f ETH | budget: %.9f ETH" % (p["max_cost_wei"] / 1e18, p["budget_wei"] / 1e18))
    else:
        print("gas price now: UNKNOWN | budget: %.9f ETH" % (p["budget_wei"] / 1e18))
    print("cost at the GAS_PRICE_CAP_GWEI cap of %s gwei (information only, not a stop condition): %.9f ETH" % (p["price_cap_gwei"], p["cost_at_price_cap_wei"] / 1e18))
    if p["largest_limit"]:
        share = 100.0 * p["largest_limit"] / CAP
        print("largest single limit: {:,} = {:.1f}% of the per-transaction cap {:,}".format(p["largest_limit"], share, CAP))
        if share >= NEAR_CAP_PCT:
            print("WARNING: the largest limit is at or above %d%% of the per-transaction cap" % NEAR_CAP_PCT)
    print("forge asks the node again for each estimate right before it sends (--skip-simulation, x1.30): the limits actually sent should be within a few percent of the ones above.")
    if p["code"] == 0:
        print("node check: OK. The node ran all %d transaction(s) in order and none reverts; every limit is within the cap and the cost within the budget." % len(rows))
    else:
        for _, msg in p["reasons"]:
            print("STOP: %s. NOTHING was sent." % msg)


def write_json(path: str, stage: str, rows: list[dict], p: dict | None, verdict: str) -> None:
    obj = {"schema": SCHEMA, "stage": stage, "verdict": verdict, "cap": CAP, "margin_pct": MARGIN_PCT,
           "txs": [{"n": r["n"], "function": r["function"], "limit": r["limit"], "node_gas_used": r["node_gas_used"], "source": r["source"],
                    "local_sim_gas": r["local_sim_gas"], "ok": r["ok"]} for r in rows]}
    if p is not None:
        obj.update({k: p[k] for k in ("total_limit", "total_used", "gas_price_wei", "reference_price_wei", "max_cost_wei", "cost_at_price_cap_wei", "budget_wei", "largest_limit")})
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=1)


def parse_budget(s: str) -> int:
    try:
        d = Decimal(s)
    except (InvalidOperation, ValueError):
        raise SystemExit(_bad("--budget-eth is not a number"))
    if not d.is_finite() or d <= 0:
        raise SystemExit(_bad("--budget-eth must be a positive number"))
    return int(d * Decimal(10) ** 18)


def _bad(msg: str) -> int:
    print("node_gas.py: %s" % msg, file=sys.stderr)
    return 2


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("--record", required=True)
    ap.add_argument("--start-ms", type=int, required=True)
    ap.add_argument("--stage", required=True, choices=["A", "B", "C", "R"])
    ap.add_argument("--sim-log", required=True)
    ap.add_argument("--gas-price", type=int, required=True)
    ap.add_argument("--price-cap-gwei", required=True)
    ap.add_argument("--budget-eth", required=True)
    ap.add_argument("--out", required=True)
    try:
        a = ap.parse_args(argv)
    except SystemExit as exc:
        return 2 if exc.code not in (0, None) else 0
    budget_wei = parse_budget(a.budget_eth)
    try:
        price_cap = Decimal(a.price_cap_gwei)
    except (InvalidOperation, ValueError):
        return _bad("--price-cap-gwei is not a number")
    log = open(a.sim_log, encoding="utf-8", errors="replace").read() if os.path.exists(a.sim_log) else ""
    done = ("stage %s already complete" % a.stage) in log
    m = re.search(r"gas\(simulation\).* total=(\d+)", log)
    local_total = int(m.group(1)) if m else None

    txs, stale = load_record(a.record, a.start_ms)
    if not txs:
        render(a.stage, [], None, None, False)
        if done:
            print("stage %s is already complete on-chain: nothing to sign" % a.stage)
            return 4
        print("STOPTABLE: no transaction list from forge" + (" (stale dry-run record)" if stale else ""))
        return 3

    rows = rows_from(txs)
    url = os.environ.get(ENV_RPC, "")
    sim = None
    err = ""
    if not url:
        err = "the node cannot be asked: %s is not set" % ENV_RPC
    else:
        try:
            sim = simulate(url, [{"from": r["from"], "to": r["to"], "input": r["input"], "value": r["value_hex"]} for r in rows])
        except NodeError as exc:
            err = "the node cannot be asked, so the gas limits are unknown (%s)" % exc
    if sim is None:
        render(a.stage, rows, None, local_total, asked=bool(url))
        print("STOP: %s. Refusing to sign with a local-simulation gas number. NOTHING was sent." % err)
        write_json(a.out, a.stage, rows, None, "no_node_answer")
        return 14
    p = plan(rows, sim, a.gas_price, budget_wei, price_cap)
    render(a.stage, rows, p, local_total, asked=True)
    write_json(a.out, a.stage, rows, p, p["verdict"])
    return p["code"]


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
