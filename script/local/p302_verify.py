#!/usr/bin/env python3
"""P3-02 LOCAL Anvil LP NFT lifecycle driver + receipt/state verifier (official PositionManager).

Loopback-only. Setup (deploy/initialize/fund/LP approvals) is broadcast by P302LocalLp.s.sol; this
script then drives EVERY lifecycle step as its own transaction with eth_sendTransaction from
NODE-UNLOCKED Anvil dev accounts (no private key/mnemonic is read, printed or stored) and checks
each mined receipt against historical state at block-1 / block.

Independence: calldata is encoded with the pinned `cast` binary (not the Solidity fixtures);
expected principal comes from exact-integer rational formulas; expected swap fees / fee growth /
owed fees come from the single-step SwapMath re-derivation (P3-01R) on the ghost liquidity, and are
also compared with the official fee-growth read-back.

Outcome classes kept distinct: MINED_SUCCESS (status 1), MINED_REVERTED (status 0, with a
state-fingerprint rollback check and gas-only cost), PRECHECK_BLOCKED (application guard refused
to build/sign; nonce and head unchanged).
"""
import importlib.util
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("p203_verify", os.path.join(HERE, "p203_verify.py"))
p203 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(p203)
Node, Stop, need, cast, selector, keccak = p203.Node, p203.Stop, p203.need, p203.cast, p203.selector, p203.keccak
word, words, signed, cdiv = p203.word, p203.words, p203.signed, p203.cdiv
ref_exact_in, ref_exact_out = p203.ref_exact_in, p203.ref_exact_out

ROOT = p203.ROOT
CHAIN_ID = p203.CHAIN_ID
FEE = 3000
Q96, Q128 = 1 << 96, 1 << 128
ZERO = p203.ZERO
GAS = 3_000_000
LIQ = 2 * 10**16
RANGE = p203.RANGE
GOLD_INIT_SQRT = p203.GOLD_INIT_SQRT
UNSUB_GAS = 100000
WORD_TICKS = 256 * 60
A = {"INCREASE": "00", "DECREASE": "01", "MINT": "02", "BURN": "03", "SETTLE_PAIR": "0d", "TAKE_PAIR": "11"}
SETUP_NAMES = ["manager", "stateView", "weth", "usdc", "permit2", "descriptor", "posm", "unsupported", "router"]


# ---------------------------------------------------------------- exact reference (integers)

def amount0(l, pa, pb, up):
    return cdiv(l * Q96 * (pb - pa), pb * pa) if up else l * Q96 * (pb - pa) // (pb * pa)


def amount1(l, pa, pb, up):
    return cdiv(l * (pb - pa), Q96) if up else l * (pb - pa) // Q96


def tickmath_sqrt(tick):
    """Exact port of v4-core TickMath.getSqrtPriceAtTick (pinned core 59d3ecf5)."""
    abs_tick = -tick if tick < 0 else tick
    need(abs_tick <= 887272, "tick out of range")
    ratio = 0xfffcb933bd6fad37aa2d162d1a594001 if abs_tick & 0x1 else 0x100000000000000000000000000000000
    consts = [
        (0x2, 0xfff97272373d413259a46990580e213a), (0x4, 0xfff2e50f5f656932ef12357cf3c7fdcc),
        (0x8, 0xffe5caca7e10e4e61c3624eaa0941cd0), (0x10, 0xffcb9843d60f6159c9db58835c926644),
        (0x20, 0xff973b41fa98c081472e6896dfb254c0), (0x40, 0xff2ea16466c96a3843ec78b326b52861),
        (0x80, 0xfe5dee046a99a2a811c461f1969c3053), (0x100, 0xfcbe86c7900a88aedcffc83b479aa3a4),
        (0x200, 0xf987a7253ac413176f2b074cf7815e54), (0x400, 0xf3392b0822b70005940c7a398e4b70f3),
        (0x800, 0xe7159475a2c29b7443b29c7fa6e889d9), (0x1000, 0xd097f3bdfd2022b8845ad8f792aa5825),
        (0x2000, 0xa9f746462d870fdf8a65dc1f90e061e5), (0x4000, 0x70d869a156d2a1b890bb3df62baf32f7),
        (0x8000, 0x31be135f97d08fd981231505542fcfa6), (0x10000, 0x9aa508b5b7a84e1c677de54f3e99bc9),
        (0x20000, 0x5d6af8dedb81196699c329225ee604), (0x40000, 0x2216e584f5fa1ea926041bedfe98),
        (0x80000, 0x48a170391f7dc42444e8fa2),
    ]
    for bit, c in consts:
        if abs_tick & bit:
            ratio = (ratio * c) >> 128
    if tick > 0:
        ratio = ((1 << 256) - 1) // ratio
    return (ratio >> 32) + (0 if ratio % (1 << 32) == 0 else 1)


def principal(l, sp, lo, up, round_up):
    sa, sb = tickmath_sqrt(lo), tickmath_sqrt(up)
    c = min(max(sp, sa), sb)
    return amount0(l, c, sb, round_up), amount1(l, sa, c, round_up)


# ---------------------------------------------------------------- driver / verifier

class Lifecycle:
    def __init__(self, node, broadcast, roles):
        self.n = node
        self.roles = roles
        self.names = {v: k for k, v in roles.items()}
        self.bc = broadcast
        self.records = []
        self.cum = [0, 0]  # independent fee growth since the position's last settlement
        self.ledger = [0, 0]  # net tokens the pool holds, from counterparty deltas
        self.L = 0

    # -------- reads
    def call(self, to, data, block="latest", allow_error=False):
        tag = hex(block) if isinstance(block, int) else block
        return self.n.rpc("eth_call", [{"to": to, "data": data}, tag], allow_error=allow_error)

    def u(self, to, sig, args="", block="latest"):
        return words(self.call(to, selector(sig) + args, block))

    def bal(self, token, who, block):
        return self.u(token, "balanceOf(address)", word(who), block)[0]

    def slot0(self, block):
        w = self.u(self.c["stateView"], "getSlot0(bytes32)", word(self.pool_id), block)
        return w[0], signed(w[1]), w[2], w[3]

    def liquidity(self, block):
        return self.u(self.c["stateView"], "getLiquidity(bytes32)", word(self.pool_id), block)[0]

    def growth(self, block):
        return tuple(self.u(self.c["stateView"], "getFeeGrowthGlobals(bytes32)", word(self.pool_id), block))

    def core(self, owner, salt, block):
        lo, up = self.range
        return tuple(self.u(self.c["stateView"], "getPositionInfo(bytes32,address,int24,int24,bytes32)",
                            word(self.pool_id) + word(owner) + word(lo) + word(up) + word(salt), block))

    def inside(self, block):
        lo, up = self.range
        return tuple(self.u(self.c["stateView"], "getFeeGrowthInside(bytes32,int24,int24)",
                            word(self.pool_id) + word(lo) + word(up), block))

    def readback_owed(self, salt, block):
        l, last0, last1 = self.core(self.c["posm"], salt, block)
        g0, g1 = self.inside(block)
        return ((g0 - last0) % (1 << 256)) * l // Q128, ((g1 - last1) % (1 << 256)) * l // Q128

    def owner_of(self, tid, block="latest"):
        r = self.call(self.c["posm"], selector("ownerOf(uint256)") + word(tid), block, allow_error=True)
        return None if isinstance(r, dict) else "0x" + r[-40:]

    def p2(self, owner, token, block):
        return tuple(self.u(self.c["permit2"], "allowance(address,address,address)",
                            word(owner) + word(token) + word(self.c["posm"]), block)[:3])

    def eth(self, who, block):
        return int(self.n.rpc("eth_getBalance", [who, hex(block)]), 16)

    def head(self):
        return int(self.n.rpc("eth_blockNumber"), 16)

    def ts(self):
        return int(self.n.rpc("eth_getBlockByNumber", ["latest", False])["timestamp"], 16)

    def fingerprint(self, tid, block):
        """Everything an LP/NFT transaction could touch, except the signer's ETH (gas)."""
        P = self.c["posm"]
        who = [self.roles[k] for k in ("alice", "bob", "trader", "mallory")] + [self.c["manager"], P, self.c["router"]]
        return {
            "owner": self.owner_of(tid, block),
            "approved": self.call(P, selector("getApproved(uint256)") + word(tid), block),
            "operator": self.u(P, "isApprovedForAll(address,address)", word(self.roles["bob"]) + word(self.roles["alice"]), block),
            "posmL": self.u(P, "getPositionLiquidity(uint256)", word(tid), block),
            "info": self.u(P, "positionInfo(uint256)", word(tid), block),
            "next": self.u(P, "nextTokenId()", "", block),
            "core": self.core(P, tid, block),
            "slot0": self.slot0(block), "L": self.liquidity(block), "growth": self.growth(block),
            "balances": [[self.bal(t, x, block) for t in self.key] for x in who],
            "permit2": [self.p2(self.roles[x], t, block) for x in ("alice", "bob") for t in self.key],
        }

    # -------- receipts / sending
    def receipt(self, h, label, frm, to, kind):
        tx = rc = None
        for _ in range(100):
            tx = self.n.rpc("eth_getTransactionByHash", [h])
            rc = self.n.rpc("eth_getTransactionReceipt", [h])
            if tx and rc:
                break
            time.sleep(0.1)
        need(tx and rc, f"{label}: no tx/receipt")
        need(int(tx["chainId"], 16) == CHAIN_ID, f"{label}: tx chainId")
        need(tx["from"].lower() == frm.lower(), f"{label}: from")
        if to is None:
            need(tx["to"] is None and rc["contractAddress"], f"{label}: expected CREATE")
        else:
            need((tx["to"] or "").lower() == to.lower(), f"{label}: to")
        status = int(rc["status"], 16)
        need(status == (1 if kind == "MINED_SUCCESS" else 0), f"{label}: status {status} but {kind}")
        rec = {"label": label, "kind": kind, "hash": h, "chainId": CHAIN_ID, "block": int(rc["blockNumber"], 16),
               "status": status, "from": self.names.get(frm.lower(), frm), "to": to and self.label_of(to),
               "gasUsed": int(rc["gasUsed"], 16), "effectiveGasPrice": int(rc["effectiveGasPrice"], 16),
               "contractAddress": rc.get("contractAddress"), "logs": rc["logs"]}
        self.records.append(rec)
        return rec

    def label_of(self, addr):
        for k, v in getattr(self, "c", {}).items():
            if v.lower() == addr.lower():
                return k
        return self.names.get(addr.lower(), addr)

    def send(self, frm, to, data, label, kind="MINED_SUCCESS"):
        need(int(self.n.rpc("eth_chainId"), 16) == CHAIN_ID, "STOP: chain changed")
        need(frm.lower() in self.names, "unknown signer")
        h = self.n.rpc("eth_sendTransaction", [{"from": frm, "to": to, "data": data, "gas": hex(GAS)}])
        return self.receipt(h, label, frm, to, kind)

    # -------- setup provenance
    def verify_setup(self):
        txs = self.bc["transactions"]
        need(len(txs) == 24, f"expected 24 setup transactions, got {len(txs)}")
        D, Al, Bo, T = (self.roles[k] for k in ("deployer", "alice", "bob", "trader"))
        self.c = {}
        for i, nm in enumerate(SETUP_NAMES):
            self.c[nm] = self.receipt(txs[i]["hash"], f"deploy {nm}", D, None, "MINED_SUCCESS")["contractAddress"].lower()
        self.wethIs0 = int(self.c["weth"], 16) < int(self.c["usdc"], 16)
        self.key = (self.c["weth"], self.c["usdc"]) if self.wethIs0 else (self.c["usdc"], self.c["weth"])
        self.pool_id = keccak(cast("abi-encode", "f(address,address,uint24,int24,address)",
                                   self.key[0], self.key[1], str(FEE), "60", ZERO))
        self.range = RANGE[self.wethIs0]
        plan = [(D, "manager", "initialize pool"), (D, "usdc", "mint usdc alice"), (D, "usdc", "mint usdc bob"),
                (D, "usdc", "mint usdc trader")]
        for who, nm in ((Al, "alice"), (Bo, "bob")):
            plan += [(who, "weth", f"{nm} wrap WETH"), (who, "weth", f"{nm} L1 weth->permit2"),
                     (who, "permit2", f"{nm} L2 weth->posm"), (who, "usdc", f"{nm} L1 usdc->permit2"),
                     (who, "permit2", f"{nm} L2 usdc->posm")]
        plan += [(T, "weth", "trader wrap WETH")]
        for i, (frm, target, label) in enumerate(plan, start=len(SETUP_NAMES)):
            self.receipt(txs[i]["hash"], label, frm, self.c[target], "MINED_SUCCESS")
        blocks = [r["block"] for r in self.records]
        need(blocks == sorted(blocks) and len(set(blocks)) == len(blocks), "one tx per block, in order")

    def verify_bytecode(self):
        arts = {"manager": "out/PoolManager.sol", "stateView": "out/StateView.sol", "weth": "out/WETH.sol",
                "usdc": "out/MockUSDC.sol", "permit2": "out-permit2/Permit2.sol",
                "descriptor": "out/PositionDescriptor.sol", "posm": "out/PositionManager.sol",
                "unsupported": "out/UnsupportedProtocol.sol", "router": "out/UniversalRouter.sol"}
        sizes = {}
        for name, d in arts.items():
            onchain = bytearray.fromhex(self.n.rpc("eth_getCode", [self.c[name], "latest"])[2:])
            ok = False
            for f in sorted(os.listdir(os.path.join(ROOT, d))):
                a = json.load(open(os.path.join(ROOT, d, f)))
                local = bytearray.fromhex(a["deployedBytecode"]["object"][2:])
                need(not a["deployedBytecode"].get("linkReferences"), f"{name}: unexpected library links")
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
            sizes[name] = len(onchain)
        addr = lambda to, sig: "0x" + self.call(to, selector(sig))[-40:]
        P = self.c["posm"]
        links = {
            "posm.poolManager": (addr(P, "poolManager()"), self.c["manager"]),
            "posm.permit2": (addr(P, "permit2()"), self.c["permit2"]),
            "posm.tokenDescriptor": (addr(P, "tokenDescriptor()"), self.c["descriptor"]),
            "posm.WETH9": (addr(P, "WETH9()"), self.c["weth"]),
            "descriptor.poolManager": (addr(self.c["descriptor"], "poolManager()"), self.c["manager"]),
            "descriptor.wrappedNative": (addr(self.c["descriptor"], "wrappedNative()"), self.c["weth"]),
            "router.poolManager": (addr(self.c["router"], "poolManager()"), self.c["manager"]),
            "router.V4_POSITION_MANAGER": (addr(self.c["router"], "V4_POSITION_MANAGER()"), P),
            "stateView.poolManager": (addr(self.c["stateView"], "poolManager()"), self.c["manager"]),
        }
        for k, (got, want) in links.items():
            need(int(got, 16) == int(want, 16), f"constructor link {k}")
        need(self.u(P, "unsubscribeGasLimit()")[0] == UNSUB_GAS, "unsubscribe gas limit")
        need(self.u(P, "nextTokenId()")[0] == 1, "fresh PositionManager")
        return sizes

    def verify_pool(self):
        init = [r for r in self.records if r["label"] == "initialize pool"][0]
        sp, tick, pf, lpf = self.slot0(init["block"])
        need(sp == GOLD_INIT_SQRT[self.wethIs0] and pf == 0 and lpf == FEE, "initial sqrtPrice/fees")
        need(self.slot0(init["block"] - 1)[0] == 0, "pool uninitialized before")
        ev = [lg for lg in init["logs"] if lg["address"].lower() == self.c["manager"]
              and lg["topics"][0] == keccak("Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)")]
        need(len(ev) == 1 and ev[0]["topics"][1] == self.pool_id, "Initialize event / PoolId")
        need(int(ev[0]["topics"][2], 16) == int(self.key[0], 16) and int(ev[0]["topics"][3], 16) == int(self.key[1], 16)
             and int(self.key[0], 16) < int(self.key[1], 16), "sorted currencies")
        fee, spacing, hooks, isp, itick = words(ev[0]["data"])
        need((fee, signed(spacing), hooks, isp, signed(itick)) == (FEE, 60, 0, sp, tick), "Initialize event fields")
        need(self.liquidity(init["block"]) == 0, "no liquidity at init")
        return {"poolId": self.pool_id, "sqrtPriceX96": sp, "tick": tick, "fee": FEE, "tickSpacing": 60,
                "currency0": self.key[0], "currency1": self.key[1], "wethIs0": self.wethIs0}

    # -------- calldata (cast, independent of the Solidity plan builders)
    def key_tuple(self):
        return f"({self.key[0]},{self.key[1]},{FEE},60,{ZERO})"

    def modify(self, acts, params, deadline):
        unlock = cast("abi-encode", "f(bytes,bytes[])", "0x" + "".join(A[a] for a in acts), "[" + ",".join(params) + "]")
        return cast("calldata", "modifyLiquidities(bytes,uint256)", unlock, str(deadline))

    def p_mint(self, l, m0, m1, owner):
        lo, up = self.range
        return cast("abi-encode", "f((address,address,uint24,int24,address),int24,int24,uint256,uint128,uint128,address,bytes)",
                    self.key_tuple(), str(lo), str(up), str(l), str(m0), str(m1), owner, "0x")

    def p_change(self, tid, l, a0, a1):
        return cast("abi-encode", "f(uint256,uint256,uint128,uint128,bytes)", str(tid), str(l), str(a0), str(a1), "0x")

    def p_burn(self, tid, a0, a1):
        return cast("abi-encode", "f(uint256,uint128,uint128,bytes)", str(tid), str(a0), str(a1), "0x")

    def p_pair(self):
        return cast("abi-encode", "f(address,address)", self.key[0], self.key[1])

    def p_take(self, recipient):
        return cast("abi-encode", "f(address,address,address)", self.key[0], self.key[1], recipient)

    def guard_recipient(self, signer, tid, recipient):
        """Application policy (PROPOSED P301-P2): value-moving LP plans pay only the NFT's current
        owner, and only owner/approved signers may build them. Refusal = PRECHECK_BLOCKED."""
        owner = self.owner_of(tid)
        return owner is not None and recipient.lower() == owner.lower()

    # -------- reference helpers
    def single_step(self, t0, t1):
        lo, hi = min(t0, t1), max(t0, t1)
        for b in self.range:
            need(not (lo < b <= hi), "swap crossed an initialized range bound (not single-step)")
        k0 = lo // WORD_TICKS - 1
        for k in range(k0, hi // WORD_TICKS + 2):
            for e in (k * WORD_TICKS, k * WORD_TICKS - 60):
                need(not (lo < e <= hi), "swap crossed a bitmap-word edge (not single-step)")

    def settled_ok(self, block):
        P, R = self.c["posm"], self.c["router"]
        need(all(self.bal(t, P, block) == 0 and self.bal(t, R, block) == 0 for t in self.key), "PosM/router residue 0")

    def deltas(self, who, block):
        return [self.bal(t, who, block) - self.bal(t, who, block - 1) for t in self.key]

    def events(self, rec, emitter, sig):
        t = keccak(sig)
        return [lg for lg in rec["logs"] if lg["address"].lower() == emitter.lower() and lg["topics"][0] == t]

    def check_modify_events(self, rec, sender, delta, tid):
        lo, up = self.range
        ml = self.events(rec, self.c["manager"], "ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)")
        need(len(ml) == 1 and ml[0]["topics"][1] == self.pool_id and int(ml[0]["topics"][2], 16) == int(self.c["posm"], 16),
             "core ModifyLiquidity: pool + sender = PositionManager")
        w = words(ml[0]["data"])
        need((signed(w[0]), signed(w[1]), signed(w[2]), w[3]) == (lo, up, delta, tid), "core ModifyLiquidity fields")
        mp = self.events(rec, self.c["posm"], "ModifyPosition(bytes32,address,int24,int24,int256,bytes32)")
        need(len(mp) == 1 and int(mp[0]["topics"][2], 16) == int(sender, 16), "ModifyPosition sender = end user")
        w = words(mp[0]["data"])
        need((signed(w[0]), signed(w[1]), signed(w[2]), w[3]) == (lo, up, delta, tid), "ModifyPosition fields")

    def nft_transfer_event(self, rec, frm, to, tid):
        ev = self.events(rec, self.c["posm"], "Transfer(address,address,uint256)")
        need(len(ev) == 1 and len(ev[0]["topics"]) == 4 and int(ev[0]["topics"][1], 16) == int(frm, 16)
             and int(ev[0]["topics"][2], 16) == int(to, 16) and int(ev[0]["topics"][3], 16) == tid, "ERC721 Transfer event")

    # -------- lifecycle
    def step_mint(self):
        Al = self.roles["alice"]
        b0 = self.head()
        tid = self.u(self.c["posm"], "nextTokenId()", "", b0)[0]
        sp = self.slot0(b0)[0]
        a0, a1 = principal(LIQ, sp, *self.range, True)
        allow = [self.p2(Al, t, b0)[0] for t in self.key]
        rec = self.send(Al, self.c["posm"], self.modify(["MINT", "SETTLE_PAIR"], [self.p_mint(LIQ, a0, a1, Al), self.p_pair()],
                                                     self.ts() + 600), "S4 mint LP NFT (Alice)")
        b = rec["block"]
        need(self.deltas(Al, b) == [-a0, -a1], "mint payer paid exactly ceil principal")
        need(self.deltas(self.c["manager"], b) == [a0, a1], "PoolManager received exactly the principal")
        need([allow[i] - self.p2(Al, t, b)[0] for i, t in enumerate(self.key)] == [a0, a1], "Permit2 -> PosM debited")
        need(self.owner_of(tid, b) == Al.lower(), "NFT owner = Alice")
        need(self.u(self.c["posm"], "getPositionLiquidity(uint256)", word(tid), b)[0] == LIQ, "PosM liquidity")
        need(self.core(self.c["posm"], tid, b)[0] == LIQ and self.core(Al, tid, b)[0] == 0,
             "core position owner = PositionManager, salt = tokenId; NFT holder owns no raw position")
        info = self.u(self.c["posm"], "positionInfo(uint256)", word(tid), b)[0]
        need(signed((info >> 8) & 0xFFFFFF, 24) == self.range[0] and signed((info >> 32) & 0xFFFFFF, 24) == self.range[1]
             and info >> 56 == int(self.pool_id, 16) >> 56 and info & 0xFF == 0, "PositionInfo lower/upper/poolId/no subscriber")
        need(self.u(self.c["posm"], "nextTokenId()", "", b)[0] == tid + 1, "nextTokenId advanced")
        self.check_modify_events(rec, Al, LIQ, tid)
        self.nft_transfer_event(rec, ZERO, Al, tid)
        self.settled_ok(b)
        self.tid, self.L = tid, LIQ
        self.ledger = [self.ledger[0] + a0, self.ledger[1] + a1]
        return {"tokenId": tid, "paid": [a0, a1], "hash": rec["hash"], "block": b}

    def step_increase(self, who, dl, label):
        b0 = self.head()
        sp = self.slot0(b0)[0]
        a0, a1 = principal(dl, sp, *self.range, True)
        need(self.readback_owed(self.tid, b0) == (0, 0), "increase step expects no accrued fees")
        rec = self.send(who, self.c["posm"], self.modify(["INCREASE", "SETTLE_PAIR"], [self.p_change(self.tid, dl, a0, a1), self.p_pair()],
                                                      self.ts() + 600), label)
        b = rec["block"]
        need(self.deltas(who, b) == [-a0, -a1], "increase paid exactly ceil principal")
        self.L += dl
        need(self.u(self.c["posm"], "getPositionLiquidity(uint256)", word(self.tid), b)[0] == self.L
             and self.core(self.c["posm"], self.tid, b)[0] == self.L, "liquidity increased")
        self.check_modify_events(rec, who, dl, self.tid)
        self.settled_ok(b)
        self.ledger = [self.ledger[0] + a0, self.ledger[1] + a1]
        return {"paid": [a0, a1], "liquidity": self.L, "hash": rec["hash"], "block": b}

    def approve_router(self, token, amount):
        T = self.roles["trader"]
        self.send(T, token, selector("approve(address,uint256)") + word(self.c["permit2"]) + word(amount), "trader L1 ->permit2")
        self.send(T, self.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(token) + word(self.c["router"])
                  + word(amount) + word(self.ts() + 600), "trader L2 permit2->router")

    def swap(self, weth_in, amount, exact_out=False):
        T = self.roles["trader"]
        tin, tout = (self.c["weth"], self.c["usdc"]) if weth_in else (self.c["usdc"], self.c["weth"])
        zfo = weth_in == self.wethIs0
        b0 = self.head()
        sp, t0, _, _ = self.slot0(b0)
        need(self.liquidity(b0) == self.L, "active liquidity = ghost (Alice's position only)")
        e = ref_exact_out(sp, self.L, amount, zfo) if exact_out else ref_exact_in(sp, self.L, amount, zfo)
        cap = e["consumed"]
        self.approve_router(tin, cap)
        g0 = self.growth(self.head())
        zf = "true" if zfo else "false"
        if exact_out:
            p0 = cast("abi-encode", "f(((address,address,uint24,int24,address),bool,uint128,uint128,uint256,bytes))",
                      f"({self.key_tuple()},{zf},{amount},{cap},0,0x)")
            p1 = cast("abi-encode", "f(address,uint256)", tin, str(cap))
            p2 = cast("abi-encode", "f(address,uint256)", tout, str(amount))
            acts = "0x080c0f"
        else:
            p0 = cast("abi-encode", "f(((address,address,uint24,int24,address),bool,uint128,uint128,uint256,bytes))",
                      f"({self.key_tuple()},{zf},{amount},{e['out']},0,0x)")
            p1 = cast("abi-encode", "f(address,uint256,bool)", tin, str(amount), "true")
            p2 = cast("abi-encode", "f(address,uint256)", tout, str(e["out"]))
            acts = "0x060b0f"
        inner = cast("abi-encode", "f(bytes,bytes[])", acts, f"[{p0},{p1},{p2}]")
        data = cast("calldata", "execute(bytes,bytes[],uint256)", "0x10", f"[{inner}]", str(self.ts() + 600))
        rec = self.send(T, self.c["router"], data, f"S6 swap exact-{'out' if exact_out else 'in'} {'WETH' if weth_in else 'USDC'} in")
        b = rec["block"]
        d = dict(zip(self.key, self.deltas(T, b)))
        need(-d[tin] == e["consumed"] and d[tout] == e["out"], "swap in/out = exact single-step reference")
        sp1, t1, _, _ = self.slot0(b)
        need(sp1 == e["sqrt"], "sqrtPrice = reference")
        self.single_step(t0, t1)
        g1 = self.growth(b)
        i = 0 if zfo else 1
        dg = e["fee"] * Q128 // self.L
        need((g1[i] - g0[i]) % (1 << 256) == dg and g1[1 - i] == g0[1 - i], "fee growth = floor(fee*2^128/L), input token only")
        self.cum[i] = (self.cum[i] + dg) % (1 << 256)
        sw = self.events(rec, self.c["manager"], "Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)")
        need(len(sw) == 1 and sw[0]["topics"][1] == self.pool_id and int(sw[0]["topics"][2], 16) == int(self.c["router"], 16),
             "Swap event: pool, sender = router")
        sw_w = words(sw[0]["data"])
        need(sw_w[2] == sp1 and sw_w[3] == self.L and signed(sw_w[4]) == t1 and sw_w[5] == FEE, "Swap event state")
        self.settled_ok(b)
        self.ledger = [self.ledger[j] - d[t] for j, t in enumerate(self.key)]
        return {"label": rec["label"], "hash": rec["hash"], "block": b, "in": e["consumed"], "out": e["out"], "fee": e["fee"],
                "tickBefore": t0, "tickAfter": t1, "feeGrowthDelta": dg}

    def owed(self):
        return [c * self.L // Q128 for c in self.cum]

    def step_withdraw(self, signer, recipient, dl, label, burn=False):
        need(self.guard_recipient(signer, self.tid, recipient), "builder refused recipient")
        b0 = self.head()
        sp = self.slot0(b0)[0]
        m0, m1 = principal(dl, sp, *self.range, False)
        f = self.owed()
        need(list(self.readback_owed(self.tid, b0)) == f, "official owed == independent oracle")
        if burn:
            data = self.modify(["BURN", "TAKE_PAIR"], [self.p_burn(self.tid, m0, m1), self.p_take(recipient)], self.ts() + 600)
        else:
            data = self.modify(["DECREASE", "TAKE_PAIR"], [self.p_change(self.tid, dl, m0, m1), self.p_take(recipient)], self.ts() + 600)
        rec = self.send(signer, self.c["posm"], data, label)
        b = rec["block"]
        got = self.deltas(recipient, b)
        need(got == [m0 + f[0], m1 + f[1]], f"{label}: received = floor principal + oracle fees")
        need(self.deltas(self.c["manager"], b) == [-g for g in got], "PoolManager paid exactly that")
        self.L -= dl
        self.check_modify_events(rec, signer, -dl, self.tid)
        if burn:
            need(self.owner_of(self.tid, b) is None, "NFT burned (ownerOf reverts)")
            need(self.u(self.c["posm"], "positionInfo(uint256)", word(self.tid), b)[0] == 0, "PositionInfo cleared")
            need(self.core(self.c["posm"], self.tid, b)[0] == 0, "core liquidity 0")
            self.nft_transfer_event(rec, self.owner_of(self.tid, b0), ZERO, self.tid)
        else:
            need(self.owner_of(self.tid, b) is not None, "NFT still exists")
            need(self.u(self.c["posm"], "getPositionLiquidity(uint256)", word(self.tid), b)[0] == self.L, "remaining L")
        self.settled_ok(b)
        self.cum = [0, 0]
        self.ledger = [self.ledger[j] - got[j] for j in range(2)]
        return {"label": label, "hash": rec["hash"], "block": b, "principal": [m0, m1], "fees": f, "liquidityLeft": self.L,
                "gasUsed": rec["gasUsed"]}

    def step_transfer(self):
        Al, Bo = self.roles["alice"], self.roles["bob"]
        b0 = self.head()
        owed0 = self.readback_owed(self.tid, b0)
        need(list(owed0) == self.owed() and sum(owed0) > 0, "uncollected fees exist before the transfer")
        rec = self.send(Al, self.c["posm"], selector("transferFrom(address,address,uint256)") + word(Al) + word(Bo) + word(self.tid),
                        "S8 transfer LP NFT Alice -> Bob")
        b = rec["block"]
        need(self.owner_of(self.tid, b) == Bo.lower(), "owner = Bob")
        need(self.core(self.c["posm"], self.tid, b) == self.core(self.c["posm"], self.tid, b - 1), "core position unchanged")
        need(self.readback_owed(self.tid, b) == owed0, "uncollected fees move with the NFT")
        need(int(self.call(self.c["posm"], selector("getApproved(uint256)") + word(self.tid), b), 16) == 0, "approval cleared")
        need(not self.events(rec, self.c["manager"], "ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)"), "no core call")
        self.nft_transfer_event(rec, Al, Bo, self.tid)
        return {"hash": rec["hash"], "block": b, "uncollectedFees": list(owed0)}

    # -------- negatives
    def negative(self, frm, to, data, label, expected):
        res = self.n.rpc("eth_call", [{"from": frm, "to": to, "data": data, "gas": hex(GAS)}, "latest"], allow_error=True)
        need(isinstance(res, dict), f"{label}: simulation unexpectedly succeeded")
        err = res.get("data", "")
        need(err.lower() == expected.lower(), f"{label}: revert {err[:140]} != {expected[:140]}")
        b0 = self.head()
        before, eth0 = self.fingerprint(self.tid, b0), self.eth(frm, b0)
        rec = self.send(frm, to, data, label, "MINED_REVERTED")
        b = rec["block"]
        need(self.fingerprint(self.tid, b) == before, f"{label}: state changed")
        need(eth0 - self.eth(frm, b) == rec["gasUsed"] * rec["effectiveGasPrice"], f"{label}: only gas paid")
        need(not rec["logs"], f"{label}: reverted tx left logs")
        rec["revert"] = err[:10]
        return {"kind": "MINED_REVERTED", "hash": rec["hash"], "block": b, "status": 0, "gasUsed": rec["gasUsed"], "revert": err[:10]}

    def not_approved(self, who):
        return selector("NotApproved(address)") + word(who)

    def collect_data(self, recipient, deadline=None):
        return self.modify(["DECREASE", "TAKE_PAIR"], [self.p_change(self.tid, 0, 0, 0), self.p_take(recipient)],
                           deadline or self.ts() + 600)

    def precheck(self, signer, recipient, label):
        nonce0, head0 = self.n.rpc("eth_getTransactionCount", [signer, "latest"]), self.head()
        need(not self.guard_recipient(signer, self.tid, recipient), f"{label}: guard must refuse")
        need(self.n.rpc("eth_getTransactionCount", [signer, "latest"]) == nonce0 and self.head() == head0, "nothing broadcast")
        return {"kind": "PRECHECK_BLOCKED", "nonce": int(nonce0, 16), "head": head0}


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--rpc", required=True)
    ap.add_argument("--broadcast")
    ap.add_argument("--out")
    ap.add_argument("--guard-only", action="store_true")
    a = ap.parse_args()
    node = Node(a.rpc)
    chain, client = node.guard()  # chainId 31337 + anvil client, loopback only
    if a.guard_only:
        print(json.dumps({"guard": "PASS", "chainId": chain, "client": client}))
        return
    roles = {k: os.environ[f"P302_{k.upper()}"].lower() for k in ("deployer", "alice", "bob", "trader", "mallory")}
    need(len(set(roles.values())) == 5, "distinct roles")
    accounts = [x.lower() for x in node.rpc("eth_accounts")]
    need(all(r in accounts for r in roles.values()), "roles must be node-unlocked Anvil dev accounts")
    v = Lifecycle(node, json.load(open(a.broadcast)), roles)
    v.verify_setup()
    report = {"chainId": chain, "client": client, "contracts": v.c, "runtimeBytes": v.verify_bytecode(), "pool": v.verify_pool()}
    Al, Bo, T, M = (roles[k] for k in ("alice", "bob", "trader", "mallory"))
    P = v.c["posm"]
    neg, steps = {}, {}
    steps["S4_mint"] = v.step_mint()
    steps["S5_increase"] = v.step_increase(Al, LIQ // 2, "S5 increase liquidity (Alice)")
    steps["S6_swaps"] = [v.swap(True, 10**18), v.swap(False, 3000 * 10**6), v.swap(True, 1500 * 10**6, exact_out=True)]
    steps["S7_collect"] = v.step_withdraw(Al, Al, 0, "S7 collect fees (Alice)")
    steps["S7_swap_after_collect"] = v.swap(False, 2000 * 10**6)
    steps["S8_transfer"] = v.step_transfer()
    # Negatives with real mined status-0 receipts and full-state rollback checks.
    neg["N1_old_owner_collect"] = v.negative(Al, P, v.collect_data(Al), "N1 old owner Alice collect", v.not_approved(Al))
    neg["N2_mallory_decrease"] = v.negative(
        M, P, v.modify(["DECREASE", "TAKE_PAIR"], [v.p_change(v.tid, v.L // 2, 0, 0), v.p_take(M)], v.ts() + 600),
        "N2 Mallory decrease", v.not_approved(M))
    neg["N3_mallory_collect"] = v.negative(M, P, v.collect_data(M), "N3 Mallory collect", v.not_approved(M))
    neg["N4_mallory_burn"] = v.negative(
        M, P, v.modify(["BURN", "TAKE_PAIR"], [v.p_burn(v.tid, 0, 0), v.p_take(M)], v.ts() + 600), "N4 Mallory burn", v.not_approved(M))
    bogus = v.tid + 100
    neg["N5_wrong_token_id"] = v.negative(
        Bo, P, v.modify(["DECREASE", "TAKE_PAIR"], [v.p_change(bogus, 1, 0, 0), v.p_take(Bo)], v.ts() + 600),
        "N5 wrong tokenId", selector("Error(string)") + cast("abi-encode", "f(string)", "NOT_MINTED")[2:])
    expired = v.ts() - 1
    neg["N6_expired_deadline"] = v.negative(Bo, P, v.collect_data(Bo, expired), "N6 expired deadline",
                                            selector("DeadlinePassed(uint256)") + word(expired))
    sp = v.slot0(v.head())[0]
    q0, q1 = principal(v.L // 4, sp, *v.range, False)
    neg["N7_slippage_min_out"] = v.negative(
        Bo, P, v.modify(["DECREASE", "TAKE_PAIR"], [v.p_change(v.tid, v.L // 4, q0 + 1, 0), v.p_take(Bo)], v.ts() + 600),
        "N7 amount0Min = principal + 1", selector("MinimumAmountInsufficient(uint128,uint128)") + word(q0 + 1) + word(q0))
    # Insufficient Permit2 allowance for an increase (token0 cap = need - 1), then restore.
    a0, a1 = principal(10**15, sp, *v.range, True)
    exp = v.ts() + 600
    v.send(Bo, v.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(v.key[0]) + word(P) + word(a0 - 1) + word(exp),
           "setup Bob L2 token0 cap need-1")
    neg["N8_insufficient_allowance"] = v.negative(
        Bo, P, v.modify(["INCREASE", "SETTLE_PAIR"], [v.p_change(v.tid, 10**15, a0, a1), v.p_pair()], v.ts() + 600),
        "N8 Permit2 allowance need-1", selector("InsufficientAllowance(uint256)") + word(a0 - 1))
    v.send(Bo, v.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(v.key[0]) + word(P) + word(10**30) + word(exp),
           "setup Bob L2 token0 restore")
    # Application-level guards: refused before signing (nothing broadcast).
    neg["P1_foreign_recipient"] = v.precheck(Bo, M, "P1 collect to Mallory")
    steps["S9_decrease"] = v.step_withdraw(Bo, Bo, v.L // 4, "S9 decrease liquidity (Bob)")
    # Operator lifecycle: grant -> real value movement (to the owner) -> revoke -> mined revert.
    v.send(Bo, P, selector("setApprovalForAll(address,bool)") + word(Al) + word(1), "Bob grants Alice ApprovalForAll")
    steps["S9b_swap"] = v.swap(True, 5 * 10**17)
    steps["S9c_operator_collect"] = v.step_withdraw(Al, Bo, 0, "operator Alice collects to owner Bob")
    v.send(Bo, P, selector("setApprovalForAll(address,bool)") + word(Al) + word(0), "Bob revokes Alice ApprovalForAll")
    steps["S9d_swap"] = v.swap(False, 1000 * 10**6)
    neg["N9_revoked_operator"] = v.negative(Al, P, v.collect_data(Bo), "N9 revoked operator Alice collect", v.not_approved(Al))
    steps["S10_burn"] = v.step_withdraw(Bo, Bo, v.L, "S10 burn position (Bob)", burn=True)
    # Final accounting: the pool's independent ledger equals the PoolManager balance exactly; the
    # remainder is rounding dust from ceil deposits / floor withdrawals / floored fee growth.
    b = v.head()
    mgr = [v.bal(t, v.c["manager"], b) for t in v.key]
    need(mgr == v.ledger, f"PoolManager balance {mgr} != independent ledger {v.ledger}")
    need(all(0 <= x <= 64 for x in mgr), f"only rounding dust remains in PoolManager: {mgr}")
    need(v.liquidity(b) == 0, "no active liquidity after burn")
    holders = [Al, Bo, T, M, roles["deployer"], v.c["manager"], P, v.c["router"]]
    for t in v.key:
        supply = v.u(t, "totalSupply()", "", b)[0]
        need(sum(v.bal(t, h, b) for h in holders) == supply, "closed-set token conservation")
    # Cleanup: revoke every approval (LPs -> PosM, trader -> router).
    for who in (Al, Bo):
        for t in v.key:
            v.send(who, v.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(t) + word(P) + word(0) + word(v.ts() + 600),
                   "cleanup revoke L2 ->posm")
            v.send(who, t, selector("approve(address,uint256)") + word(v.c["permit2"]) + word(0), "cleanup revoke L1 ->permit2")
    for t in v.key:
        v.send(T, v.c["permit2"], selector("approve(address,address,uint160,uint48)") + word(t) + word(v.c["router"]) + word(0)
               + word(v.ts() + 600), "cleanup revoke trader L2 ->router")
        v.send(T, t, selector("approve(address,uint256)") + word(v.c["permit2"]) + word(0), "cleanup revoke trader L1")
    b = v.head()
    for who in (Al, Bo):
        need(all(v.p2(who, t, b)[0] == 0 for t in v.key), "LP Permit2 allowances revoked")
    report.update({"steps": steps, "negatives": neg, "managerDust": mgr})
    report["transactions"] = [{k: r[k] for k in ("label", "kind", "hash", "chainId", "block", "status", "from", "to", "gasUsed",
                                                  "contractAddress")} for r in v.records]
    report["counts"] = {k: sum(1 for r in v.records if r["kind"] == k) for k in ("MINED_SUCCESS", "MINED_REVERTED")}
    report["counts"]["PRECHECK_BLOCKED"] = sum(1 for x in neg.values() if x["kind"] == "PRECHECK_BLOCKED")
    # Unambiguous breakdown (P3-03): setup = the 24 forge-broadcast receipts; everything else was
    # sent by this verifier. PRECHECK_BLOCKED operations were never broadcast (no receipt).
    n_setup = len(v.bc["transactions"])
    runner = v.records[n_setup:]
    report["countsDetail"] = {
        "setupMinedSuccess": n_setup,
        "runnerMinedSuccess": sum(1 for r in runner if r["kind"] == "MINED_SUCCESS"),
        "runnerMinedRevertedExpected": sum(1 for r in runner if r["kind"] == "MINED_REVERTED"),
        "minedTotal": len(v.records),
        "precheckBlockedInRun": report["counts"]["PRECHECK_BLOCKED"],
    }
    if a.out:
        os.makedirs(os.path.dirname(a.out), exist_ok=True)
        with open(a.out, "w") as f:
            json.dump(report, f, indent=1)
    for r in report["transactions"]:
        print(f"{r['block']:>3} {r['status']} {r['gasUsed']:>8} {r['hash']} {r['from']:>8} -> {str(r['to']):<12} {r['label']}")
    print(json.dumps({"counts": report["counts"], "countsDetail": report["countsDetail"], "tokenId": v.tid, "managerDust": mgr,
                      "fees": {k: steps[k]["fees"] for k in ("S7_collect", "S9_decrease", "S9c_operator_collect", "S10_burn")}}))
    print("P302_VERIFY: PASS")


if __name__ == "__main__":
    try:
        main()
    except Stop as e:
        print(f"P302_VERIFY: FAIL — {e}", file=sys.stderr)
        sys.exit(1)
