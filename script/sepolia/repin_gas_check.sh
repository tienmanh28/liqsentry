#!/usr/bin/env bash
# P7-4b (gate G1): rehearsal of the GAS MECHANISM of `repin.sh --execute` on a LOCAL Anvil FORK of Sepolia.
# Self-review by the model family that wrote it, NOT an independent review.
#
# WHAT THIS PROVES: the wrapper takes the gas limit of every re-pin transaction from the NODE (the node's answer, not forge's
# local simulation), prints the pending-transactions table with the gas source BEFORE any signing, and STOPS with nothing
# sent when the node says a transaction reverts (15), needs more than the per-transaction cap 16,777,216 (16), cannot be
# asked (14), or when the worst-case cost is above the budget (17); and that the typed chain-id gate comes after the table.
# WHAT THIS DOES NOT PROVE: any real Sepolia gas number. Anvil does not reproduce the real network's gas rules (the P7-4
# incident came from exactly that difference). The real gas of the re-pin is known only from asking the real node (read-only,
# docs/evidence) and from the Owner's real run.
#
# How: its own Anvil fork (chain 11155111) on 127.0.0.1; a loopback pass-through (scripts/gas_proxy.py) in front of it that
# makes "the node" answer something different from forge's local simulation; repin.sh is run with --rpc-url on the proxy and
# --unlocked (Anvil's own dev account, no key). Nothing goes to any network except the read-only fork-url of the fork.
# Every scenario is reverted with evm_revert, so each starts from the same forked state.
#
# RED-BEFORE-GREEN: `--against REV` runs the same scenarios against `script/sepolia/repin.sh` as it was at git revision REV
# (the unpatched wrapper); it must FAIL the scenarios that the patch fixes. The default (no --against) tests the working tree.
#
# Needs: LIQSENTRY_SEPOLIA_RPC_URL (handed only to `anvil --fork-url`, never printed or stored), a deploy manifest outside
# the repo (LS_MANIFEST, default ~/liqsentry-clean-checks/p7/p7-4/deploy/manifest-C.json).
# Exit: 0 all scenarios as expected, 1 at least one FAIL, 3 NOT RUN (no RPC, or the pool is already at the oracle price).
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO=$PWD

AGAINST=""
while [ $# -gt 0 ]; do
  case "$1" in
    --against) AGAINST="${2:-}"; shift 2 ;;
    *) echo "STOP: unknown option '$1'" >&2; exit 2 ;;
  esac
done

HOST=127.0.0.1
OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-4/b/g1/gas-check${AGAINST:+-red}}"
MANIFEST="${LS_MANIFEST:-$HOME/liqsentry-clean-checks/p7/p7-4/deploy/manifest-C.json}"
REPIN=script/sepolia/repin.sh
MAX_IN=1000000000000000000000   # 1e21 raw units of the input token: the demo tokens are public-mint mocks, this is only a cap

[ -n "${LIQSENTRY_SEPOLIA_RPC_URL:-}" ] || { echo "NOT RUN: LIQSENTRY_SEPOLIA_RPC_URL is not set (this is not a pass)"; exit 3; }
[ -f "$MANIFEST" ] || { echo "NOT RUN: manifest not found (LS_MANIFEST)"; exit 3; }
mkdir -p "$OUT"
: >"$OUT/status.txt"
note() { echo "$*" | tee -a "$OUT/status.txt"; }
FAILS=0
expect() { # LABEL WANTED GOT
  if [ "$2" = "$3" ]; then note "  OK   $1 (got $3)"; else note "  FAIL $1 (wanted $2, got $3)"; FAILS=$((FAILS + 1)); fi
}
expect_grep() { # LABEL PATTERN FILE
  if grep -q -E -- "$2" "$3"; then note "  OK   $1 (output has: $2)"; else note "  FAIL $1 (output lacks: $2)"; FAILS=$((FAILS + 1)); fi
}
expect_nogrep() { # LABEL PATTERN FILE
  if grep -q -E -- "$2" "$3"; then note "  FAIL $1 (output has: $2)"; FAILS=$((FAILS + 1)); else note "  OK   $1 (output lacks: $2)"; fi
}

# the wrapper under test: the working tree, or a copy of an older revision placed next to it (it cd's to ../.. of itself)
if [ -n "$AGAINST" ]; then
  git cat-file -e "$AGAINST:$REPIN" 2>/dev/null || { echo "STOP: $AGAINST has no $REPIN" >&2; exit 2; }
  UNDER="script/sepolia/.repin-under-test.$$.sh"
  git show "$AGAINST:$REPIN" >"$UNDER"
  chmod +x "$UNDER"
else
  UNDER="$REPIN"
fi

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
free_port() { # FROM
  local c
  for c in $(seq "$1" 1 $(($1 + 60))); do if ! busy "$c"; then echo "$c"; return 0; fi; done
  return 1
}
PIDS=()
PROXY_PID=""
cleanup() {
  for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done
  [ -z "$PROXY_PID" ] || kill "$PROXY_PID" 2>/dev/null || true
  if [ -n "$AGAINST" ]; then rm -f -- "$UNDER"; fi
}
trap cleanup EXIT

PORT=$(free_port 8845) || { echo "STOP: no free loopback port" >&2; exit 2; }
ANVIL="http://${HOST}:${PORT}"
note "toolchain: $(forge --version | head -1) | $(anvil --version | head -1)"
note "wrapper under test: ${AGAINST:+git revision $AGAINST (RED run: the scenarios the patch fixes must FAIL)}${AGAINST:-working tree}"
note "== own Anvil fork of Sepolia on ${ANVIL} (chain-id 11155111, URL never printed)"
anvil --host "$HOST" --port "$PORT" --chain-id 11155111 --silent --max-persisted-states 0 --fork-url "$LIQSENTRY_SEPOLIA_RPC_URL" \
  > >(sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/anvil.log") 2>&1 &
PIDS+=($!)
for _ in $(seq 1 300); do cast chain-id --rpc-url "$ANVIL" >/dev/null 2>&1 && break; sleep 0.2; done
[ "$(cast chain-id --rpc-url "$ANVIL")" = 11155111 ] || { echo "STOP: the fork is not chain 11155111" >&2; exit 4; }
SENDER=$(python3 -I -c "import json,sys;print(json.loads(sys.argv[1])[0])" "$(cast rpc eth_accounts --rpc-url "$ANVIL")")
note "sender (Anvil dev account 0, public, node-unlocked, no key) = $SENDER"

start_proxy() { # NAME ARGS...   -> PROXY (url) and PLOGF (request log)
  local name=$1; shift
  PLOGF="$OUT/proxy-$name.jsonl"; : >"$PLOGF"
  local pp; pp=$(free_port $((PORT + 1)))
  python3 -I -B scripts/gas_proxy.py --listen-port "$pp" --upstream "$ANVIL" --log "$PLOGF" "$@" &
  PROXY_PID=$!
  PROXY="http://${HOST}:${pp}"
  for _ in $(seq 1 100); do cast chain-id --rpc-url "$PROXY" >/dev/null 2>&1 && return 0; sleep 0.1; done
  echo "STOP: the pass-through did not start" >&2; exit 3
}
stop_proxy() { [ -z "$PROXY_PID" ] || { kill "$PROXY_PID" 2>/dev/null || true; wait "$PROXY_PID" 2>/dev/null || true; PROXY_PID=""; }; }
blk() { cast block-number --rpc-url "$ANVIL"; }
nonce() { cast nonce "$SENDER" --rpc-url "$ANVIL"; }

# one scenario: LABEL STDIN_TEXT PROXY_ARGS... -- WRAPPER_ARGS...   (RC = the wrapper's exit status, SOUT = its whole output)
scenario() {
  local label=$1 stdin_text=$2; shift 2
  local pargs=() wargs=()
  while [ $# -gt 0 ] && [ "$1" != "--" ]; do pargs+=("$1"); shift; done
  shift
  wargs=("$@")
  SNAP=$(python3 -I -c "import json,sys;print(json.loads(sys.argv[1]))" "$(cast rpc evm_snapshot --rpc-url "$ANVIL")")
  B0=$(blk); N0=$(nonce)
  start_proxy "$label" "${pargs[@]+"${pargs[@]}"}"
  local i
  for i in "${!wargs[@]}"; do wargs[$i]="${wargs[$i]//@PROXY@/$PROXY}"; done
  SOUT="$OUT/$label.out"
  set +e
  printf '%s\n' "$stdin_text" | env "${SCEN_ENV[@]}" LS_OUT_DIR="$OUT/repin-$label" "$UNDER" --manifest "$MANIFEST" "${wargs[@]}" >"$SOUT" 2>&1
  RC=$?
  set -e
  B1=$(blk); N1=$(nonce)
  SENT_TXS=$((N1 - N0))
  stop_proxy
  note "-- $label: exit $RC, transactions sent from the dev account: $SENT_TXS (blocks $B0 -> $B1)"
}
revert() { cast rpc evm_revert "$SNAP" --rpc-url "$ANVIL" >/dev/null; }

# the wrapper is pointed at the proxy (@PROXY@ is filled in by scenario()); the real-network variable is removed from ITS environment
EXEC=(--execute --chain-id 11155111 --max-in "$MAX_IN" --unlocked --sender "$SENDER" --rpc-url @PROXY@)
SCEN_ENV=(-u LIQSENTRY_SEPOLIA_RPC_URL)

# the limits actually sent (gas field of each transaction mined from the dev account after block $1), space separated
sent_limits() {
  python3 -I - "$ANVIL" "$1" "$SENDER" <<'PY'
import json, sys, urllib.request
url, b0, sender = sys.argv[1], int(sys.argv[2]), sys.argv[3].lower()
def rpc(m, p):
    r = urllib.request.Request(url, json.dumps({"jsonrpc": "2.0", "id": 1, "method": m, "params": p}).encode(), {"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(r).read())["result"]
out = []
for n in range(b0 + 1, int(rpc("eth_blockNumber", []), 16) + 1):
    for t in rpc("eth_getBlockByNumber", [hex(n), True])["transactions"]:
        if t["from"].lower() == sender:
            out.append(int(t["gas"], 16))
print(" ".join(map(str, out)))
PY
}
# the node-gas table of a scenario (JSON written by node_gas.py next to the wrapper's logs)
njson() { ls -1 "$OUT/repin-$1"/repin-*-node-gas.json 2>/dev/null | tail -1; }
# the eth_estimateGas answers the pass-through gave (one per line)
estimates() { python3 -I -c "
import json,sys
for l in open(sys.argv[1]):
    d=json.loads(l)
    if d['m']=='eth_estimateGas': print(d['v'])" "$1"; }

# ---------------------------------------------------------------- S0: the pool must be off the oracle price
note "== S0 read-only plan through the pass-through (the pool must need a pull; otherwise this run is NOT RUN)"
start_proxy S0
set +e
env -u LIQSENTRY_SEPOLIA_RPC_URL LS_OUT_DIR="$OUT/repin-S0" "$UNDER" --manifest "$MANIFEST" --rpc-url "$PROXY" >"$OUT/S0.out" 2>&1
RC=$?
set -e
stop_proxy
expect "S0 read-only plan exits 0" 0 "$RC"
if ! grep -q 'action=pull' "$OUT/S0.out"; then
  note "NOT RUN: the plan does not say action=pull (the live oracle moved the price within the threshold of the pool). Not a pass."
  exit 3
fi
note "  plan: $(grep -o 'deviationBps=[0-9a-z]*' "$OUT/S0.out" | head -1) $(grep -o 'action=[a-z]*' "$OUT/S0.out" | head -1) $(grep -o 'zeroForOne=[a-z]*' "$OUT/S0.out" | head -1)"

# ---------------------------------------------------------------- S1: the limits follow the node
note "== S1 the node says TWICE the gas that forge's local simulation says: every limit sent must be the NODE's answer x1.30, and the table must come first"
scenario S1 "" --gas-mult 2 -- "${EXEC[@]}"
expect "S1 exit 0" 0 "$RC"
expect_grep "S1 table with the re-pin heading" 'PENDING TRANSACTIONS, re-pin \(stage R\)' "$SOUT"
expect_grep "S1 table names the gas source" 'source: node' "$SOUT"
expect_grep "S1 the pull happened" '^RESULT pulled' "$SOUT"
expect_grep "S1 the pool is back within the threshold" 'EXECUTE OK' "$SOUT"
T=$(grep -n 'PENDING TRANSACTIONS' "$SOUT" | head -1 | cut -d: -f1 || true); R=$(grep -n '^RESULT pulled' "$SOUT" | head -1 | cut -d: -f1 || true)
if [ -n "$T" ] && [ -n "$R" ] && [ "$T" -lt "$R" ]; then note "  OK   S1 the table (line $T) is printed before the signer's result (line $R)"; else note "  FAIL S1 table-before-signing (table line '${T:-none}', result line '${R:-none}')"; FAILS=$((FAILS + 1)); fi
NJ=$(njson S1 || true)
if [ -n "$NJ" ]; then
  SENT=$(sent_limits "$B0"); EST=$(estimates "$PLOGF")
  VERDICT=$(python3 -I - "$NJ" "$SENT" "$EST" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
sent = [int(x) for x in sys.argv[2].split()]
est = [int(x) for x in sys.argv[3].split()]
n = len(d["txs"])
est = est[-n:] if len(est) >= n else est
bad = []
if len(sent) != n:
    bad.append("sent %d transactions, the table lists %d" % (len(sent), n))
elif len(est) != n:
    bad.append("the node was asked for %d estimates, wanted %d (forge did not ask the node for each transaction)" % (len(est), n))
else:
    for i, (s_, e_, t) in enumerate(zip(sent, est, d["txs"]), 1):
        want = e_ * 130 // 100
        if s_ != want:
            bad.append("tx %d: limit sent %d != node estimate %d x1.30 = %d" % (i, s_, e_, want))
        if not (s_ > 1.5 * t["local_sim_gas"]):
            bad.append("tx %d: limit sent %d is not clearly above forge's local number %d (it did not follow the node)" % (i, s_, t["local_sim_gas"]))
        if t["source"] != "node":
            bad.append("tx %d: table source %r" % (i, t["source"]))
print("OK limits sent = node estimate x1.30 for all %d transactions (first/last: %d / %d; forge local number first: %d)" % (n, sent[0], sent[-1], d["txs"][0]["local_sim_gas"]) if not bad else "FAIL " + "; ".join(bad))
PY
)
  if [ "${VERDICT%% *}" = OK ]; then note "  $VERDICT"; else note "  $VERDICT"; FAILS=$((FAILS + 1)); fi
else
  note "  FAIL S1 no node-gas table was written"; FAILS=$((FAILS + 1))
fi
revert

# ---------------------------------------------------------------- S2: the node answers as forge does (nothing exaggerated)
note "== S2 the pass-through changes nothing: the normal case works, limits = node estimate x1.30"
scenario S2 "" -- "${EXEC[@]}"
expect "S2 exit 0" 0 "$RC"
expect_grep "S2 the pool is back within the threshold" 'EXECUTE OK' "$SOUT"
SENT=$(sent_limits "$B0"); EST=$(estimates "$PLOGF" | tail -n "$SENT_TXS" | tr '\n' ' ')
OKS=$(python3 -I - "$SENT" "$EST" <<'PY'
import sys
s = [int(x) for x in sys.argv[1].split()]; e = [int(x) for x in sys.argv[2].split()]
print("yes" if s and len(s) == len(e) and all(a == b * 130 // 100 for a, b in zip(s, e)) else "no (sent %s, estimates %s)" % (s, e))
PY
)
expect "S2 limits sent = node estimate x1.30" yes "$OKS"
revert

# ---------------------------------------------------------------- the STOP branches: nothing may be sent
stop_case() { # LABEL WANTED_RC PATTERN PROXY_ARG...
  local label=$1 want=$2 pat=$3; shift 3
  scenario "$label" "" "$@" -- "${EXEC[@]}"
  expect "$label exit code" "$want" "$RC"
  expect "$label NOTHING sent (dev-account nonce unchanged)" 0 "$SENT_TXS"
  expect "$label no block mined" "$B0" "$B1"
  expect_grep "$label says why" "$pat" "$SOUT"
  expect_nogrep "$label did not reach the signer" '^RESULT pulled|EXECUTE OK|EXECUTE DONE' "$SOUT"
  revert
}
note "== S3 a transaction REVERTS on the node (call 3 of the sequence)"
stop_case S3 15 'REVERTS on the node' --sim-revert 3
note "== S4 a transaction needs more than the per-transaction cap 16,777,216 (node gasUsed 13,000,000 x1.30 = 16,900,000)"
stop_case S4 16 'per-transaction cap' --sim-used 1:13000000
note "== S5 worst-case cost above the budget (gas price 3 gwei; the fork total is ~1.9M gas, so the budget is lowered to 0.005 ETH with LS_GAS_BUDGET_ETH)"
SCEN_ENV=(-u LIQSENTRY_SEPOLIA_RPC_URL LS_GAS_BUDGET_ETH=0.005)
stop_case S5 17 'above the budget' --gas-price 3000000000
SCEN_ENV=(-u LIQSENTRY_SEPOLIA_RPC_URL)
note "== S5b gas price above the 5 gwei cap (the script's own GasPriceAboveCap, which stops at the simulation, before the table): nothing sent"
stop_case S5b 10 'GasPriceAboveCap' --gas-price 10000000000
note "== S6 the node cannot be asked (no eth_simulateV1): refuse to sign with a local number"
stop_case S6 14 'could not be asked' --sim-error

# ---------------------------------------------------------------- S7: the typed chain-id gate (the real-network path: LIQSENTRY_SEPOLIA_RPC_URL, --account)
# The signer here is a keystore NAME that does not exist and forge's keystore folder is an empty temporary one: no key and no
# keystore is read. --unlocked is refused for a non-loopback path, so this is the only way to run the gate itself.
note "== S7 typed chain-id gate (real-network path), a WRONG answer: table first, then the prompt, nothing sent"
SCEN_ENV=(-u LIQSENTRY_SEPOLIA_RPC_URL ETH_KEYSTORE_DIR="$OUT/no-keystores")
mkdir -p "$OUT/no-keystores"
GATE=(--execute --chain-id 11155111 --max-in "$MAX_IN" --account harness-no-such-keystore --sender "$SENDER")
scenario S7a "no" -- "${GATE[@]}"   # first: without LIQSENTRY_SEPOLIA_RPC_URL -> NOT RUN 3 (control: the wrapper does not fall back to anything)
expect "S7a no node variable: NOT RUN" 3 "$RC"
expect "S7a nothing sent" 0 "$SENT_TXS"
revert
gate_case() { # LABEL ANSWER
  local label=$1 ans=$2
  SNAP=$(python3 -I -c "import json,sys;print(json.loads(sys.argv[1]))" "$(cast rpc evm_snapshot --rpc-url "$ANVIL")")
  B0=$(blk); N0=$(nonce)
  start_proxy "$label"
  SOUT="$OUT/$label.out"
  set +e
  printf '%s\n' "$ans" | env LIQSENTRY_SEPOLIA_RPC_URL="$PROXY" ETH_KEYSTORE_DIR="$OUT/no-keystores" LS_OUT_DIR="$OUT/repin-$label" \
    "$UNDER" --manifest "$MANIFEST" "${GATE[@]}" >"$SOUT" 2>&1
  RC=$?
  set -e
  SENT_TXS=$(( $(nonce) - N0 )); B1=$(blk)
  stop_proxy
  note "-- $label: exit $RC, transactions sent: $SENT_TXS"
}
gate_case S7b "no"
expect "S7b exit 1 (not confirmed)" 1 "$RC"
expect_grep "S7b the gate asked for the chain id" 'Type the chain id \(11155111\) to confirm' "$SOUT"
expect_grep "S7b says nothing was sent" 'not confirmed; nothing was sent' "$SOUT"
expect "S7b nothing sent" 0 "$SENT_TXS"
T=$(grep -n 'PENDING TRANSACTIONS' "$SOUT" | head -1 | cut -d: -f1 || true); Q=$(grep -n 'Type the chain id' "$SOUT" | head -1 | cut -d: -f1 || true)
if [ -n "$T" ] && [ -n "$Q" ] && [ "$T" -lt "$Q" ]; then note "  OK   S7b the table (line $T) comes before the typed gate (line $Q)"; else note "  FAIL S7b table-before-gate (table '${T:-none}', gate '${Q:-none}')"; FAILS=$((FAILS + 1)); fi
revert
note "== S7c the RIGHT answer passes the gate and reaches the signer step (which stops: that keystore does not exist), nothing sent"
gate_case S7c "11155111"
expect_nogrep "S7c did not stop at the gate" 'not confirmed' "$SOUT"
expect_grep "S7c reached the signer step and it failed" 'EXECUTE FAILED' "$SOUT"
expect "S7c nothing sent" 0 "$SENT_TXS"
revert

# ---------------------------------------------------------------- hygiene of what this run saved
note "== hygiene: no URL in the saved output of the wrapper or the proxy log"
if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT"/*.out "$OUT"/repin-* "$OUT"/proxy-*.jsonl 2>/dev/null | grep -v -E '<url-filtered>|127\.0\.0\.1'; then
  note "  FAIL a URL is in the saved output"; FAILS=$((FAILS + 1))
else
  note "  OK   no URL other than loopback appears in the saved output"
fi

echo
if [ "$FAILS" = 0 ]; then
  note "REPIN GAS CHECK: ALL SCENARIOS AS EXPECTED${AGAINST:+ (this was the RED run: that means the old wrapper is NOT distinguished: investigate)} | mechanism only, Anvil does not prove real gas numbers"
  exit 0
fi
note "REPIN GAS CHECK: $FAILS FAILED EXPECTATION(S)${AGAINST:+ (RED run: failures are EXPECTED here, they are what the patch fixes)}"
exit 1
