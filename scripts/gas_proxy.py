#!/usr/bin/env python3
"""A LOOPBACK-ONLY JSON-RPC pass-through used by script/sepolia/repin_gas_check.sh (P7-4b). Test tool, not production code.

It sits between the wrapper (repin.sh, forge, cast, node_gas.py) and a LOCAL Anvil fork, forwards every request unchanged and
changes only the few answers that decide the gas a transaction gets, so that the harness can make "the node" say something
different from forge's local simulation and see whether the wrapper follows the node:

  --gas-mult N        eth_estimateGas result and every eth_simulateV1 gasUsed are multiplied by N (default 1)
  --sim-revert K      eth_simulateV1: call number K (1-based) is reported as reverted
  --sim-used K:VALUE  eth_simulateV1: call number K reports gasUsed = VALUE (decimal)
  --sim-error         eth_simulateV1 answers "method not found" (a node that cannot be asked)
  --gas-price WEI     eth_gasPrice answers WEI

eth_simulateV1 is EMULATED here, not forwarded: Anvil 1.7.1 answers it with "eip1559 transaction can't be built due to missing keys:
[to]" for a contract creation (the re-pin starts with `new PoolSwapTest`), so the proxy runs the calls one after the other on the
fork as real transactions from the (node-unlocked) sender, reads each receipt's status and gasUsed, and then reverts the fork with
evm_snapshot/evm_revert. The state is carried from call to call, as in the real eth_simulateV1; the answer has the same shape.
(The real Sepolia node does accept a creation: the G0 measurement of the re-pin asked it.)

Every request is appended to --log as one JSON line {"m": method, "v": answer-summary}; no URL, key or hash is written.
It refuses to start unless both ends are 127.0.0.1. Anvil does NOT reproduce real Sepolia gas rules: what this proves is the
MECHANISM (the limit comes from the node's answer), never a real gas number.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOCAL = re.compile(r"^http://127\.0\.0\.1:[0-9]{2,5}/?$")


def emulate_simulate(forward, body: dict) -> dict:
    """eth_simulateV1 on an Anvil fork: send the calls as real transactions, collect receipts, revert."""
    calls = [c for b in body["params"][0]["blockStateCalls"] for c in b.get("calls", [])]

    def rpc(method: str, params: list) -> dict:
        return forward({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})

    snap = rpc("evm_snapshot", [])["result"]
    out = []
    try:
        for c in calls:
            rpc("anvil_impersonateAccount", [c["from"]])
            tx = {"from": c["from"], "data": c.get("data") or c.get("input") or "0x", "value": c.get("value", "0x0")}
            if c.get("to"):
                tx["to"] = c["to"]
            if c.get("gas"):
                tx["gas"] = c["gas"]
            sent = rpc("eth_sendTransaction", [tx])
            if "error" in sent:
                out.append({"status": "0x0", "gasUsed": "0x0", "returnData": "0x", "logs": [],
                            "error": {"code": -32015, "message": str(sent["error"].get("message", "failed"))}})
                continue
            rc = None
            for _ in range(100):  # Anvil answers eth_sendTransaction with the hash and mines the block a moment later
                rc = rpc("eth_getTransactionReceipt", [sent["result"]]).get("result")
                if rc:
                    break
                time.sleep(0.1)
            if not rc:
                out.append({"status": "0x0", "gasUsed": "0x0", "returnData": "0x", "logs": [],
                            "error": {"code": -32015, "message": "not mined on the fork"}})
                continue
            e = {"status": rc["status"], "gasUsed": rc["gasUsed"], "returnData": "0x", "logs": []}
            if rc["status"] != "0x1":
                oog = c.get("gas") and int(rc["gasUsed"], 16) >= int(c["gas"], 16)
                e["error"] = {"code": -32015, "message": "out of gas" if oog else "execution reverted"}
            out.append(e)
    finally:
        rpc("evm_revert", [snap])
    return {"jsonrpc": "2.0", "id": body.get("id"), "result": [{"number": "0x1", "calls": out}]}


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--listen-port", type=int, required=True)
    ap.add_argument("--upstream", required=True)
    ap.add_argument("--log", required=True)
    ap.add_argument("--gas-mult", type=int, default=1)
    ap.add_argument("--sim-revert", type=int, default=0)
    ap.add_argument("--sim-used", default="")
    ap.add_argument("--sim-error", action="store_true")
    ap.add_argument("--gas-price", type=int, default=0)
    a = ap.parse_args(argv)
    if not LOCAL.match(a.upstream):
        print("gas_proxy: the upstream must be http://127.0.0.1:PORT", file=sys.stderr)
        return 2
    sim_used = {}
    if a.sim_used:
        k, v = a.sim_used.split(":")
        sim_used[int(k)] = int(v)
    sim_lock = threading.Lock()
    logf = open(a.log, "a", encoding="utf-8", buffering=1)

    def forward(body: dict) -> dict:
        req = urllib.request.Request(a.upstream, data=json.dumps(body).encode(), headers={"content-type": "application/json"})
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read())

    def handle(body: dict) -> dict:
        m = body.get("method")
        if m == "eth_simulateV1" and a.sim_error:
            logf.write(json.dumps({"m": m, "v": "error"}) + "\n")
            return {"jsonrpc": "2.0", "id": body.get("id"), "error": {"code": -32601, "message": "the method eth_simulateV1 does not exist"}}
        if m == "eth_simulateV1":
            with sim_lock:
                out = emulate_simulate(forward, body)
        else:
            out = forward(body)
        if m == "eth_gasPrice" and a.gas_price:
            out["result"] = hex(a.gas_price)
        elif m == "eth_estimateGas" and "result" in out:
            raw = int(out["result"], 16)
            out["result"] = hex(raw * a.gas_mult)
            logf.write(json.dumps({"m": m, "v": raw * a.gas_mult}) + "\n")
            return out
        elif m == "eth_simulateV1" and "result" in out:
            used = []
            for blk in out["result"]:
                for i, c in enumerate(blk.get("calls", []), 1):
                    g = int(c["gasUsed"], 16) * a.gas_mult
                    if i in sim_used:
                        g = sim_used[i]
                    c["gasUsed"] = hex(g)
                    if i == a.sim_revert:
                        c["status"] = "0x0"
                        c["error"] = {"code": -32015, "message": "execution reverted"}
                    used.append(g)
            logf.write(json.dumps({"m": m, "v": used}) + "\n")
            return out
        logf.write(json.dumps({"m": m, "v": None}) + "\n")
        return out

    class H(BaseHTTPRequestHandler):
        def log_message(self, *x):  # silence
            pass

        def do_POST(self):  # noqa: N802
            body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))))
            res = [handle(b) for b in body] if isinstance(body, list) else handle(body)
            data = json.dumps(res).encode()
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):  # the client (cast, forge) closed early: nothing to do
                pass

    srv = ThreadingHTTPServer(("127.0.0.1", a.listen_port), H)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
