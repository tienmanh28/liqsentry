#!/usr/bin/env python3
"""Offline tests of scripts/node_gas.py (a loopback MOCK node; no network, no real node, no key).

    python3 -I scripts/node_gas_test.py

Self-review by the model family that wrote it, NOT an independent review.

What these tests prove: the MECHANISM only. They prove that the helper asks the node (eth_simulateV1), takes every gas
limit from the node's answer, and STOPS (non-zero exit, a reason, nothing sent) when the node says a transaction reverts,
needs more than the per-transaction cap, or when the worst-case cost is above the budget or cannot be computed.
They do NOT prove any real gas number: the mock node says whatever the test tells it to say. Real Sepolia gas rules are
only known by asking the real node (read-only) and by the Owner's real run.
"""
from __future__ import annotations

import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
MODULE = os.path.join(HERE, "node_gas.py")
spec = importlib.util.spec_from_file_location("node_gas", MODULE)
ng = importlib.util.module_from_spec(spec)
sys.modules["node_gas"] = ng
spec.loader.exec_module(ng)  # type: ignore[union-attr]

CAP = 16_777_216
SECRET = "SUPERSECRETKEY0123456789"  # stands for an RPC key in the URL path: it must never be printed


def ceil130(n: int) -> int:
    return -(-n * 130 // 100)


def load(path: str):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# ------------------------------------------------------------------------------------------ mock node
class MockNode:
    """A loopback JSON-RPC server. `calls` = what to answer to eth_simulateV1 (None = method not found)."""

    def __init__(self, used=None, statuses=None, error_msgs=None, mode="ok", used_override=None):
        self.requests: list[dict] = []
        self.used = used or []
        self.statuses = statuses or ["0x1"] * len(self.used)
        self.error_msgs = error_msgs or {}
        self.mode = mode  # ok | no_method | http500 | short | garbage
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):  # silence
                pass

            def do_POST(self):  # noqa: N802
                body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))))
                outer.requests.append(body)
                self.send_response(200 if outer.mode != "http500" else 500)
                self.send_header("content-type", "application/json")
                self.end_headers()
                m = body["method"]
                if outer.mode == "http500":
                    self.wfile.write(b'{"error":"boom"}')
                    return
                if m != "eth_simulateV1":
                    self.wfile.write(json.dumps({"jsonrpc": "2.0", "id": body["id"], "result": "0x1"}).encode())
                    return
                if outer.mode == "no_method":
                    self.wfile.write(json.dumps({"jsonrpc": "2.0", "id": body["id"], "error": {"code": -32601, "message": "the method eth_simulateV1 does not exist at http://127.0.0.1:%d%s" % (outer.port, self.path)}}).encode())
                    return
                if outer.mode == "garbage":
                    self.wfile.write(b"<html>not json</html>")
                    return
                calls = []
                for i, u in enumerate(outer.used):
                    c = {"status": outer.statuses[i], "gasUsed": hex(u), "returnData": "0x", "logs": []}
                    if outer.statuses[i] != "0x1":
                        c["error"] = {"code": -32015, "message": outer.error_msgs.get(i, "execution reverted")}
                    calls.append(c)
                if outer.mode == "short":
                    calls = calls[:-1]
                self.wfile.write(json.dumps({"jsonrpc": "2.0", "id": body["id"], "result": [{"number": "0x1", "calls": calls}]}).encode())

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.port = self.srv.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}/{SECRET}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()


def make_record(n=3, ts=2_000_000_000_000, kinds=None, local_gas="0xf0917") -> dict:
    txs = []
    for i in range(n):
        kind = (kinds or ["CREATE2"] * n)[i]
        txs.append({
            "hash": None, "transactionType": kind, "contractName": "MockERC20" if kind.startswith("CREATE") else None,
            "contractAddress": "0x%040x" % (0x1000 + i), "function": None if kind.startswith("CREATE") else "mint(address,uint256)",
            "arguments": ["a", "b"],
            "transaction": {"from": "0x%040x" % 0xAAAA, "to": None if kind == "CREATE" else "0x4e59b44847b379578588920ca78fbf26c0b4956c",
                            "gas": local_gas, "value": "0x0", "input": "0x" + "%02x" % (i + 1) * 8, "nonce": hex(i + 1), "chainId": "0xaa36a7"},
            "additionalContracts": [], "isFixedGasLimit": False,
        })
    return {"transactions": txs, "timestamp": ts, "chain": 11155111}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.nodes: list[MockNode] = []

    def node(self, **kw) -> MockNode:
        n = MockNode(**kw)
        self.nodes.append(n)
        self.addCleanup(n.close)
        return n

    def write(self, name: str, obj) -> str:
        p = os.path.join(self.tmp.name, name)
        with open(p, "w", encoding="utf-8") as f:
            if isinstance(obj, str):
                f.write(obj)
            else:
                json.dump(obj, f)
        return p

    def run_cli(self, node: MockNode | None, record: dict | None, *, gas_price=1_000_000_000, budget="0.03", sim_log="", start_ms=1, extra_env=None, stage="A", url=None):
        rec = self.write("rec.json", record) if record is not None else os.path.join(self.tmp.name, "missing.json")
        sl = self.write("sim.log", sim_log)
        out = os.path.join(self.tmp.name, "node-gas.json")
        env = {k: v for k, v in os.environ.items() if k != "LS_NODE_GAS_RPC"}
        if node is not None:
            env["LS_NODE_GAS_RPC"] = url or node.url
        env.update(extra_env or {})
        args = [sys.executable, "-I", "-B", MODULE, "--record", rec, "--start-ms", str(start_ms), "--stage", stage, "--sim-log", sl,
                "--gas-price", str(gas_price), "--price-cap-gwei", "5", "--budget-eth", budget, "--out", out]
        p = subprocess.run(args, capture_output=True, text=True, env=env, timeout=60)
        return p.returncode, p.stdout + p.stderr, out


# ------------------------------------------------------------------------------------------ the happy path
class HappyPath(Base):
    def test_limits_come_from_the_node_times_1_3_and_the_request_is_right(self):
        used = [4_686_425, 4_555_201, 2_066_478]
        node = self.node(used=used)
        rc, out, jpath = self.run_cli(node, make_record(3))
        self.assertEqual(rc, 0, out)
        got = load(jpath)
        self.assertEqual([r["limit"] for r in got["txs"]], [ceil130(u) for u in used])
        self.assertEqual([r["node_gas_used"] for r in got["txs"]], used)
        self.assertTrue(all(r["source"] == "node" for r in got["txs"]))
        # the local forge number (0xf0917 = 985367) is shown for reference but is NOT a limit
        self.assertTrue(all(r["local_sim_gas"] == 0xF0917 for r in got["txs"]))
        self.assertNotIn(0xF0917, [r["limit"] for r in got["txs"]])
        self.assertIn("gas limit: %s" % "{:,}".format(ceil130(used[0])), out)
        self.assertIn("source: node", out)
        self.assertIn("total gas LIMIT", out)
        self.assertEqual(got["verdict"], "ok")
        # what was asked of the node: ONE eth_simulateV1 with all calls in order, per-call gas = the cap
        sims = [r for r in node.requests if r["method"] == "eth_simulateV1"]
        self.assertEqual(len(sims), 1)
        p = sims[0]["params"]
        calls = p[0]["blockStateCalls"][0]["calls"]
        self.assertEqual(len(calls), 3)
        self.assertEqual([c["gas"] for c in calls], [hex(CAP)] * 3)
        self.assertEqual(calls[0]["from"], "0x%040x" % 0xAAAA)
        self.assertEqual(calls[0]["to"], "0x4e59b44847b379578588920ca78fbf26c0b4956c")
        self.assertEqual(calls[1]["data"], "0x" + "02" * 8)
        self.assertIs(p[0].get("validation"), False)
        self.assertGreaterEqual(int(p[0]["blockStateCalls"][0]["blockOverrides"]["gasLimit"], 16), 3 * CAP)
        self.assertEqual(p[1], "latest")

    def test_create_transaction_has_no_to(self):
        node = self.node(used=[100_000])
        rc, out, _ = self.run_cli(node, make_record(1, kinds=["CREATE"]))
        self.assertEqual(rc, 0, out)
        call = node.requests[-1]["params"][0]["blockStateCalls"][0]["calls"][0]
        self.assertNotIn("to", call)

    def test_cost_numbers(self):
        used = [1_000_000, 2_000_000]
        node = self.node(used=used)
        rc, out, jpath = self.run_cli(node, make_record(2), gas_price=10_000_000_000)  # 10 gwei now
        got = load(jpath)
        total_limit = sum(ceil130(u) for u in used)
        self.assertEqual(got["total_limit"], total_limit)
        self.assertEqual(got["reference_price_wei"], 20_000_000_000)  # 2 x now
        self.assertEqual(got["max_cost_wei"], total_limit * 20_000_000_000)
        self.assertEqual(got["cost_at_price_cap_wei"], total_limit * 5_000_000_000)
        self.assertEqual(rc, 17 if got["max_cost_wei"] > 30_000_000_000_000_000 else 0)

    def test_exact_cap_and_exact_budget_pass(self):
        # limit == cap exactly: gasUsed * 1.3 == 16,777,216 -> used = 12,905,550 -> ceil = 16,777,215 (<= cap) must pass
        used = 12_905_550
        self.assertLessEqual(ceil130(used), CAP)
        node = self.node(used=[used])
        rc, out, _ = self.run_cli(node, make_record(1), gas_price=1, budget="1")
        self.assertEqual(rc, 0, out)
        # cost exactly equal to the budget passes: limit * (2*price) wei == budget wei
        used = 1_000_000
        lim = ceil130(used)
        node2 = self.node(used=[used])
        # budget = lim * 2 wei (price now = 1 wei) expressed in ETH with enough digits
        budget_eth = "%.18f" % (lim * 2 / 1e18)
        rc, out, _ = self.run_cli(node2, make_record(1), gas_price=1, budget=budget_eth)
        self.assertEqual(rc, 0, out)


# ------------------------------------------------------------------------------------------ the STOP branches
class StopBranches(Base):
    def test_revert_on_the_node_stops_with_15(self):
        node = self.node(used=[100_000, 50_000, 100_000], statuses=["0x1", "0x0", "0x1"])
        rc, out, jpath = self.run_cli(node, make_record(3))
        self.assertEqual(rc, 15, out)
        self.assertIn("STOP", out)
        self.assertIn("2", out.split("STOP")[1])  # names tx 2
        self.assertIn("NOTHING was sent", out)
        self.assertEqual(load(jpath)["verdict"], "reverts")
        self.assertIn("PENDING TRANSACTIONS", out)  # the table is still shown so the Owner sees what failed

    def test_limit_above_the_per_tx_cap_stops_with_16(self):
        used = 12_905_552  # *1.3 = 16,777,217 > cap
        self.assertGreater(ceil130(used), CAP)
        node = self.node(used=[100_000, used])
        rc, out, jpath = self.run_cli(node, make_record(2), budget="100")
        self.assertEqual(rc, 16, out)
        self.assertIn("16,777,216", out)
        self.assertEqual(load(jpath)["verdict"], "above_cap")

    def test_out_of_gas_at_the_cap_stops_with_16_not_15(self):
        node = self.node(used=[CAP], statuses=["0x0"], error_msgs={0: "out of gas"})
        rc, out, _ = self.run_cli(node, make_record(1))
        self.assertEqual(rc, 16, out)

    def test_cost_above_the_budget_stops_with_17(self):
        node = self.node(used=[10_000_000])  # limit 13M gas; price 2 gwei now -> ref 4 gwei -> 0.052 ETH > 0.03
        rc, out, jpath = self.run_cli(node, make_record(1), gas_price=2_000_000_000)
        self.assertEqual(rc, 17, out)
        self.assertIn("budget", out)
        self.assertEqual(load(jpath)["verdict"], "over_budget")

    def test_unknown_gas_price_stops_with_17(self):
        node = self.node(used=[100_000])
        rc, out, _ = self.run_cli(node, make_record(1), gas_price=0)
        self.assertEqual(rc, 17, out)
        self.assertIn("gas price", out)

    def test_budget_must_be_a_positive_number(self):
        node = self.node(used=[100_000])
        for bad in ("0", "-1", "abc", ""):
            rc, out, _ = self.run_cli(node, make_record(1), budget=bad)
            self.assertEqual(rc, 2, (bad, out))

    def test_node_without_simulate_stops_with_14(self):
        node = self.node(used=[100_000], mode="no_method")
        rc, out, _ = self.run_cli(node, make_record(1))
        self.assertEqual(rc, 14, out)
        self.assertIn("cannot", out)

    def test_dead_node_stops_with_14(self):
        node = self.node(used=[1])
        url = node.url
        node.close()
        rc, out, _ = self.run_cli(None, make_record(1), extra_env={"LS_NODE_GAS_RPC": url})
        self.assertEqual(rc, 14, out)

    def test_http_error_and_garbage_stop_with_14(self):
        for mode in ("http500", "garbage"):
            node = self.node(used=[1], mode=mode)
            rc, out, _ = self.run_cli(node, make_record(1))
            self.assertEqual(rc, 14, (mode, out))

    def test_wrong_number_of_answers_stops_with_14(self):
        node = self.node(used=[1, 2, 3], mode="short")
        rc, out, _ = self.run_cli(node, make_record(3))
        self.assertEqual(rc, 14, out)

    def test_no_rpc_variable_stops_with_14(self):
        rc, out, _ = self.run_cli(None, make_record(1))
        self.assertEqual(rc, 14, out)
        self.assertIn("LS_NODE_GAS_RPC", out)

    def test_the_rpc_url_is_never_printed(self):
        # every failure path and the ok path: the secret path component of the URL must not appear anywhere
        cases = [dict(used=[100_000]), dict(used=[1], mode="no_method"), dict(used=[1], mode="http500"), dict(used=[1], mode="garbage"),
                 dict(used=[100_000], statuses=["0x0"], error_msgs={0: "reverted, see http://127.0.0.1:1/" + SECRET})]
        for kw in cases:
            node = self.node(**kw)
            rc, out, jpath = self.run_cli(node, make_record(1))
            self.assertNotIn(SECRET, out, kw)
            self.assertNotIn("127.0.0.1:%d" % node.port, out, kw)
            if os.path.exists(jpath):
                self.assertNotIn(SECRET, json.dumps(load(jpath)), kw)
        dead = self.node(used=[1])
        url = dead.url
        dead.close()
        rc, out, _ = self.run_cli(None, make_record(1), extra_env={"LS_NODE_GAS_RPC": url})
        self.assertNotIn(SECRET, out)


# ------------------------------------------------------------------------------------------ no list / finished stage
class NoList(Base):
    def test_finished_stage_exits_4_and_does_not_call_the_node(self):
        node = self.node(used=[1])
        rc, out, _ = self.run_cli(node, make_record(0), sim_log="stage A already complete on-chain")
        self.assertEqual(rc, 4, out)
        self.assertIn("nothing to sign", out)
        self.assertEqual(node.requests, [])

    def test_no_list_and_not_finished_exits_3(self):
        node = self.node(used=[1])
        rc, out, _ = self.run_cli(node, make_record(0))
        self.assertEqual(rc, 3, out)
        self.assertIn("STOPTABLE", out)

    def test_missing_record_exits_3(self):
        node = self.node(used=[1])
        rc, out, _ = self.run_cli(node, None)
        self.assertEqual(rc, 3, out)

    def test_stale_record_exits_3(self):
        node = self.node(used=[100_000])
        rc, out, _ = self.run_cli(node, make_record(1, ts=1000), start_ms=2000)
        self.assertEqual(rc, 3, out)
        self.assertIn("stale", out)
        self.assertEqual(node.requests, [])


# ------------------------------------------------------------------------------------------ stage R (the pool re-pin, P7-4b)
class StageR(Base):
    """script/sepolia/repin.sh uses this helper with --stage R: the same mechanism, the same exit codes as a deploy stage."""

    def rec(self, n=3):
        # the re-pin: CREATE of PoolSwapTest, then calls (mint/approve/swap/approve(0)); the sender is the same for all
        return make_record(n, kinds=["CREATE"] + ["CALL"] * (n - 1))

    def test_stage_r_is_accepted_and_the_limits_come_from_the_node(self):
        used = [3_200_000, 70_000, 95_000, 240_000]
        node = self.node(used=used)
        rc, out, jpath = self.run_cli(node, self.rec(4), stage="R")
        self.assertEqual(rc, 0, out)
        got = load(jpath)
        self.assertEqual(got["stage"], "R")
        self.assertEqual([r["limit"] for r in got["txs"]], [ceil130(u) for u in used])
        self.assertTrue(all(r["source"] == "node" for r in got["txs"]))
        self.assertIn("PENDING TRANSACTIONS, re-pin (stage R)", out)
        self.assertIn("source: node", out)
        self.assertEqual(len([r for r in node.requests if r["method"] == "eth_simulateV1"]), 1)

    def test_stage_r_the_local_forge_limit_is_not_used(self):
        # the incident: the local simulation said 1,486,231 for the PoolSwapTest CREATE, the node needed 7,995,353
        node = self.node(used=[6_150_271, 98_361, 229_911])
        rc, out, jpath = self.run_cli(node, make_record(3, kinds=["CREATE", "CALL", "CALL"], local_gas="0x16af97"), stage="R")
        self.assertEqual(rc, 0, out)
        got = load(jpath)
        self.assertEqual(got["txs"][0]["limit"], ceil130(6_150_271))
        self.assertGreater(got["txs"][0]["limit"], int("0x16af97", 16))
        self.assertNotIn(int("0x16af97", 16), [r["limit"] for r in got["txs"]])

    def test_stage_r_revert_stops_with_15(self):
        node = self.node(used=[3_000_000, 50_000, 90_000], statuses=["0x1", "0x1", "0x0"])
        rc, out, jpath = self.run_cli(node, self.rec(3), stage="R")
        self.assertEqual(rc, 15, out)
        self.assertIn("NOTHING was sent", out)
        self.assertEqual(load(jpath)["verdict"], "reverts")

    def test_stage_r_above_the_cap_stops_with_16(self):
        node = self.node(used=[12_905_552, 60_000])
        rc, out, jpath = self.run_cli(node, self.rec(2), stage="R", budget="100")
        self.assertEqual(rc, 16, out)
        self.assertEqual(load(jpath)["verdict"], "above_cap")

    def test_stage_r_over_budget_stops_with_17(self):
        node = self.node(used=[6_000_000, 60_000])
        rc, out, jpath = self.run_cli(node, self.rec(2), stage="R", gas_price=3_000_000_000)  # ~7.9M gas x 6 gwei = 0.047 ETH > 0.03
        self.assertEqual(rc, 17, out)
        self.assertEqual(load(jpath)["verdict"], "over_budget")

    def test_stage_r_node_that_cannot_be_asked_stops_with_14(self):
        node = self.node(used=[1], mode="no_method")
        rc, out, _ = self.run_cli(node, self.rec(1), stage="R")
        self.assertEqual(rc, 14, out)
        self.assertNotIn("127.0.0.1", out)  # the URL is never printed

    def test_unknown_stage_is_still_refused(self):
        node = self.node(used=[1])
        rc, _, _ = self.run_cli(node, self.rec(1), stage="Z")
        self.assertEqual(rc, 2)


# ------------------------------------------------------------------------------------------ library-level checks
class Library(unittest.TestCase):
    def test_margin_is_a_ceiling(self):
        self.assertEqual(ng.limit_from_used(1), 2)
        self.assertEqual(ng.limit_from_used(100), 130)
        self.assertEqual(ng.limit_from_used(101), 132)  # 131.3 -> 132

    def test_scrub_removes_urls(self):
        s = ng.scrub("fail at http://127.0.0.1:1/%s?x=1 and https://a.b/c" % SECRET)
        self.assertNotIn(SECRET, s)
        self.assertNotIn("http", s)


if __name__ == "__main__":
    # the deterministic order is the file order
    unittest.main(verbosity=1)
