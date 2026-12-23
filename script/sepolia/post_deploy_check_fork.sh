#!/usr/bin/env bash
# P7-3b part B (H3): fork test of scripts/post_deploy_check.py (the READ-ONLY post-deploy check).
# Self-review by the model family that wrote it, NOT an independent review.
#
# On a LOCAL Anvil fork of Sepolia (own node, first free loopback port from 8845, chain id 11155111):
#   1. NOT RUN when no node is available (exit 3, never a pass); bad usage is refused (exit 2).
#   2. --sources-only passes on the fresh fork (pre-deploy mode, nothing deployed yet).
#   3. the three-stage deploy (script/sepolia/deploy_stage.sh --local-fork: A, B, C, each with its typed
#      confirmation; Anvil's node-unlocked dev account signs; no key anywhere), the stage check after each stage
#      (22 / 31 rows) and the full check (38 rows) pass.
#   4. negative controls: wrong expected owner, wrong chain id in the manifest, broken schema.
#   5. deliberate breaks, each on an EVM snapshot, each expected to FAIL in exactly the right place
#      (the expected sets below were written BEFORE the first run), then reverted and re-checked green:
#        B1 hook maxAge immutable patched 7200 -> 3600   expect FAILED_IDS=H03,A03 (masked bytecode H02 stays PASS)
#        B2 adapter feed immutable pointed at a non-feed contract (Permit2)   expect A04,A07,P03
#        B3 pool sqrtPriceX96 moved +5% (the canonical price moves about 9-10%, direction depends on the
#           token order)   expect P03
#        B4 one NON-immutable byte of the real hook runtime code flipped (the trailing metadata length byte,
#           never executed)   expect H02 only (added after the first run; proves the digest check on real data)
# The RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL, handed only to `anvil --fork-url`, never printed or
# stored; anvil output passes a URL filter and the saved logs are scanned for any URL.
# Evidence goes OUTSIDE the repo (LS_OUT_DIR, default ~/liqsentry-clean-checks/p7/p7-3b/post-deploy-check-fork).
# Exit: 0 all assertions hold | 1 an assertion failed | 2 setup | 3 NOT RUN (no RPC variable) | 6 URL in logs.
set -uo pipefail
cd "$(dirname "$0")/../.."

HOST=127.0.0.1
OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/post-deploy-check-fork}"
CHECK="python3 -I scripts/post_deploy_check.py"

if [ -z "${LIQSENTRY_SEPOLIA_RPC_URL:-}" ]; then
  echo "NOT RUN: LIQSENTRY_SEPOLIA_RPC_URL is not set (this is not a pass)"
  exit 3
fi
mkdir -p "$OUT"
: >"$OUT/status.txt"
OK=0; BAD=0
note() { echo "$*" | tee -a "$OUT/status.txt"; }
expect() { # NAME ACTUAL EXPECTED
  if [ "$2" = "$3" ]; then OK=$((OK + 1)); note "  OK   $1 (= $3)"; else BAD=$((BAD + 1)); note "  FAIL $1: got '$2', expected '$3'"; fi
}
failed_ids() { sed -n 's/^FAILED_IDS=//p' "$1" | head -1; }

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
PORT=""
for candidate in $(seq 8845 1 8900); do
  if ! busy "$candidate"; then PORT=$candidate; break; fi
done
[ -n "$PORT" ] || { echo "STOP: no free loopback port in 8845-8900" >&2; exit 2; }
RPC="http://${HOST}:${PORT}"

PIDS=()
cleanup() { for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT

# ---- 1. NOT RUN and usage refusals (no node needed)
note "== 1. NOT RUN / usage"
env -u LIQSENTRY_SEPOLIA_RPC_URL $CHECK --sources-only >"$OUT/t1-notrun.txt" 2>&1; expect "no node => NOT RUN exit" "$?" "3"
$CHECK --rpc-url "$RPC" >"$OUT/t1-noargs.txt" 2>&1; expect "neither --manifest nor --sources-only => exit" "$?" "2"
$CHECK --sources-only --manifest README.md --rpc-url "$RPC" >"$OUT/t1-both.txt" 2>&1; expect "both modes => exit" "$?" "2"
$CHECK --manifest README.md --rpc-url "$RPC" >"$OUT/t1-inrepo.txt" 2>&1; expect "manifest inside the repo => exit" "$?" "2"
$CHECK --sources-only --rpc-url http://10.0.0.1:8545 >"$OUT/t1-nonlocal.txt" 2>&1; expect "non-loopback --rpc-url => exit" "$?" "2"
$CHECK --sources-only --rpc-url "$RPC" --signer x >"$OUT/t1-unknown.txt" 2>&1; expect "unknown option (no signer/key option exists) => exit" "$?" "2"

# ---- 2. node
wait_rpc() {
  for _ in $(seq 1 300); do
    cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && return 0
    sleep 0.2
  done
  echo "STOP: fork node did not start" >&2; exit 2
}
note "toolchain: $(forge --version | head -1) | $(anvil --version | head -1)"
note "== 2. local Anvil fork on ${RPC} (chain-id 11155111, URL filtered from logs)"
anvil --host "$HOST" --port "$PORT" --chain-id 11155111 --silent --max-persisted-states 0 \
  --fork-url "$LIQSENTRY_SEPOLIA_RPC_URL" \
  > >(sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/anvil.log") 2>&1 &
PIDS+=($!)
wait_rpc
[ "$(cast chain-id --rpc-url "$RPC")" = "11155111" ] || { echo "STOP: chain id is not 11155111" >&2; exit 2; }
SENDER=$(cast rpc eth_accounts --rpc-url "$RPC" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[0])")
note "forkBlock=$(cast block-number --rpc-url "$RPC") sender(anvil dev account 0, public)=$SENDER"

$CHECK --sources-only --rpc-url "$RPC" >"$OUT/t2-sources.txt" 2>&1; RC=$?
expect "sources-only on the fresh fork => exit" "$RC" "0"
expect "sources-only: FAILED_IDS empty" "$(failed_ids "$OUT/t2-sources.txt")" ""
expect "sources-only prints no deployed-contract rows (C/H/A/P)" "$(grep -c -E '^[CHAPB][0-9]{2} ' "$OUT/t2-sources.txt")" "0"

# ---- 3. the three-stage deploy on the fork (stage wrapper, typed confirmation, Anvil dev account), then the checks
. script/sepolia/addresses_env.sh >/dev/null
note "== 3. deploy (stages A, B, C through script/sepolia/deploy_stage.sh --local-fork) and the checks"
DD="$OUT/deploy"; rm -rf "$DD"; mkdir -p "$DD"
for st in A B C; do
  printf '%s\n' "APPROVE-$st-11155111" | script/sepolia/deploy_stage.sh --stage "$st" --local-fork "$PORT" --out "$DD" >"$OUT/deploy-$st.log" 2>&1
  expect "deploy stage $st exit" "$?" "0"
  $CHECK --manifest "$DD/manifest-$st.json" --stage "$st" --rpc-url "$RPC" >"$OUT/t3-stage-$st.txt" 2>&1
  expect "stage $st check exit" "$?" "0"
done
expect "stage A check: PASS rows" "$(grep -c -E '^[A-Z][0-9]{2} +PASS ' "$OUT/t3-stage-A.txt")" "22"
expect "stage B check: PASS rows" "$(grep -c -E '^[A-Z][0-9]{2} +PASS ' "$OUT/t3-stage-B.txt")" "31"
cp "$DD/manifest-C.json" "$OUT/manifest.json"
MAN="$OUT/manifest.json"

$CHECK --manifest "$MAN" --rpc-url "$RPC" >"$OUT/t3-full.txt" 2>&1; RC=$?
expect "full check after deploy => exit" "$RC" "0"
expect "full check: FAILED_IDS empty" "$(failed_ids "$OUT/t3-full.txt")" ""
expect "full check: number of PASS rows" "$(grep -c -E '^[A-Z][0-9]{2} +PASS ' "$OUT/t3-full.txt")" "38"

# ---- 4. negative controls
note "== 4. negative controls"
$CHECK --manifest "$MAN" --rpc-url "$RPC" --expect-owner 0x000000000000000000000000000000000000dEaD >"$OUT/t4-owner.txt" 2>&1; RC=$?
expect "wrong expected owner => exit" "$RC" "1"
expect "wrong expected owner => FAILED_IDS" "$(failed_ids "$OUT/t4-owner.txt")" "P05"
python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));d['chainId']=1;json.dump(d,open(sys.argv[2],'w'))" "$MAN" "$OUT/manifest-chain1.json"
$CHECK --manifest "$OUT/manifest-chain1.json" --rpc-url "$RPC" >"$OUT/t4-chain.txt" 2>&1; RC=$?
expect "manifest chainId 1 => exit" "$RC" "1"
expect "manifest chainId 1 => FAILED_IDS" "$(failed_ids "$OUT/t4-chain.txt")" "N01"
python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));d['schema']='other/1';json.dump(d,open(sys.argv[2],'w'))" "$MAN" "$OUT/manifest-schema.json"
$CHECK --manifest "$OUT/manifest-schema.json" --rpc-url "$RPC" >"$OUT/t4-schema.txt" 2>&1; expect "broken schema => exit" "$?" "4"

# ---- 5. deliberate breaks on snapshots
J() { python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print(eval(sys.argv[2]))" "$MAN" "$1"; }
HOOK=$(J "d['contracts']['hook']"); ADAPTER=$(J "d['contracts']['adapter']")
ART_HOOK=out/LiqSentryHook.sol/LiqSentryHook.json
ART_ADAPTER=out/ChainlinkOracleAdapter.sol/ChainlinkOracleAdapter.json

# patch_code ARTIFACT ADDRESS FROM_WORD_HEX(64) TO_WORD_HEX(64): rewrite ONLY immutable slots equal to FROM
patch_code() {
  python3 -I - "$1" "$2" "$3" "$4" "$RPC" <<'PY'
import json, subprocess, sys
art, addr, frm, to, rpc = sys.argv[1:6]
refs = [(r["start"], r["length"]) for v in json.load(open(art))["deployedBytecode"].get("immutableReferences", {}).values() for r in v]
out = subprocess.run(["cast", "code", addr, "--rpc-url", rpc], capture_output=True, text=True, check=True).stdout.strip()
code = bytearray(bytes.fromhex(out[2:]))
f, t, n = bytes.fromhex(frm), bytes.fromhex(to), 0
for s, l in refs:
    if l == 32 and bytes(code[s:s + 32]) == f:
        code[s:s + 32] = t
        n += 1
if n == 0:
    sys.exit("no immutable slot held the expected word")
print("0x" + code.hex())
PY
}
pad() { printf '%064x' "$1"; }
padaddr() { local a="${1#0x}"; printf '%024d%s' 0 "$(echo "$a" | tr 'A-F' 'a-f')"; }

run_break() { # NAME EXPECTED_IDS
  local name="$1" want="$2"
  $CHECK --manifest "$MAN" --rpc-url "$RPC" >"$OUT/t5-$name.txt" 2>&1; local rc=$?
  expect "$name: exit" "$rc" "1"
  expect "$name: FAILED_IDS" "$(failed_ids "$OUT/t5-$name.txt")" "$want"
}
snap() { cast rpc evm_snapshot --rpc-url "$RPC" | tr -d '"'; }
revert_to() {
  local ok
  ok=$(cast rpc evm_revert "$1" --rpc-url "$RPC")
  expect "revert snapshot $1" "$ok" "true"
  $CHECK --manifest "$MAN" --rpc-url "$RPC" >"$OUT/t5-after-$1.txt" 2>&1
  expect "after revert $1: full check exit" "$?" "0"
}

note "== 5. B1: hook maxAge immutable 7200 -> 3600"
S=$(snap)
NEW=$(patch_code "$ART_HOOK" "$HOOK" "$(pad 7200)" "$(pad 3600)") || { echo "STOP: B1 patch failed" >&2; exit 2; }
cast rpc anvil_setCode "$HOOK" "$NEW" --rpc-url "$RPC" >/dev/null
run_break B1-hook-maxAge "H03,A03"
grep -E '^H02 ' "$OUT/t5-B1-hook-maxAge.txt" | grep -q PASS && expect "B1: masked bytecode check H02 still PASS (values are checked by getters)" "PASS" "PASS" || expect "B1: masked bytecode check H02 still PASS" "not PASS" "PASS"
revert_to "$S"

note "== 5. B2: adapter feed immutable -> a non-feed contract"
S=$(snap)
FEED=$(. script/sepolia/addresses_env.sh >/dev/null; echo "$LS_CHAINLINK_ETH_USD")
NEW=$(patch_code "$ART_ADAPTER" "$ADAPTER" "$(padaddr "$FEED")" "$(padaddr "$LS_PERMIT2")") || { echo "STOP: B2 patch failed" >&2; exit 2; }
cast rpc anvil_setCode "$ADAPTER" "$NEW" --rpc-url "$RPC" >/dev/null
run_break B2-wrong-feed "A04,A07,P03"
revert_to "$S"

note "== 5. B4: one non-immutable byte of the hook runtime code flipped (trailing metadata byte)"
S=$(snap)
NEW=$(cast code "$HOOK" --rpc-url "$RPC" | python3 -I -c "import sys;h=sys.stdin.read().strip();print(h[:-2]+format(int(h[-2:],16)^1,'02x'))")
cast rpc anvil_setCode "$HOOK" "$NEW" --rpc-url "$RPC" >/dev/null
run_break B4-code-byte "H02"
revert_to "$S"

note "== 5. B3: pool sqrtPriceX96 +5% (state edit of the PoolManager slot0)"
S=$(snap)
read -r SLOT NEWVAL < <(python3 -I - "$MAN" "$RPC" "$LS_POOL_MANAGER" <<'PY'
import importlib.util, json, subprocess, sys
man, rpc, pm = sys.argv[1:4]
spec = importlib.util.spec_from_file_location("pdc", "scripts/post_deploy_check.py")
m = importlib.util.module_from_spec(spec); sys.modules["pdc"] = m; spec.loader.exec_module(m)
d = json.load(open(man)); c = d["contracts"]
lo, hi = sorted([c["mockWeth"], c["mockUsdc"]], key=lambda a: int(a, 16))
slot = m.pool_state_slot(m.pool_id(lo, hi, m.DYNAMIC_FEE_FLAG, m.EXPECT_SPACING, c["hook"]))
old = int(subprocess.run(["cast", "storage", pm, "0x%064x" % slot, "--rpc-url", rpc], capture_output=True, text=True, check=True).stdout.strip(), 16)
mask = (1 << 160) - 1
new = (old & ~mask) | ((old & mask) * 105 // 100)
print("0x%064x" % slot, "0x%064x" % new)
PY
)
cast rpc anvil_setStorageAt "$LS_POOL_MANAGER" "$SLOT" "$NEWVAL" --rpc-url "$RPC" >/dev/null
run_break B3-pool-price-off "P03"
grep -E '^P03 ' "$OUT/t5-B3-pool-price-off.txt" | cut -c1-200 | tee -a "$OUT/status.txt"
revert_to "$S"

# ---- 6. hygiene of the saved evidence: no URL other than the local node
if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT"/*.log "$OUT"/*.txt "$OUT"/*.json 2>/dev/null | grep -v -E "://${HOST}:" | grep -v '<url-filtered>' | grep -v -E 'https?://(book\.getfoundry\.sh|getfoundry\.sh|github\.com)'; then
  echo "STOP: a non-local URL appears in the saved evidence" >&2; exit 6
fi
note "evidence scan: no non-local URL in $OUT"
note "SUMMARY post-deploy check fork runner: $OK assertions OK, $BAD FAIL"
[ "$BAD" = 0 ]
