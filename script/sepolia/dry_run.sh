#!/usr/bin/env bash
# P7-3b DRY-RUN of script/sepolia/DeploySepolia.s.sol on a LOCAL Anvil FORK of Sepolia.
# - Signs nothing itself and holds no key: Anvil's own dev account is node-unlocked, forge gets
#   `--unlocked --sender <public Anvil dev address>`; every `--broadcast` goes to 127.0.0.1 only.
# - The Sepolia RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL, handed only to `anvil --fork-url`,
#   and never printed or stored; anvil output is passed through a URL filter and the saved logs are
#   scanned for any URL before the run is accepted.
# - Starts its OWN node on the first free loopback port from 8845; never reuses or kills a foreign one.
# - Evidence goes OUTSIDE the repo (LS_OUT_DIR, default ~/liqsentry-clean-checks/p7/p7-3b/dryrun).
# Steps: (0) simulation with a 0 gwei gas cap, (1) real run on the fork, (2) read-only checks plus
# small router swaps (simulated), (3) second run on the same fork: must STOP at the slot0 check,
# (4) a new LS_SALT_VERSION (the R2-L3 remedy knob) must give a fresh pool.
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=127.0.0.1
OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/dryrun}"
DEPLOY=script/sepolia/DeploySepolia.s.sol:DeploySepolia
CHECK=script/sepolia/CheckSepoliaDeployment.s.sol:CheckSepoliaDeployment

: "${LIQSENTRY_SEPOLIA_RPC_URL:?STOP: LIQSENTRY_SEPOLIA_RPC_URL is not set}"
mkdir -p "$OUT"
: >"$OUT/status.txt"
note() { echo "$*" | tee -a "$OUT/status.txt"; }

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
PORT=""
for candidate in $(seq 8845 1 8900); do
  if ! busy "$candidate"; then PORT=$candidate; break; fi
done
[ -n "$PORT" ] || { echo "STOP: no free loopback port in 8845-8900" >&2; exit 2; }
RPC="http://${HOST}:${PORT}"   # the ONLY endpoint any forge command below talks to

PIDS=()
cleanup() { for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT

wait_rpc() {
  for _ in $(seq 1 300); do
    cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && return 0
    sleep 0.2
  done
  echo "STOP: fork node did not start" >&2; exit 3
}

note "toolchain: $(forge --version | head -1) | $(anvil --version | head -1)"
note "== starting local Anvil fork on ${RPC} (chain-id 11155111, URL filtered from logs)"
anvil --host "$HOST" --port "$PORT" --chain-id 11155111 --silent \
  --fork-url "$LIQSENTRY_SEPOLIA_RPC_URL" \
  > >(sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/anvil.log") 2>&1 &
PIDS+=($!)
wait_rpc
CHAIN_ID=$(cast chain-id --rpc-url "$RPC")
[ "$CHAIN_ID" = "11155111" ] || { echo "STOP: chain id is $CHAIN_ID, expected 11155111" >&2; exit 4; }
FORK_BLOCK=$(cast block-number --rpc-url "$RPC")
SENDER=$(cast rpc eth_accounts --rpc-url "$RPC" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[0])")
note "chainId=$CHAIN_ID forkBlock=$FORK_BLOCK sender(anvil dev account 0, public)=$SENDER"
note "sender code length (hex chars, 2 = none): $(cast code "$SENDER" --rpc-url "$RPC" | wc -c) nonce=$(cast nonce "$SENDER" --rpc-url "$RPC")"

# shellcheck disable=SC1091
. script/sepolia/addresses_env.sh | tee -a "$OUT/status.txt"
. script/sepolia/addresses_env.sh >/dev/null

run_forge() { # LOGFILE ARGS... (simulation only: never passes --broadcast)
  local log="$1"; shift
  forge script "$@" --rpc-url "$RPC" --sender "$SENDER" >"$log" 2>&1 && return 0
  return $?
}

# ---- step 0: a 0 gwei cap must stop the script in simulation (no transaction is sent: no --broadcast)
note "== step 0: GAS_PRICE_CAP_GWEI=0, simulation only"
set +e
GAS_PRICE_CAP_GWEI=0 run_forge "$OUT/step0-gascap.log" "$DEPLOY"
RC0=$?
set -e
note "step0 exit=$RC0 (non-zero + GasPriceAboveCap expected when tx.gasprice > 0); GasPriceAboveCap in log: $(grep -c 'GasPriceAboveCap' "$OUT/step0-gascap.log" || true)"
note "step0 gasprice line: $(grep -m1 'gasprice(wei)=' "$OUT/step0-gascap.log" || echo 'none (script stopped before logging)')"
BLOCK_AFTER0=$(cast block-number --rpc-url "$RPC")
note "step0 blocks mined: $((BLOCK_AFTER0 - FORK_BLOCK)) (expected 0)"

# ---- step 1: first real run on the fork
note "== step 1: first run (--broadcast to ${RPC})"
set +e
forge script "$DEPLOY" --rpc-url "$RPC" --broadcast --unlocked --sender "$SENDER" --slow >"$OUT/run1.log" 2>&1
RC1=$?
set -e
note "step1 exit=$RC1"
[ "$RC1" = 0 ] || { tail -30 "$OUT/run1.log" >&2; echo "STOP: first run failed" >&2; exit 5; }
grep -q 'ONCHAIN EXECUTION COMPLETE & SUCCESSFUL' "$OUT/run1.log"
sed -n 's/^ *LS_MANIFEST_JSON //p' "$OUT/run1.log" >"$OUT/manifest-run1.json"
python3 -I -c "import json,sys;json.load(open(sys.argv[1]))" "$OUT/manifest-run1.json"
note "manifest saved: $OUT/manifest-run1.json (outside the repository)"
BLOCK_AFTER1=$(cast block-number --rpc-url "$RPC")
note "step1 blocks mined: $((BLOCK_AFTER1 - FORK_BLOCK))"

# receipts gas per transaction (hashes are NOT copied anywhere)
python3 -I -B - "broadcast/DeploySepolia.s.sol/${CHAIN_ID}/run-latest.json" >"$OUT/receipts-gas.txt" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
total = 0
for i, (t, r) in enumerate(zip(d["transactions"], d["receipts"])):
    g = int(r["gasUsed"], 16)
    total += g
    name = t.get("function") or t.get("contractName") or t.get("transactionType")
    print("tx%d %-40s gasUsed=%d status=%s" % (i, str(name)[:40], g, r["status"]))
print("total gasUsed=%d txs=%d" % (total, len(d["receipts"])))
PY
cat "$OUT/receipts-gas.txt" | tee -a "$OUT/status.txt"

# ---- step 2: read-only checks + simulated swaps
read_json() { python3 -I -c "import json,sys;d=json.load(open('$OUT/manifest-run1.json'));print(eval(sys.argv[1]))" "$1"; }
export LS_MOCK_WETH LS_MOCK_USDC LS_ADAPTER LS_HOOK LS_TOKEN_ID LS_SENDER
LS_MOCK_WETH=$(read_json "d['contracts']['mockWeth']")
LS_MOCK_USDC=$(read_json "d['contracts']['mockUsdc']")
LS_ADAPTER=$(read_json "d['contracts']['adapter']")
LS_HOOK=$(read_json "d['contracts']['hook']")
LS_TOKEN_ID=$(read_json "d['pool']['tokenId']")
LS_SENDER="$SENDER"
note "== step 2: CheckSepoliaDeployment (simulation only, no --broadcast)"
set +e
forge script "$CHECK" --rpc-url "$RPC" --sender "$SENDER" >"$OUT/check.log" 2>&1
RC2=$?
set -e
note "step2 exit=$RC2"
grep -E 'CHECK (PASS|FAIL)|CHECK RESULT|pool P18|pool liquidity|swap ' "$OUT/check.log" | tee -a "$OUT/status.txt" || true

# ---- step 3: second run on the SAME fork must stop at the slot0 check
note "== step 3: second run on the same fork (expected: STOP at slot0 check)"
BLOCK_BEFORE3=$(cast block-number --rpc-url "$RPC")
set +e
forge script "$DEPLOY" --rpc-url "$RPC" --broadcast --unlocked --sender "$SENDER" --slow >"$OUT/run2.log" 2>&1
RC3=$?
set -e
BLOCK_AFTER3=$(cast block-number --rpc-url "$RPC")
note "step3 exit=$RC3 blocks mined by the second run: $((BLOCK_AFTER3 - BLOCK_BEFORE3)) (expected 0)"
note "step3 RUNBOOK R2-L3 text in log: $(grep -c 'RUNBOOK R2-L3' "$OUT/run2.log" || true)"
grep -m3 -E 'STOP|RUNBOOK' "$OUT/run2.log" | tee -a "$OUT/status.txt" || true

# ---- step 4: the R2-L3 remedy knob: a new LS_SALT_VERSION gives a fresh set of addresses and a fresh PoolKey
note "== step 4: LS_SALT_VERSION=v2 on the same fork (expected: new addresses, new pool, success)"
set +e
LS_SALT_VERSION=v2 forge script "$DEPLOY" --rpc-url "$RPC" --broadcast --unlocked --sender "$SENDER" --slow >"$OUT/run3-v2.log" 2>&1
RC4=$?
set -e
sed -n 's/^ *LS_MANIFEST_JSON //p' "$OUT/run3-v2.log" >"$OUT/manifest-run3-v2.json"
note "step4 exit=$RC4; poolId differs from step 1: $(python3 -I -c "import json;a=json.load(open('$OUT/manifest-run1.json'));b=json.load(open('$OUT/manifest-run3-v2.json'));print(a['pool']['poolId']!=b['pool']['poolId'])" 2>/dev/null || echo n/a)"

# ---- hygiene of the saved evidence: no URL other than the local node
if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT"/*.log | grep -v -E "://${HOST}:" | grep -v '<url-filtered>' | grep -v -E 'https?://(book\.getfoundry\.sh|getfoundry\.sh|github\.com)' ; then
  echo "STOP: a non-local URL appears in the saved logs" >&2; exit 6
fi
note "evidence scan: no non-local URL in $OUT/*.log"
STOP_TEXT=$(grep -c 'RUNBOOK R2-L3' "$OUT/run2.log" || true)
note "SUMMARY step0=$RC0 step1=$RC1 step2=$RC2 step3=$RC3 (blocks=$((BLOCK_AFTER3 - BLOCK_BEFORE3)), stopText=$STOP_TEXT) step4=$RC4"
[ "$RC2" = 0 ] && [ "$RC3" != 0 ] && [ "$BLOCK_AFTER3" = "$BLOCK_BEFORE3" ] && [ "$STOP_TEXT" -ge 1 ] && [ "$RC4" = 0 ]
