#!/usr/bin/env python3
"""P2-03 LOCAL Anvil receipt/state verifier and on-chain negative-case driver.

Loopback-only. Talks JSON-RPC to a fresh Anvil node started by p203_run.sh and sends negative-case
transactions with eth_sendTransaction from NODE-UNLOCKED Anvil dev accounts: no private key or
mnemonic is ever read, printed or stored. ABI encoding/keccak come from the pinned `cast` binary
(independent from the Solidity plan builder). Expected swap results come from an exact-integer
single-step reference (same formulas as the P2-01/P2-02 Python golden vectors), evaluated on the
on-chain pre-state of the block before each swap.

Outcome classes kept distinct: MINED_SUCCESS (receipt status 1), MINED_REVERTED (status 0),
SIMULATED_REVERT (eth_call only, nothing broadcast), REJECTED_BEFORE_BROADCAST (local guard).
"""
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHAIN_ID = 31337
FEE = 3000
LIQ = 2 * 10**16
Q96 = 1 << 96
Q128 = 1 << 128
ZERO = "0x" + "00" * 20
GAS = 3_000_000
GOLD_OUT_1_WETH = 2982855620
GOLD_INIT_SQRT = {True: 4339505179874779489431521, False: 1446501726624926496477173928747177}
GOLD_SQRT_AFTER_1_WETH = {True: 4327688871383426420006749, False: 1450451250526262573706212094671426}
RANGE = {True: (-202260, -190260), False: (190200, 202200)}


class Stop(Exception):
    pass


def need(cond, what):
    if not cond:
        raise Stop(what)


# ---------------------------------------------------------------- JSON-RPC / cast

class Node:
    def __init__(self, url):
        host = urllib.parse.urlparse(url).hostname
        need(host in ("127.0.0.1", "localhost"), f"STOP: non-loopback RPC {url}")
        self.url = url

    def rpc(self, method, params=None, allow_error=False):
        body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params or []})
        req = urllib.request.Request(self.url, body.encode(), {"content-type": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            out = json.load(r)
        if "error" in out:
            if allow_error:
                return out["error"]
            raise Stop(f"rpc {method} failed: {out['error']}")
        return out["result"]

    def guard(self):
        chain = int(self.rpc("eth_chainId"), 16)
        client = self.rpc("web3_clientVersion")
        need(chain == CHAIN_ID, f"STOP: chainId {chain} != {CHAIN_ID}")
        need(client.startswith("anvil/"), f"STOP: not an Anvil node ({client})")
        return chain, client


def cast(*args):
    return subprocess.run(["cast", *args], check=True, capture_output=True, text=True).stdout.strip()


_SIG = {}


def selector(sig):
    if sig not in _SIG:
        _SIG[sig] = cast("sig", sig)
    return _SIG[sig]


def keccak(text):
    return cast("keccak", text)


def word(x):
    if isinstance(x, str):
        return x.lower().replace("0x", "").rjust(64, "0")
    return (x % (1 << 256)).to_bytes(32, "big").hex()


def words(hexdata):
    h = hexdata[2:]
    return [int(h[i:i + 64], 16) for i in range(0, len(h), 64)]


def signed(v, bits=256):
    return v - (1 << bits) if v >= 1 << (bits - 1) else v


# ---------------------------------------------------------------- reference (exact integers)

def cdiv(a, b):
    return -(-a // b)


def ref_exact_in(sp, liq, amount, zfo):
    less = amount * (10**6 - FEE) // 10**6
    if zfo:
        sq = cdiv(liq * Q96 * sp, liq * Q96 + less * sp)
        out = liq * (sp - sq) // Q96
    else:
        sq = sp + less * Q96 // liq
        out = liq * Q96 * (sq - sp) // (sq * sp)
    return {"consumed": amount, "out": out, "sqrt": sq, "fee": amount - less}


def ref_exact_out(sp, liq, out, zfo):
    if zfo:
        sq = sp - cdiv(out * Q96, liq)
        amt = cdiv(liq * Q96 * (sp - sq), sp * sq)
    else:
        sq = cdiv(liq * Q96 * sp, liq * Q96 - out * sp)
        amt = cdiv(liq * (sq - sp), Q96)
    fee = cdiv(amt * FEE, 10**6 - FEE)
    return {"consumed": amt + fee, "out": out, "sqrt": sq, "fee": fee}


# ---------------------------------------------------------------- verifier

class Verifier:
    def __init__(self, node, broadcast, roles):
        self.n = node
        self.roles = roles  # name -> address (lowercase)
        self.names = {v: k for k, v in roles.items()}
        self.bc = broadcast
        self.records = []

    # -------- chain reads (at a specific block)
    def call(self, to, data, block="latest", allow_error=False):
        tag = hex(block) if isinstance(block, int) else block
        return self.n.rpc("eth_call", [{"to": to, "data": data}, tag], allow_error=allow_error)

    def bal(self, token, who, block):
        return words(self.call(token, selector("balanceOf(address)") + word(who), block))[0]

    def erc20_allowance(self, token, owner, spender, block):
        return words(self.call(token, selector("allowance(address,address)") + word(owner) + word(spender), block))[0]

    def p2_allowance(self, owner, token, block):
        w = words(self.call(self.c["permit2"], selector("allowance(address,address,address)")
                            + word(owner) + word(token) + word(self.c["router"]), block))
        return tuple(w[:3])

    def slot0(self, block):
        w = words(self.call(self.c["stateView"], selector("getSlot0(bytes32)") + word(self.pool_id), block))
        return w[0], signed(w[1]), w[2], w[3]

    def liquidity(self, block):
        return words(self.call(self.c["stateView"], selector("getLiquidity(bytes32)") + word(self.pool_id), block))[0]

    def growth(self, block):
        return tuple(words(self.call(self.c["stateView"], selector("getFeeGrowthGlobals(bytes32)") + word(self.pool_id), block)))

    def eth(self, who, block):
        return int(self.n.rpc("eth_getBalance", [who, hex(block)]), 16)

    def head(self):
        return int(self.n.rpc("eth_blockNumber"), 16)

    def fingerprint(self, actor, block):
        """Everything a swap could touch, EXCEPT the actor's ETH (gas)."""
        t = (self.c["weth"], self.c["usdc"])
        return {
            "slot0": self.slot0(block), "liquidity": self.liquidity(block), "growth": self.growth(block),
            "actor": [self.bal(x, actor, block) for x in t],
            "manager": [self.bal(x, self.c["manager"], block) for x in t],
            "router": [self.bal(x, self.c["router"], block) for x in t] + [self.eth(self.c["router"], block)],
            "L1": [self.erc20_allowance(x, actor, self.c["permit2"], block) for x in t],
            "L2": [self.p2_allowance(actor, x, block) for x in t],
        }

    # -------- receipts
    def receipt(self, h, label, frm, to, kind):
        tx, rc = None, None
        for _ in range(100):  # automine is asynchronous w.r.t. eth_sendTransaction: poll <= 10 s
            tx = self.n.rpc("eth_getTransactionByHash", [h])
            rc = self.n.rpc("eth_getTransactionReceipt", [h])
            if tx and rc:
                break
            time.sleep(0.1)
        need(tx and rc, f"{label}: no tx/receipt for {h}")
        need(int(tx["chainId"], 16) == CHAIN_ID, f"{label}: tx chainId")
        need(tx["from"].lower() == frm.lower() and rc["from"].lower() == frm.lower(), f"{label}: from")
        if to is None:
            need(tx["to"] is None and rc["contractAddress"], f"{label}: expected CREATE")
        else:
            need((tx["to"] or "").lower() == to.lower(), f"{label}: to {tx['to']} != {to}")
        status = int(rc["status"], 16)
        need(status == (1 if kind == "MINED_SUCCESS" else 0), f"{label}: status {status} but {kind}")
        rec = {
            "label": label, "kind": kind, "hash": h, "block": int(rc["blockNumber"], 16), "status": status,
            "from": self.names.get(frm.lower(), frm), "to": to and self.label_of(to), "gasUsed": int(rc["gasUsed"], 16),
            "effectiveGasPrice": int(rc["effectiveGasPrice"], 16),
            "contractAddress": rc.get("contractAddress"), "logs": rc["logs"], "input": tx["input"],
        }
        self.records.append(rec)
        return rec

    def label_of(self, addr):
        for k, v in getattr(self, "c", {}).items():
            if v.lower() == addr.lower():
                return k
        return self.names.get(addr.lower(), addr)

    # -------- deployment & provenance
    def verify_broadcast(self):
        txs = self.bc["transactions"]
        need(len(txs) == 32, f"expected 32 broadcast transactions, got {len(txs)}")
        D, L, T = self.roles["deployer"], self.roles["lp"], self.roles["trader"]
        names = ["manager", "stateView", "weth", "usdc", "permit2", "unsupported", "router", "seeder"]
        self.c = {}
        for i, nm in enumerate(names):
            r = self.receipt(txs[i]["hash"], f"deploy {nm}", D, None, "MINED_SUCCESS")
            self.c[nm] = r["contractAddress"].lower()
        self.wethIs0 = int(self.c["weth"], 16) < int(self.c["usdc"], 16)
        c0, c1 = (self.c["weth"], self.c["usdc"]) if self.wethIs0 else (self.c["usdc"], self.c["weth"])
        self.key = (c0, c1)
        self.pool_id = keccak(cast("abi-encode", "f(address,address,uint24,int24,address)", c0, c1, str(FEE), "60", ZERO))
        plan = [
            (D, "manager", "initialize"), (D, "usdc", "mint lp"), (D, "usdc", "mint trader"),
            (L, "weth", "lp deposit"), (L, "weth" if self.wethIs0 else "usdc", "lp approve token0->seeder"),
            (L, "usdc" if self.wethIs0 else "weth", "lp approve token1->seeder"), (L, "seeder", "seed liquidity"),
            (T, "weth", "trader deposit"),
        ]
        for side, mode in (("weth", "in"), ("usdc", "in"), ("weth", "out"), ("usdc", "out")):
            plan += [(T, side, f"L1 {side}->permit2 ({mode})"), (T, "permit2", f"L2 permit2 {side}->router ({mode})"),
                     (T, "router", f"execute exact-{mode} {side}->{'usdc' if side == 'weth' else 'weth'}")]
        plan += [(T, "permit2", "revoke L2 weth"), (T, "permit2", "revoke L2 usdc"),
                 (T, "weth", "revoke L1 weth"), (T, "usdc", "revoke L1 usdc")]
        for i, (frm, target, label) in enumerate(plan, start=8):
            self.receipt(txs[i]["hash"], label, frm, self.c[target], "MINED_SUCCESS")
        blocks = [r["block"] for r in self.records]
        need(blocks == sorted(blocks) and len(set(blocks)) == len(blocks), "one tx per block, in order")

    def verify_bytecode(self):
        arts = {"manager": "out/PoolManager.sol", "stateView": "out/StateView.sol", "weth": "out/WETH.sol",
                "usdc": "out/MockUSDC.sol", "permit2": "out-permit2/Permit2.sol", "unsupported": "out/UnsupportedProtocol.sol",
                "router": "out/UniversalRouter.sol", "seeder": "out/LocalLiquiditySeeder.sol"}
        result = {}
        for name, d in arts.items():
            onchain = bytearray.fromhex(self.n.rpc("eth_getCode", [self.c[name], "latest"])[2:])
            ok = False
            for f in sorted(os.listdir(os.path.join(ROOT, d))):
                a = json.load(open(os.path.join(ROOT, d, f)))
                local = bytearray.fromhex(a["deployedBytecode"]["object"][2:])
                if len(local) != len(onchain):
                    continue
                masked = bytearray(onchain)
                for refs in a["deployedBytecode"].get("immutableReferences", {}).values():
                    for r in refs:
                        masked[r["start"]:r["start"] + r["length"]] = local[r["start"]:r["start"] + r["length"]]
                if masked == local:
                    ok = True
                    break
            need(ok, f"on-chain runtime of {name} does not match local artifact")
            result[name] = len(onchain)
        need(int(self.call(self.c["router"], selector("poolManager()"))[-40:], 16) == int(self.c["manager"], 16), "router->manager")
        need(int(self.call(self.c["stateView"], selector("poolManager()"))[-40:], 16) == int(self.c["manager"], 16), "stateView->manager")
        need(int(self.call(self.c["seeder"], selector("owner()"))[-40:], 16) == int(self.roles["lp"], 16), "seeder owner = LP")
        for f in ("V3_POSITION_MANAGER()", "V4_POSITION_MANAGER()"):
            need(int(self.call(self.c["router"], selector(f))[-40:], 16) == int(self.c["unsupported"], 16), f)
        return result

    # -------- pool + liquidity
    def verify_pool_and_liquidity(self):
        init = self.find("initialize")
        sp, tick, pf, lpf = self.slot0(init["block"])
        need(sp == GOLD_INIT_SQRT[self.wethIs0] and pf == 0 and lpf == FEE, "initialized price/fees")
        seed = self.find("seed liquidity")
        b = seed["block"]
        lo, up = RANGE[self.wethIs0]
        need(self.liquidity(b - 1) == 0 and self.liquidity(b) == LIQ, "active liquidity 0 -> L")
        L = self.roles["lp"]
        paid = [self.bal(x, L, b - 1) - self.bal(x, L, b) for x in self.key]
        got = [self.bal(x, self.c["manager"], b) - self.bal(x, self.c["manager"], b - 1) for x in self.key]
        need(paid == got and all(p > 0 for p in paid), "LP paid exactly what PoolManager received")
        need(all(self.erc20_allowance(x, L, self.c["seeder"], b) == 0 for x in self.key), "exact seeder approvals consumed")
        pos = lambda owner: words(self.call(self.c["stateView"], selector("getPositionInfo(bytes32,address,int24,int24,bytes32)")
                                            + word(self.pool_id) + word(owner) + word(lo) + word(up) + word(0), b))[0]
        need(pos(self.c["seeder"]) == LIQ and pos(L) == 0, "core position owned by seeder contract, not LP EOA")
        mod = [lg for lg in seed["logs"] if lg["address"].lower() == self.c["manager"]
               and lg["topics"][0] == keccak("ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)")]
        need(len(mod) == 1 and int(mod[0]["topics"][2], 16) == int(self.c["seeder"], 16), "ModifyLiquidity sender = seeder")
        return {"initSqrt": sp, "initTick": tick, "lpPaid": paid, "range": [lo, up], "liquidity": LIQ}

    def find(self, label):
        r = [x for x in self.records if x["label"] == label]
        need(len(r) == 1, f"record {label}")
        return r[0]

    # -------- swaps
    def verify_swaps(self):
        T = self.roles["trader"]
        swaps = [x for x in self.records if x["label"].startswith("execute")]
        need(len(swaps) == 4, "four router swaps")
        intents = [("in", True, 10**18), ("in", False, 3000 * 10**6), ("out", True, 3000 * 10**6), ("out", False, 10**18)]
        out = []
        for rec, (mode, weth_in, amount) in zip(swaps, intents):
            b = rec["block"]
            tin, tout = (self.c["weth"], self.c["usdc"]) if weth_in else (self.c["usdc"], self.c["weth"])
            zfo = weth_in == self.wethIs0
            sp, tick0, _, _ = self.slot0(b - 1)
            liq = self.liquidity(b - 1)
            e = ref_exact_in(sp, liq, amount, zfo) if mode == "in" else ref_exact_out(sp, liq, amount, zfo)
            # Policy allowlist on the broadcast calldata: one V4_SWAP + approved action plan only.
            acts = "060b0f" if mode == "in" else "080c0f"
            need(("0" * 63 + "3" + acts + "00" * 29) in rec["input"], f"{rec['label']}: plan {acts}")
            spent = self.bal(tin, T, b - 1) - self.bal(tin, T, b)
            recv = self.bal(tout, T, b) - self.bal(tout, T, b - 1)
            need(spent == e["consumed"] and recv == e["out"], f"{rec['label']}: in/out {spent}/{recv} vs {e}")
            if mode == "in":
                need(spent == amount, "full gross input consumed (Lab policy A)")
            m_in = self.bal(tin, self.c["manager"], b) - self.bal(tin, self.c["manager"], b - 1)
            m_out = self.bal(tout, self.c["manager"], b - 1) - self.bal(tout, self.c["manager"], b)
            need(m_in == spent and m_out == recv, "PoolManager deltas mirror the trader")
            need(self.fingerprint(T, b)["router"] == [0, 0, 0], "router residue zero")
            cap1, cap2 = self.erc20_allowance(tin, T, self.c["permit2"], b - 1), self.p2_allowance(T, tin, b - 1)
            post1, post2 = self.erc20_allowance(tin, T, self.c["permit2"], b), self.p2_allowance(T, tin, b)
            need(post1 == cap1 - spent and post2[0] == cap2[0] - spent, "L1/L2 decremented by actual spend")
            need(post2[1] == cap2[1] and post2[2] == cap2[2], "L2 expiration/nonce unchanged")
            blk_ts = int(self.n.rpc("eth_getBlockByNumber", [hex(b), False])["timestamp"], 16)
            need(blk_ts <= cap2[1] <= blk_ts + 600, "short finite Permit2 expiration")
            sp1, tick1, _, _ = self.slot0(b)
            need(sp1 == e["sqrt"] and self.liquidity(b) == liq, "sqrtPrice = reference, liquidity unchanged")
            need(sp1 < sp if zfo else sp1 > sp, "price moved in the swap direction")
            logs = rec["logs"]
            need(len(logs) == 3, "Swap + two Transfer logs")
            sw = logs[0]
            need(sw["address"].lower() == self.c["manager"] and sw["topics"][0] == keccak("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)"), "Swap event")
            need(sw["topics"][1] == self.pool_id and int(sw["topics"][2], 16) == int(self.c["router"], 16), "Swap sender = router, not user")
            a0, a1, p, l, t, f = words(sw["data"])
            a0, a1, t = signed(a0), signed(a1), signed(t)
            d_in, d_out = -spent, recv  # caller perspective
            need((a0, a1) == ((d_in, d_out) if zfo else (d_out, d_in)), "event amounts = caller BalanceDelta")
            md = {tin: m_in, tout: -m_out}
            need(a0 == -md[self.key[0]] and a1 == -md[self.key[1]], "pool perspective = -event amounts")
            need(p == sp1 and l == liq and t == tick1 and f == FEE, "event state = read-back")
            tr = keccak("Transfer(address,address,uint256)")
            need(logs[1]["address"].lower() == tin and logs[1]["topics"][0] == tr
                 and int(logs[1]["topics"][1], 16) == int(T, 16) and int(logs[1]["data"], 16) == spent, "input Transfer user->manager")
            need(logs[2]["address"].lower() == tout and int(logs[2]["topics"][2], 16) == int(T, 16)
                 and int(logs[2]["data"], 16) == recv, "output Transfer manager->user")
            out.append({"label": rec["label"], "hash": rec["hash"], "block": b, "amountIn": spent, "amountOut": recv,
                        "sqrtBefore": sp, "sqrtAfter": sp1, "tickBefore": tick0, "tickAfter": tick1,
                        "L1cap": cap1, "L2cap": cap2[0], "L2expiration": cap2[1], "gasUsed": rec["gasUsed"]})
        first = out[0]
        need(first["amountOut"] == GOLD_OUT_1_WETH and first["sqrtAfter"] == GOLD_SQRT_AFTER_1_WETH[self.wethIs0],
             "first swap reproduces the P2-01/P2-02 golden vector (identical pre-state)")
        # Independent encoder cross-check: rebuild swap #1 calldata with cast from the intent.
        s1 = swaps[0]
        deadline = words("0x" + s1["input"][10:])[2]
        rebuilt = self.plan_exact_in(True, 10**18, GOLD_OUT_1_WETH, GOLD_OUT_1_WETH, deadline)
        need(rebuilt.lower() == s1["input"].lower(), "cast-built calldata == broadcast calldata (swap #1)")
        # Revocations.
        last = self.find("revoke L1 usdc")["block"]
        for x in (self.c["weth"], self.c["usdc"]):
            need(self.erc20_allowance(x, T, self.c["permit2"], last) == 0 and self.p2_allowance(T, x, last)[0] == 0,
                 "both layers revoked")
        return out

    # -------- calldata builder (application policy: only these two plans exist)
    def key_tuple(self, fee=FEE):
        return f"({self.key[0]},{self.key[1]},{fee},60,{ZERO})"

    def plan_exact_in(self, weth_in, amount, swap_min, take_min, deadline, settle="fixed", fee=FEE,
                      recipient=None, extra=None):
        tin, tout = (self.c["weth"], self.c["usdc"]) if weth_in else (self.c["usdc"], self.c["weth"])
        zfo = "true" if weth_in == self.wethIs0 else "false"
        p0 = cast("abi-encode", "f(((address,address,uint24,int24,address),bool,uint128,uint128,uint256,bytes))",
                  f"({self.key_tuple(fee)},{zfo},{amount},{swap_min},0,0x)")
        if settle == "fixed":
            p1, a1 = cast("abi-encode", "f(address,uint256,bool)", tin, str(amount), "true"), "0b"
        else:
            p1, a1 = cast("abi-encode", "f(address,uint256)", tin, str(amount)), "0c"
        if recipient is None:
            p2, a2 = cast("abi-encode", "f(address,uint256)", tout, str(take_min)), "0f"
        else:
            p2, a2 = cast("abi-encode", "f(address,address,uint256)", tout, recipient, "0"), "0e"
        inner = cast("abi-encode", "f(bytes,bytes[])", "0x06" + a1 + a2, f"[{p0},{p1},{p2}]")
        cmds, ins = "0x10", [inner]
        if extra:
            cmds += extra[0]
            ins.append(extra[1])
        return cast("calldata", "execute(bytes,bytes[],uint256)", cmds, "[" + ",".join(ins) + "]", str(deadline))

    def policy_check(self, calldata, weth_in, amount, min_out, deadline):
        """Application-level guard (P202-O4/P201-O1): only the reviewed fixed-input plan with
        TAKE_ALL-to-caller may be broadcast; anything else is rejected BEFORE broadcast."""
        return calldata.lower() == self.plan_exact_in(weth_in, amount, min_out, min_out, deadline).lower()

    # -------- sending
    def send(self, frm, to, data, label, kind, value=0):
        need(int(self.n.rpc("eth_chainId"), 16) == CHAIN_ID, "STOP: chain changed")
        need(frm.lower() in self.names, "unknown signer")
        h = self.n.rpc("eth_sendTransaction", [{"from": frm, "to": to, "data": data, "gas": hex(GAS), "value": hex(value)}])
        return self.receipt(h, label, frm, to, kind)

    def approve_both(self, who, token, l1, l2, expiry):
        self.send(who, token, selector("approve(address,uint256)") + word(self.c["permit2"]) + word(l1),
                  f"setup L1 {self.label_of(token)} {l1}", "MINED_SUCCESS")
        self.send(who, self.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(token)
                  + word(self.c["router"]) + word(l2) + word(expiry), f"setup L2 {self.label_of(token)} {l2}", "MINED_SUCCESS")

    def simulate(self, frm, data):
        res = self.n.rpc("eth_call", [{"from": frm, "to": self.c["router"], "data": data, "gas": hex(GAS)}, "latest"], allow_error=True)
        if isinstance(res, dict):
            return False, res.get("data", "")
        return True, res

    def negative(self, who, data, label, expected_sel, expected_args=None):
        ok, err = self.simulate(who, data)
        need(not ok and err.startswith(expected_sel), f"{label}: simulated revert {err[:74]} != {expected_sel}")
        if expected_args is not None:
            need(err[10:].lower() == "".join(word(a) for a in expected_args), f"{label}: revert args")
        b0 = self.head()
        before = self.fingerprint(who, b0)
        eth0 = self.eth(who, b0)
        rec = self.send(who, self.c["router"], data, label, "MINED_REVERTED")
        b = rec["block"]
        need(self.fingerprint(who, b) == before, f"{label}: state fingerprint changed")
        need(eth0 - self.eth(who, b) == rec["gasUsed"] * rec["effectiveGasPrice"], f"{label}: only gas paid")
        rec["revert"] = err[:10]
        return rec

    def run_negatives(self):
        T, P = self.roles["trader"], self.roles["poor"]
        weth, usdc = self.c["weth"], self.c["usdc"]
        ts = lambda: int(self.n.rpc("eth_getBlockByNumber", ["latest", False])["timestamp"], 16)
        sel = {k: selector(k) for k in ("CurrencyNotSettled()", "V4TooLittleReceived(uint256,uint256)",
                                         "TransactionDeadlinePassed()", "InsufficientAllowance(uint256)",
                                         "PoolNotInitialized()", "Error(string)", "ExecutionFailed(uint256,bytes)")}
        res = {}
        # N1 partial fill under Lab policy A.
        self.send(T, weth, selector("deposit()"), "setup trader deposit 1000 WETH", "MINED_SUCCESS", value=1000 * 10**18)
        big = 1000 * 10**18
        self.approve_both(T, weth, big, big, ts() + 600)
        dl = ts() + 600
        plan_a = self.plan_exact_in(True, big, 0, 0, dl)
        plan_b = self.plan_exact_in(True, big, 0, 0, dl, settle="all")
        bal = self.bal(weth, T, self.head())
        check = cast("abi-encode", "f(address,address,uint256)", T, weth, str(bal - big + 1))
        ok_b, _ = self.simulate(T, self.plan_exact_in(True, big, 0, 0, dl, settle="all", extra=("0e", check)))
        need(ok_b, "control: SETTLE_ALL plan simulates OK and BALANCE_CHECK proves consumed < amountIn (partial fill)")
        ok_b2, _ = self.simulate(T, plan_b)
        need(ok_b2, "control plan B alone simulates OK")
        res["N1_partial_fill_policyA"] = self.negative(T, plan_a, "N1 partial fill, fixed SETTLE (policy A)", sel["CurrencyNotSettled()"])
        # N2 slippage.
        sp, _, _, _ = self.slot0(self.head())
        e = ref_exact_in(sp, self.liquidity(self.head()), 10**18, self.wethIs0)
        self.approve_both(T, weth, 10**18, 10**18, ts() + 600)
        data = self.plan_exact_in(True, 10**18, e["out"] + 1, e["out"] + 1, ts() + 600)
        res["N2_slippage"] = self.negative(T, data, "N2 minOut = expected+1", sel["V4TooLittleReceived(uint256,uint256)"],
                                           [e["out"] + 1, e["out"]])
        # N3 expired deadline.
        data = self.plan_exact_in(True, 10**18, 0, 0, ts() - 1)
        res["N3_deadline"] = self.negative(T, data, "N3 expired router deadline", sel["TransactionDeadlinePassed()"])
        # N4 insufficient Permit2 allowance (L2 = need - 1).
        self.approve_both(T, weth, 10**18, 10**18 - 1, ts() + 600)
        data = self.plan_exact_in(True, 10**18, 0, 0, ts() + 600)
        res["N4_allowance"] = self.negative(T, data, "N4 Permit2 allowance need-1", sel["InsufficientAllowance(uint256)"], [10**18 - 1])
        # N5 wrong PoolKey (fee tier 500 never initialized).
        self.approve_both(T, weth, 10**18, 10**18, ts() + 600)
        data = self.plan_exact_in(True, 10**18, 0, 0, ts() + 600, fee=500)
        res["N5_wrong_poolkey"] = self.negative(T, data, "N5 wrong PoolKey fee 500", sel["PoolNotInitialized()"])
        # N6 insufficient input balance (approvals fine).
        self.send(P, weth, selector("deposit()"), "setup poor deposit 0.5 WETH", "MINED_SUCCESS", value=5 * 10**17)
        self.approve_both(P, weth, 10**18, 10**18, ts() + 600)
        data = self.plan_exact_in(True, 10**18, 0, 0, ts() + 600)
        res["N6_balance"] = self.negative(P, data, "N6 balance 0.5 < 1 WETH", sel["Error(string)"])
        # N7 tampered recipient: application guard rejects BEFORE broadcast.
        nonce0, head0 = self.n.rpc("eth_getTransactionCount", [T, "latest"]), self.head()
        dl = ts() + 600
        tampered = self.plan_exact_in(True, 10**18, 0, 0, dl, recipient=self.roles["deployer"])
        need(not self.policy_check(tampered, True, 10**18, 0, dl), "guard must reject TAKE to a foreign recipient")
        need(self.policy_check(self.plan_exact_in(True, 10**18, 0, 0, dl), True, 10**18, 0, dl), "guard accepts reviewed plan")
        need(self.n.rpc("eth_getTransactionCount", [T, "latest"]) == nonce0 and self.head() == head0, "nothing broadcast")
        res["N7_recipient"] = {"kind": "REJECTED_BEFORE_BROADCAST", "nonce": int(nonce0, 16), "block": head0}
        # Cleanup: revoke every approval created by the negative phase (both layers, both actors).
        for who in (T, P):
            for tok in (weth, usdc):
                self.send(who, self.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(tok)
                          + word(self.c["router"]) + word(0) + word(ts() + 600), f"cleanup revoke L2 {self.label_of(tok)}", "MINED_SUCCESS")
                self.send(who, tok, selector("approve(address,uint256)") + word(self.c["permit2"]) + word(0),
                          f"cleanup revoke L1 {self.label_of(tok)}", "MINED_SUCCESS")
                b = self.head()
                need(self.erc20_allowance(tok, who, self.c["permit2"], b) == 0 and self.p2_allowance(who, tok, b)[0] == 0, "revoked")
        need(self.fingerprint(T, self.head())["router"] == [0, 0, 0], "final router residue zero")
        return res


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--rpc", required=True)
    ap.add_argument("--broadcast")
    ap.add_argument("--out")
    ap.add_argument("--guard-only", action="store_true")
    a = ap.parse_args()
    node = Node(a.rpc)
    chain, client = node.guard()
    if a.guard_only:
        print(json.dumps({"guard": "PASS", "chainId": chain, "client": client}))
        return
    roles = {k: os.environ[f"P203_{k.upper()}"].lower() for k in ("deployer", "lp", "trader", "poor")}
    need(len(set(roles.values())) == 4, "distinct roles")
    accounts = [x.lower() for x in node.rpc("eth_accounts")]
    need(all(r in accounts for r in roles.values()), "roles must be node-unlocked Anvil dev accounts")
    v = Verifier(node, json.load(open(a.broadcast)), roles)
    v.verify_broadcast()
    report = {"chainId": chain, "client": client, "rpc": a.rpc, "contracts": v.c, "poolId": v.pool_id,
              "wethIs0": v.wethIs0, "runtimeBytes": v.verify_bytecode(), "pool": v.verify_pool_and_liquidity(),
              "swaps": v.verify_swaps()}
    report["negatives"] = {k: (x if isinstance(x, dict) and "kind" in x and "hash" not in x else
                               {kk: x[kk] for kk in ("hash", "block", "status", "gasUsed", "revert", "kind")})
                           for k, x in v.run_negatives().items()}
    report["transactions"] = [{k: r[k] for k in ("label", "kind", "hash", "block", "status", "from", "to", "gasUsed", "contractAddress")}
                              for r in v.records]
    report["counts"] = {k: sum(1 for r in v.records if r["kind"] == k) for k in ("MINED_SUCCESS", "MINED_REVERTED")}
    if a.out:
        os.makedirs(os.path.dirname(a.out), exist_ok=True)
        with open(a.out, "w") as f:
            json.dump(report, f, indent=1)
    for r in report["transactions"]:
        print(f"{r['block']:>3} {r['status']} {r['gasUsed']:>8} {r['hash']} {r['from']:>8} -> {str(r['to']):<12} {r['label']}")
    print(json.dumps({"counts": report["counts"], "swaps": [{k: s[k] for k in ("label", "amountIn", "amountOut", "tickAfter")} for s in report["swaps"]]}))
    print("P203_VERIFY: PASS")


if __name__ == "__main__":
    try:
        main()
    except Stop as e:
        print(f"P203_VERIFY: FAIL — {e}", file=sys.stderr)
        sys.exit(1)
