#!/usr/bin/env python3
"""P4-04 LOCAL Anvil TradeGuard driver + receipt verifier (official v4 stack + LiqSentryHook).

Loopback-only. P4TradeGuardLocal.s.sol broadcasts the setup; this script sends every lifecycle
step as its OWN transaction with eth_sendTransaction from NODE-UNLOCKED Anvil dev accounts (no
private key / mnemonic is read, printed or stored) and checks each mined receipt:

  pool created AND first liquidity minted in ONE setup transaction (p4-10, TH-025: the receipt must
  hold Initialize then ModifyLiquidity of the hooked pool and the PosM mint) -> swap at oracle (fee 10 bps) -> oracle moved so the pool is 300 bps ABOVE it ->
  worsening swap (MINED_REVERTED, WorseningSwapBlocked) -> improving swap (fee 10 bps, F-02) ->
  time travel past maxAge -> swap (MINED_REVERTED, StaleOraclePrice) -> decrease -> collect ->
  burn, all three succeeding while the oracle is stale.

Independence: calldata is encoded with the pinned `cast` binary (not the Solidity fixtures); the
expected pool price P18 is recomputed here with exact Python integers from slot0; the executed
fee is read from the PoolManager Swap event in the mined receipt.
"""
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("p203_verify", os.path.join(HERE, "p203_verify.py"))
p203 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(p203)
Node, Stop, need, cast, selector, keccak = p203.Node, p203.Stop, p203.need, p203.cast, p203.selector, p203.keccak
word, words, signed = p203.word, p203.words, p203.signed

CHAIN_ID = p203.CHAIN_ID
GAS = 3_000_000
DYN = 0x800000
SPACING = 60
MAX_AGE = 3600
LIQ = 2 * 10**16
RANGE = p203.RANGE
A = {"DECREASE": "01", "MINT": "02", "BURN": "03", "SWAP_IN1": "06", "SETTLE": "0b", "SETTLE_PAIR": "0d",
     "TAKE_ALL": "0f", "TAKE_PAIR": "11"}
NAMES = ["manager", "stateView", "weth", "usdc", "permit2", "posm", "router", "oracle", "hook"]
SWAP_SIG = "Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)"


def p18(sqrt, weth_is0):
    """Canonical MockUSDC-per-WETH * 1e18, exact integer floor (18/6 decimals => 10^30)."""
    r = sqrt * sqrt
    return r * 10**30 // 2**192 if weth_is0 else 2**192 * 10**30 // r


class V:
    def __init__(self, node, bc, roles):
        self.n, self.bc, self.roles, self.records = node, bc, roles, []
        self.c = {k: bc["returns"][k]["value"].lower() for k in NAMES}
        self.mined = int(bc["returns"]["minedIterations"]["value"])
        self.w0 = int(self.c["weth"], 16) < int(self.c["usdc"], 16)
        self.key = (self.c["weth"], self.c["usdc"]) if self.w0 else (self.c["usdc"], self.c["weth"])
        self.key_t = f"({self.key[0]},{self.key[1]},{DYN},{SPACING},{self.c['hook']})"
        self.pool_id = keccak(cast("abi-encode", "f(address,address,uint24,int24,address)",
                                   self.key[0], self.key[1], str(DYN), str(SPACING), self.c["hook"]))
        self.range = RANGE[self.w0]

    # ------------------------------------------------------------ reads
    def call(self, to, data, block="latest", frm=None, allow_error=False):
        tx = {"to": to, "data": data, "gas": hex(GAS)}
        if frm:
            tx["from"] = frm
        tag = hex(block) if isinstance(block, int) else block
        return self.n.rpc("eth_call", [tx, tag], allow_error=allow_error)

    def u(self, to, sig, args="", block="latest"):
        return words(self.call(to, selector(sig) + args, block))

    def bal(self, token, who, block="latest"):
        return self.u(token, "balanceOf(address)", word(who), block)[0]

    def slot0(self, block="latest"):
        w = self.u(self.c["stateView"], "getSlot0(bytes32)", word(self.pool_id), block)
        return w[0], signed(w[1]), w[2], w[3]

    def head(self):
        return int(self.n.rpc("eth_blockNumber"), 16)

    def ts(self):
        return int(self.n.rpc("eth_getBlockByNumber", ["latest", False])["timestamp"], 16)

    def fingerprint(self, block):
        T, M = self.roles["trader"], self.c["manager"]
        return [self.slot0(block), self.u(self.c["stateView"], "getLiquidity(bytes32)", word(self.pool_id), block),
                self.bal(self.c["weth"], T, block), self.bal(self.c["usdc"], T, block),
                self.bal(self.c["weth"], M, block), self.bal(self.c["usdc"], M, block)]

    # ------------------------------------------------------------ tx + receipt
    def send(self, frm, to, data, label, expect_status=1):
        need(int(self.n.rpc("eth_chainId"), 16) == CHAIN_ID, "STOP: chain changed")
        h = self.n.rpc("eth_sendTransaction", [{"from": frm, "to": to, "data": data, "gas": hex(GAS)}])
        rc = None
        for _ in range(100):
            rc = self.n.rpc("eth_getTransactionReceipt", [h])
            if rc:
                break
        need(rc is not None, f"{label}: no receipt")
        status = int(rc["status"], 16)
        need(status == expect_status, f"{label}: status {status} != {expect_status}")
        rec = {"label": label, "hash": h, "block": int(rc["blockNumber"], 16), "status": status,
               "gasUsed": int(rc["gasUsed"], 16), "logs": rc["logs"],
               "effectiveGasPrice": int(rc["effectiveGasPrice"], 16), "from": frm}
        self.records.append({k: v for k, v in rec.items() if k != "logs"})
        return rec

    def events(self, rec, emitter, sig):
        t = keccak(sig)
        return [lg for lg in rec["logs"] if lg["address"].lower() == emitter.lower() and lg["topics"][0] == t]

    def swap_fee(self, rec):
        ev = self.events(rec, self.c["manager"], SWAP_SIG)
        need(len(ev) == 1 and ev[0]["topics"][1] == self.pool_id, f"{rec['label']}: one Swap event on the hooked pool")
        w = words(ev[0]["data"])
        need(int(ev[0]["topics"][2], 16) == int(self.c["router"], 16), "Swap.sender = UniversalRouter (not the trader)")
        return w[5]

    # ------------------------------------------------------------ calldata (cast, independent)
    def modify(self, acts, params, deadline):
        unlock = cast("abi-encode", "f(bytes,bytes[])", "0x" + "".join(A[a] for a in acts), "[" + ",".join(params) + "]")
        return cast("calldata", "modifyLiquidities(bytes,uint256)", unlock, str(deadline))

    def swap_data(self, weth_in, amount):
        zfo = weth_in == self.w0
        cin, cout = (self.key[0], self.key[1]) if zfo else (self.key[1], self.key[0])
        p0 = cast("abi-encode", "f(((address,address,uint24,int24,address),bool,uint128,uint128,uint256,bytes))",
                  f"({self.key_t},{str(zfo).lower()},{amount},0,0,0x)")
        p1 = cast("abi-encode", "f(address,uint256,bool)", cin, str(amount), "true")
        p2 = cast("abi-encode", "f(address,uint256)", cout, "0")
        inp = cast("abi-encode", "f(bytes,bytes[])", "0x" + A["SWAP_IN1"] + A["SETTLE"] + A["TAKE_ALL"], f"[{p0},{p1},{p2}]")
        return cast("calldata", "execute(bytes,bytes[],uint256)", "0x10", f"[{inp}]", str(self.ts() + 600))

    def approve_router(self, token, amount):
        T = self.roles["trader"]
        self.send(T, token, cast("calldata", "approve(address,uint256)", self.c["permit2"], str(amount)), "trader L1 approve")
        self.send(T, self.c["permit2"], cast("calldata", "approve(address,address,uint160,uint48)", token,
                                             self.c["router"], str(amount), str(self.ts() + 600)), "trader L2 approve")

    def wrapped(self, inner_hex):
        hook_failed = selector("HookCallFailed()")
        body = cast("abi-encode", "f(address,bytes4,bytes,bytes)", self.c["hook"],
                    selector("beforeSwap(address,(address,address,uint24,int24,address),(bool,int256,uint160),bytes)"),
                    inner_hex, hook_failed)
        return selector("WrappedError(address,bytes4,bytes,bytes)") + body[2:]

    # ------------------------------------------------------------ steps
    def verify_hook(self):
        code = self.n.rpc("eth_getCode", [self.c["hook"], "latest"])
        need(len(code) > 2, "hook has code")
        need(int(self.c["hook"], 16) & 0x3FFF == 0x0080, "hook address low 14 bits == 0x0080 (beforeSwap only)")
        sp, tick, protocol_fee, lp_fee = self.slot0()
        need(protocol_fee == 0, "no protocol fee => Swap.fee == LP override")
        need(lp_fee == 0, "dynamic pool stored LP fee starts at 0 (override is mandatory)")
        ans = self.u(self.c["oracle"], "answer()")[0]
        need(ans == p18(sp, self.w0), "oracle round == pool P18 at start")
        return {"hook": self.c["hook"], "lowBits": "0x0080", "minedIterations": self.mined, "storedLpFee": lp_fee,
                "initialP18": ans}

    def init_mint_atomic(self):
        """TH-025 / p4-10: no empty-pool window. Exactly one setup receipt initializes the hooked
        pool, it is alice -> PositionManager (multicall), and the SAME receipt holds the pool's
        ModifyLiquidity (+LIQ on the fixture range, after Initialize) and the LP NFT mint."""
        init_t = keccak("Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)")
        mod_t = keccak("ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)")
        xfer_t = keccak("Transfer(address,address,uint256)")
        mgr, posm, al = self.c["manager"], self.c["posm"], self.roles["alice"]

        def logs(rc, emitter, topic):
            return [lg for lg in rc["logs"] if lg["address"].lower() == emitter and lg["topics"][0] == topic]

        hits = [rc for rc in self.bc["receipts"]
                if any(lg["topics"][1] == self.pool_id for lg in logs(rc, mgr, init_t))]
        need(len(hits) == 1, "exactly one setup receipt initializes the hooked pool")
        rc = hits[0]
        need(rc["from"].lower() == al and (rc["to"] or "").lower() == posm,
             "pool created by alice through PositionManager (multicall), not a bare initialize")
        init = [lg for lg in logs(rc, mgr, init_t) if lg["topics"][1] == self.pool_id]
        mods = [lg for lg in logs(rc, mgr, mod_t) if lg["topics"][1] == self.pool_id]
        need(len(mods) == 1, "the SAME transaction adds the first liquidity (ModifyLiquidity)")
        w = words(mods[0]["data"])
        lo, up = self.range
        need((signed(w[0]), signed(w[1]), signed(w[2])) == (lo, up, LIQ), "minted range and liquidity")
        need(int(init[0]["logIndex"], 16) < int(mods[0]["logIndex"], 16), "Initialize precedes the mint")
        mints = [lg for lg in logs(rc, posm, xfer_t) if int(lg["topics"][1], 16) == 0]
        need(len(mints) == 1 and int(mints[0]["topics"][2], 16) == int(al, 16), "LP NFT minted to alice")
        self.tid = int(mints[0]["topics"][3], 16)
        need(self.u(posm, "getPositionLiquidity(uint256)", word(self.tid))[0] == LIQ, "minted L")
        return {"hash": rc["transactionHash"], "block": int(rc["blockNumber"], 16), "tokenId": self.tid,
                "initLogIndex": int(init[0]["logIndex"], 16), "mintLogIndex": int(mods[0]["logIndex"], 16)}

    def swap_ok(self, weth_in, amount, expected_fee, label):
        tok = self.c["weth"] if weth_in else self.c["usdc"]
        self.approve_router(tok, amount)
        before = p18(self.slot0()[0], self.w0)
        rec = self.send(self.roles["trader"], self.c["router"], self.swap_data(weth_in, amount), label)
        fee = self.swap_fee(rec)
        need(fee == expected_fee, f"{label}: executed fee {fee} != {expected_fee}")
        after = p18(self.slot0()[0], self.w0)
        need(after < before if weth_in else after > before, f"{label}: price moved the right way")
        return {"hash": rec["hash"], "block": rec["block"], "executedFeePips": fee, "p18Before": before, "p18After": after}

    def swap_reverted(self, weth_in, amount, expected, label, prefix_only=False):
        T = self.roles["trader"]
        tok = self.c["weth"] if weth_in else self.c["usdc"]
        self.approve_router(tok, amount)
        data = self.swap_data(weth_in, amount)
        res = self.call(self.c["router"], data, frm=T, allow_error=True)
        need(isinstance(res, dict), f"{label}: simulation unexpectedly succeeded")
        err = res.get("data", "").lower()
        if prefix_only:
            need(err.startswith(expected.lower()), f"{label}: revert {err[:200]} !^ {expected[:200]}")
        else:
            need(err == expected.lower(), f"{label}: revert {err[:200]} != {expected[:200]}")
        b0 = self.head()
        fp0 = self.fingerprint(b0)
        eth0 = int(self.n.rpc("eth_getBalance", [T, hex(b0)]), 16)
        rec = self.send(T, self.c["router"], data, label, expect_status=0)
        need(self.fingerprint(rec["block"]) == fp0, f"{label}: reverted swap changed state")
        need(not rec["logs"], f"{label}: reverted tx left logs")
        eth1 = int(self.n.rpc("eth_getBalance", [T, hex(rec["block"])]), 16)
        need(eth0 - eth1 == rec["gasUsed"] * rec["effectiveGasPrice"], f"{label}: only gas paid")
        return {"kind": "MINED_REVERTED", "hash": rec["hash"], "block": rec["block"], "revert": err[:10],
                "innerError": "see expected", "gasUsed": rec["gasUsed"]}

    def set_oracle(self, answer):
        D = self.roles["deployer"]
        rec = self.send(D, self.c["oracle"], cast("calldata", "setRound(int256,uint8,uint256)", str(answer), "18", str(self.ts())),
                        "oracle updater setRound")
        return {"hash": rec["hash"], "answer": answer}

    def lp_step(self, acts, params, label):
        Al = self.roles["alice"]
        rec = self.send(Al, self.c["posm"], self.modify(acts, params, self.ts() + 600), label)
        return {"hash": rec["hash"], "block": rec["block"]}


def main():
    args = sys.argv[1:]
    rpc = args[args.index("--rpc") + 1]
    node = Node(rpc)
    node.guard()
    if "--guard-only" in args:
        print("guard: chain 31337 Anvil loopback OK")
        return
    bc = json.load(open(args[args.index("--broadcast") + 1]))
    out = args[args.index("--out") + 1]
    accts = [a.lower() for a in node.rpc("eth_accounts")]
    roles = {"deployer": accts[0], "alice": accts[1], "trader": accts[2]}
    v = V(node, bc, roles)
    need(all(int(r["status"], 16) == 1 for r in bc["receipts"]), "all setup receipts status 1")
    rep = {"setupReceipts": len(bc["receipts"]), "wethIsCurrency0": v.w0}
    rep["hook"] = v.verify_hook()
    rep["initAndMint"] = v.init_mint_atomic()
    rep["swapAtOracle"] = v.swap_ok(True, 5 * 10**16, 1000, "swap sell WETH at oracle")

    # Oracle such that the pool is ~300 bps ABOVE it (outside M = 200).
    p = p18(v.slot0()[0], v.w0)
    o = p * 10_000 // 10_300
    rep["oracleMoved"] = v.set_oracle(o)
    inner = selector("WorseningSwapBlocked(uint256,uint256)") + word(p) + word(o)
    rep["worseningBlocked"] = v.swap_reverted(False, 150 * 10**6, v.wrapped(inner), "buy WETH while pool above oracle")
    rep["improvingAllowed"] = v.swap_ok(True, 5 * 10**16, 1000, "sell WETH while pool above oracle (F-02: 10 bps)")

    # Stale oracle: move time past maxAge (the round written above is now > 3600 s old).
    node.rpc("evm_increaseTime", [MAX_AGE + 1])
    node.rpc("evm_mine")
    stale_prefix = v.wrapped(selector("StaleOraclePrice(uint256,uint256,uint256)") + "00" * 96)[:2 + 8 + 64 * 6]
    rep["staleBlocked"] = v.swap_reverted(True, 10**16, stale_prefix, "swap with stale oracle", prefix_only=True)
    # The inner StaleOraclePrice selector sits inside the wrapped reason; check it explicitly.
    pair_take = cast("abi-encode", "f(address,address,address)", v.key[0], v.key[1], roles["alice"])
    rep["decreaseWhileStale"] = v.lp_step(["DECREASE", "TAKE_PAIR"],
                                          [cast("abi-encode", "f(uint256,uint256,uint128,uint128,bytes)", str(v.tid), str(LIQ // 2), "0", "0", "0x"), pair_take],
                                          "decrease half while oracle stale")
    rep["collectWhileStale"] = v.lp_step(["DECREASE", "TAKE_PAIR"],
                                         [cast("abi-encode", "f(uint256,uint256,uint128,uint128,bytes)", str(v.tid), "0", "0", "0", "0x"), pair_take],
                                         "collect while oracle stale")
    rep["burnWhileStale"] = v.lp_step(["BURN", "TAKE_PAIR"],
                                      [cast("abi-encode", "f(uint256,uint128,uint128,bytes)", str(v.tid), "0", "0", "0x"), pair_take],
                                      "burn while oracle stale")
    res = v.call(v.c["posm"], selector("ownerOf(uint256)") + word(v.tid), allow_error=True)
    need(isinstance(res, dict), "burned NFT has no owner")
    need(v.bal(v.c["weth"], v.c["hook"]) == 0 and v.bal(v.c["usdc"], v.c["hook"]) == 0, "hook holds no tokens")
    rep["hookBalances"] = {"weth": 0, "usdc": 0}
    rep["transactions"] = v.records
    rep["verifierTransactions"] = len(v.records)
    rep["minedReverted"] = sum(1 for r in v.records if r["status"] == 0)
    with open(out, "w") as f:
        json.dump(rep, f, indent=2)
    print(json.dumps({k: rep[k] for k in ("setupReceipts", "verifierTransactions", "minedReverted")}))
    print("P4_VERIFY: PASS")


if __name__ == "__main__":
    try:
        main()
    except Stop as e:
        print(f"P4_VERIFY: FAIL {e}", file=sys.stderr)
        sys.exit(1)
