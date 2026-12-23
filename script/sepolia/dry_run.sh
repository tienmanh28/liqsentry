#!/usr/bin/env bash
# P7-3b part C: REHEARSAL of the three-stage deploy (A -> B -> C) on a LOCAL Anvil FORK of Sepolia.
# - Drives script/sepolia/deploy_stage.sh in --local-fork mode only; signs nothing itself and holds no key:
#   Anvil's own dev accounts are node-unlocked, every transaction goes to 127.0.0.1.
# - The Sepolia RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL, handed only to `anvil --fork-url`, and never
#   printed or stored; anvil output is URL-filtered and the saved logs are scanned for any URL at the end.
# - Starts its OWN node on the first free loopback port from 8845; never reuses or kills a foreign one.
# - Evidence goes OUTSIDE the repo (LS_OUT_DIR, default ~/liqsentry-clean-checks/p7/p7-3b/c1).
# Order of work and the DELIBERATE BREAKS (each one must STOP without sending anything):
#   O1-O5  offline argument/mode checks (no node needed beyond the fork already running)
#   X0     gas cap 0 gwei                        -> simulation STOPs (GasPriceAboveCap)
#   X6     worst-case cost above LS_GAS_BUDGET_ETH -> STOP 17 BEFORE the confirmation, nothing mined (gas comes from the node)
#   X1     stage B before stage A                -> STOP (no manifest; and, at script level, ManifestMissing)
#   A      stage A, then H3 --stage A
#   X5a    stage A again                         -> intentional read-only no-op
#   X4     stage B with a WRONG confirmation     -> nothing sent
#   X2a/b  stage B with an edited manifest       -> STOP by on-chain verification (no code / wrong getters)
#   B      stage B, then H3 --stage B
#   X5b    stage B again                         -> intentional read-only no-op
#   X3     pool initialised first by ANOTHER account at a bad price (snapshot, then reverted) -> stage C STOPs, R2-L3
#   C      stage C, then H3 --stage C and the full H3 (38 rows)
#   X5c    stage C again                         -> STOP (pool exists, R2-L3)
#   CHK    CheckSepoliaDeployment (read-only) and LS_SALT_VERSION=v2 (the R2-L3 remedy knob): a fresh A,B,C
# Self-review by the model family that wrote it, NOT an independent review.
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=127.0.0.1
OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/c1}"
DEPLOY=script/sepolia/DeploySepolia.s.sol:DeploySepolia
CHECK=script/sepolia/CheckSepoliaDeployment.s.sol:CheckSepoliaDeployment
STAGE_SH=script/sepolia/deploy_stage.sh
H3="python3 -I scripts/post_deploy_check.py"

: "${LIQSENTRY_SEPOLIA_RPC_URL:?STOP: LIQSENTRY_SEPOLIA_RPC_URL is not set}"
mkdir -p "$OUT"
: >"$OUT/status.txt"
note() { echo "$*" | tee -a "$OUT/status.txt"; }
FAILS=0
expect() { # LABEL WANTED GOT
  if [ "$2" = "$3" ]; then note "  OK   $1 (got $3)"; else note "  FAIL $1 (wanted $2, got $3)"; FAILS=$((FAILS + 1)); fi
}
expect_nz() { # LABEL GOT (must be non-zero)
  if [ "$2" != 0 ]; then note "  OK   $1 (exit $2)"; else note "  FAIL $1 (wanted non-zero exit, got 0)"; FAILS=$((FAILS + 1)); fi
}
expect_grep() { # LABEL PATTERN FILE
  if grep -q -E -- "$2" "$3"; then note "  OK   $1 (log has: $2)"; else note "  FAIL $1 (log lacks: $2)"; FAILS=$((FAILS + 1)); fi
}

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
PORT=""
for candidate in $(seq 8845 1 8900); do
  if ! busy "$candidate"; then PORT=$candidate; break; fi
done
[ -n "$PORT" ] || { echo "STOP: no free loopback port in 8845-8900" >&2; exit 2; }
RPC="http://${HOST}:${PORT}"   # the ONLY endpoint any command below talks to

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
blk() { cast block-number --rpc-url "$RPC"; }

note "toolchain: $(forge --version | head -1) | $(anvil --version | head -1)"
note "== starting local Anvil fork on ${RPC} (chain-id 11155111, URL filtered from logs)"
anvil --host "$HOST" --port "$PORT" --chain-id 11155111 --silent --max-persisted-states 0 \
  --fork-url "$LIQSENTRY_SEPOLIA_RPC_URL" \
  > >(sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/anvil.log") 2>&1 &
PIDS+=($!)
wait_rpc
CHAIN_ID=$(cast chain-id --rpc-url "$RPC")
[ "$CHAIN_ID" = "11155111" ] || { echo "STOP: chain id is $CHAIN_ID, expected 11155111" >&2; exit 4; }
FORK_BLOCK=$(blk)
ACCTS=$(cast rpc eth_accounts --rpc-url "$RPC")
SENDER=$(python3 -I -c "import json,sys;print(json.loads(sys.argv[1])[0])" "$ACCTS")
OTHER=$(python3 -I -c "import json,sys;print(json.loads(sys.argv[1])[1])" "$ACCTS")
note "chainId=$CHAIN_ID forkBlock=$FORK_BLOCK sender(anvil dev account 0, public)=$SENDER other(account 1, public)=$OTHER"

# shellcheck disable=SC1091
. script/sepolia/addresses_env.sh | tee -a "$OUT/status.txt"
. script/sepolia/addresses_env.sh >/dev/null

D="$OUT/deploy"; rm -rf "$D"; mkdir -p "$D"
run_stage() { # LABEL STAGE CONFIRMATION [wrapper args...]; env for the wrapper is inherited
  local label=$1 stage=$2 confirm=$3; shift 3
  set +e
  printf '%s\n' "$confirm" | "$STAGE_SH" --stage "$stage" --local-fork "$PORT" --out "$D" "$@" >"$OUT/$label.log" 2>&1
  RC=$?
  set -e
  return 0
}
h3() { # LABEL ARGS...
  local label=$1; shift
  set +e
  $H3 --rpc-url "$RPC" "$@" >"$OUT/$label.log" 2>&1
  RC=$?
  set -e
  grep -E '^(Result|RESULT|[0-9]+ (checks|rows)|.*checks:)' "$OUT/$label.log" | tail -2 | tee -a "$OUT/status.txt" || true
  return 0
}
rows() { grep -c -E '^ *(N|S|C|B|H|A|P)[0-9]{2} ' "$1" || true; }
count_pass() { grep -c -E '^ *(N|S|C|B|H|A|P)[0-9]{2} +PASS' "$1" || true; }

# ---------------------------------------------------------------------------------------------- offline
note "== O: argument and mode checks (nothing is sent)"
set +e
"$STAGE_SH" >/dev/null 2>&1; expect "O1 no arguments" 2 $?
"$STAGE_SH" --stage D --local-fork "$PORT" >/dev/null 2>&1; expect "O2 unknown stage" 2 $?
"$STAGE_SH" --stage A --local-fork "$PORT" --account somename >/dev/null 2>&1; expect "O3 local and real mode mixed" 2 $?
"$STAGE_SH" --stage A --local-fork "$PORT" --out "$PWD/inside-repo" >/dev/null 2>&1; expect "O4 --out inside the repository" 2 $?
"$STAGE_SH" --stage A --account somename --sender "$SENDER" </dev/null >"$OUT/o5-real-no-tty.log" 2>&1; expect "O5 real mode without a terminal" 2 $?
"$STAGE_SH" --stage A --local-fork "$PORT" --yes >/dev/null 2>&1; expect "O6 there is no skip flag (--yes)" 2 $?
"$STAGE_SH" --stage A --local-fork "$PORT" --force >/dev/null 2>&1; expect "O7 there is no skip flag (--force)" 2 $?
set -e
expect_grep "O5 message" 'interactive terminal' "$OUT/o5-real-no-tty.log"
[ ! -e "$PWD/inside-repo" ] || { note "  FAIL O4 created a directory inside the repository"; FAILS=$((FAILS + 1)); }

# ---------------------------------------------------------------------------------------------- X0
note "== X0: GAS_PRICE_CAP_GWEI=0 (simulation must STOP, nothing mined)"
B0=$(blk)
GAS_PRICE_CAP_GWEI=0 run_stage x0-gascap A "APPROVE-A-11155111"
expect "X0 exit (10 = simulation failed)" 10 "$RC"
expect_grep "X0 reason" 'GasPriceAboveCap' "$OUT/x0-gascap.log"
expect "X0 blocks mined" 0 "$(( $(blk) - B0 ))"
[ ! -e "$D/manifest-A.json" ] || { note "  FAIL X0 wrote a manifest"; FAILS=$((FAILS + 1)); }

# ---------------------------------------------------------------------------------------------- X6
note "== X6: worst-case cost above the budget (LS_GAS_BUDGET_ETH tiny): STOP before the confirmation, nothing mined"
B0=$(blk)
LS_GAS_BUDGET_ETH=0.000000001 run_stage x6-budget A "APPROVE-A-11155111"
expect "X6 exit (17 = budget exceeded)" 17 "$RC"
expect_grep "X6 reason" 'above the budget' "$OUT/x6-budget.log"
expect_grep "X6 limits come from the node" 'source: node' "$OUT/x6-budget.log"
expect "X6 blocks mined" 0 "$(( $(blk) - B0 ))"
if grep -q 'Nothing has been sent yet. To sign' "$OUT/x6-budget.log"; then note "  FAIL X6 reached the confirmation prompt"; FAILS=$((FAILS + 1)); else note "  OK   X6 stopped before the confirmation prompt"; fi
[ ! -e "$D/manifest-A.json" ] || { note "  FAIL X6 wrote a manifest"; FAILS=$((FAILS + 1)); }

# ---------------------------------------------------------------------------------------------- X1
note "== X1: stage B before stage A (no manifest-A.json)"
B0=$(blk)
run_stage x1-b-before-a B "APPROVE-B-11155111"
expect "X1 wrapper exit (6 = previous manifest missing)" 6 "$RC"
expect_grep "X1 wrapper reason" 'needs the manifest of stage A' "$OUT/x1-b-before-a.log"
expect "X1 blocks mined" 0 "$(( $(blk) - B0 ))"
note "-- X1 at script level: forge script with LS_STAGE=B and no LS_PREV_* at all"
set +e
LS_STAGE=B forge script "$DEPLOY" --rpc-url "$RPC" --sender "$SENDER" 2>&1 | sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/x1-script-level.log"
RC=${PIPESTATUS[0]}
set -e
expect_nz "X1 script exit" "$RC"
expect_grep "X1 script reason" 'ManifestMissing' "$OUT/x1-script-level.log"
expect "X1 blocks mined" 0 "$(( $(blk) - B0 ))"
note "-- no stage given at all: the script has no all-in-one mode"
set +e
env -u LS_STAGE forge script "$DEPLOY" --rpc-url "$RPC" --sender "$SENDER" 2>&1 | sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/x1-no-stage.log"
RC=${PIPESTATUS[0]}
set -e
expect_nz "X1 no-stage exit" "$RC"
expect_grep "X1 no-stage reason" 'StageRequired' "$OUT/x1-no-stage.log"

# ---------------------------------------------------------------------------------------------- A
note "== A: stage A"
run_stage stage-a A "APPROVE-A-11155111"
expect "A wrapper exit" 0 "$RC"
expect_grep "A pending table" 'PENDING TRANSACTIONS, stage A' "$OUT/stage-a.log"
expect_grep "A limits come from the node" 'gas: source: node \(eth_simulateV1' "$OUT/stage-a.log"
expect_grep "A receipts show the node prediction" 'node predicted' "$OUT/stage-a.log"
expect_grep "A broadcast" 'ONCHAIN EXECUTION COMPLETE|gasUsed=' "$OUT/stage-a.log"
grep -E '^ *[0-9]+\) |^ +function: |total gas LIMIT|total gasUsed' "$OUT/stage-a.log" | tee -a "$OUT/status.txt" || true
[ -f "$D/manifest-A.json" ] || { note "  FAIL A no manifest-A.json"; FAILS=$((FAILS + 1)); }
h3 h3-stage-a --manifest "$D/manifest-A.json" --stage A
expect "A H3 --stage A exit" 0 "$RC"
expect "A H3 --stage A rows" 22 "$(rows "$OUT/h3-stage-a.log")"
expect "A H3 --stage A PASS rows" 22 "$(count_pass "$OUT/h3-stage-a.log")"

# ---------------------------------------------------------------------------------------------- X5a
note "== X5a: stage A again (finished stage)"
B0=$(blk)
cp "$D/manifest-A.json" "$OUT/manifest-A.before-rerun.json"
cp "$D/stage-A-node-gas.json" "$OUT/node-gas-A.before-rerun.json" 2>/dev/null || true
run_stage x5a-rerun-a A "APPROVE-A-11155111"
expect "X5a exit (no-op = 0)" 0 "$RC"
expect_grep "X5a says nothing to sign" 'nothing to sign' "$OUT/x5a-rerun-a.log"
expect "X5a blocks mined" 0 "$(( $(blk) - B0 ))"
cmp -s "$D/manifest-A.json" "$OUT/manifest-A.before-rerun.json" && note "  OK   X5a saved manifest unchanged" || { note "  FAIL X5a manifest changed"; FAILS=$((FAILS + 1)); }
cmp -s "$D/stage-A-node-gas.json" "$OUT/node-gas-A.before-rerun.json" && note "  OK   X5a gas evidence of the original run kept (stage-A-node-gas.json)" || { note "  FAIL X5a gas evidence file lost or changed by the re-run"; FAILS=$((FAILS + 1)); }
rm -f "$OUT/manifest-A.before-rerun.json" "$OUT/node-gas-A.before-rerun.json"

# ---------------------------------------------------------------------------------------------- X4
note "== X4: stage B with a WRONG confirmation (three variants, each must send nothing)"
for variant in "APPROVE-B-1" "approve-b-11155111" ""; do
  B0=$(blk)
  run_stage "x4-wrong-confirm" B "$variant"
  expect "X4 exit (5 = confirmation mismatch) for '$variant'" 5 "$RC"
  expect "X4 blocks mined for '$variant'" 0 "$(( $(blk) - B0 ))"
done
expect_grep "X4 text" 'NOTHING was sent' "$OUT/x4-wrong-confirm.log"
[ ! -e "$D/manifest-B.json" ] || { note "  FAIL X4 wrote manifest-B.json"; FAILS=$((FAILS + 1)); }
# the right string but for another stage must not work either
run_stage x4-other-stage B "APPROVE-A-11155111"
expect "X4 string of another stage" 5 "$RC"

# ---------------------------------------------------------------------------------------------- X2
note "== X2: stage B with an edited stage-A manifest (the wrapper hands it to the script; on-chain verification must STOP)"
MW=$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1]))['contracts']['mockWeth'])" "$D/manifest-A.json")
MU=$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1]))['contracts']['mockUsdc'])" "$D/manifest-A.json")
tamper() { # DIRNAME NEWADAPTER
  rm -rf "$OUT/$1"; mkdir -p "$OUT/$1"
  python3 -I -c "
import json,sys
m=json.load(open(sys.argv[1])); m['contracts']['adapter']=sys.argv[3]
json.dump(m,open(sys.argv[2],'w'))" "$D/manifest-A.json" "$OUT/$1/manifest-A.json" "$2"
}
tamper tamper-nocode "0x000000000000000000000000000000000000dEaD"
tamper tamper-wrong-contract "$MU"
for t in tamper-nocode tamper-wrong-contract; do
  B0=$(blk)
  set +e
  printf '%s\n' "APPROVE-B-11155111" | "$STAGE_SH" --stage B --local-fork "$PORT" --out "$OUT/$t" >"$OUT/x2-$t.log" 2>&1
  RC=$?
  set -e
  expect "X2 $t exit (10 = simulation failed)" 10 "$RC"
  expect "X2 $t blocks mined" 0 "$(( $(blk) - B0 ))"
  [ ! -e "$OUT/$t/manifest-B.json" ] || { note "  FAIL X2 $t wrote manifest-B.json"; FAILS=$((FAILS + 1)); }
done
expect_grep "X2 no code at the claimed adapter" 'MissingCode' "$OUT/x2-tamper-nocode.log"
expect_grep "X2 wrong contract at the claimed adapter" 'PrevCheckFailed' "$OUT/x2-tamper-wrong-contract.log"
# the manifest of another signer (continuity of the signer is part of the verification)
tamper tamper-sender "$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1]))['contracts']['adapter'])" "$D/manifest-A.json")"
python3 -I -c "
import json,sys
p=sys.argv[1]+'/manifest-A.json'; m=json.load(open(p)); m['sender']=sys.argv[2]; json.dump(m,open(p,'w'))" "$OUT/tamper-sender" "$OTHER"
B0=$(blk)
set +e
printf '%s\n' "APPROVE-B-11155111" | "$STAGE_SH" --stage B --local-fork "$PORT" --out "$OUT/tamper-sender" >"$OUT/x2-tamper-sender.log" 2>&1
RC=$?
set -e
expect "X2 other signer in the manifest, exit" 10 "$RC"
expect_grep "X2 other signer reason" 'ManifestMismatch' "$OUT/x2-tamper-sender.log"
expect "X2 other signer blocks mined" 0 "$(( $(blk) - B0 ))"

# ---------------------------------------------------------------------------------------------- B
note "== B: stage B"
run_stage stage-b B "APPROVE-B-11155111"
expect "B wrapper exit" 0 "$RC"
expect_grep "B pending table" 'PENDING TRANSACTIONS, stage B' "$OUT/stage-b.log"
grep -E '^ *[0-9]+\) |^ +function: |total gas LIMIT|total gasUsed' "$OUT/stage-b.log" | tee -a "$OUT/status.txt" || true
h3 h3-stage-b --manifest "$D/manifest-B.json" --stage B
expect "B H3 --stage B exit" 0 "$RC"
expect "B H3 --stage B rows" 31 "$(rows "$OUT/h3-stage-b.log")"
expect "B H3 --stage B PASS rows" 31 "$(count_pass "$OUT/h3-stage-b.log")"

note "== X5b: stage B again"
B0=$(blk)
run_stage x5b-rerun-b B "APPROVE-B-11155111"
expect "X5b exit (no-op = 0)" 0 "$RC"
expect_grep "X5b says nothing to sign" 'nothing to sign' "$OUT/x5b-rerun-b.log"
expect "X5b blocks mined" 0 "$(( $(blk) - B0 ))"

# ---------------------------------------------------------------------------------------------- X3
note "== X3: ANOTHER account initialises the pool first at a bad price (snapshot, then reverted); stage C must STOP"
SNAP=$(cast rpc evm_snapshot --rpc-url "$RPC" | tr -d '"')
read -r C0 C1 HK < <(python3 -I -c "
import json,sys
m=json.load(open(sys.argv[1])); c=m['contracts']
a,b=sorted((c['mockWeth'],c['mockUsdc']),key=lambda x:int(x,16)); print(a,b,c['hook'])" "$D/manifest-B.json")
set +e
cast send "$LS_POOL_MANAGER" "initialize((address,address,uint24,int24,address),uint160)" "($C0,$C1,8388608,60,$HK)" 79228162514264337593543950336 \
  --from "$OTHER" --unlocked --rpc-url "$RPC" >"$OUT/x3-poison.log" 2>&1
RC=$?
set -e
expect "X3 the other account initialised the pool" 0 "$RC"
B0=$(blk)
run_stage x3-stage-c-poisoned C "APPROVE-C-11155111"
expect "X3 exit (10 = simulation failed)" 10 "$RC"
expect_grep "X3 R2-L3 pointer" 'RUNBOOK R2-L3' "$OUT/x3-stage-c-poisoned.log"
expect "X3 blocks mined by stage C" 0 "$(( $(blk) - B0 ))"
[ ! -e "$D/manifest-C.json" ] || { note "  FAIL X3 wrote manifest-C.json"; FAILS=$((FAILS + 1)); }
cast rpc evm_revert "$SNAP" --rpc-url "$RPC" >/dev/null
note "  X3 snapshot reverted; stage C below doubles as proof that the pool is no longer initialised"

# ---------------------------------------------------------------------------------------------- C
note "== C: stage C"
run_stage stage-c C "APPROVE-C-11155111"
expect "C wrapper exit" 0 "$RC"
expect_grep "C pending table" 'PENDING TRANSACTIONS, stage C' "$OUT/stage-c.log"
grep -E '^ *[0-9]+\) |^ +function: |total gas LIMIT|total gasUsed' "$OUT/stage-c.log" | tee -a "$OUT/status.txt" || true
h3 h3-stage-c --manifest "$D/manifest-C.json" --stage C
expect "C H3 --stage C exit" 0 "$RC"
h3 h3-full --manifest "$D/manifest-C.json"
expect "C full H3 exit" 0 "$RC"
expect "C full H3 rows" 38 "$(rows "$OUT/h3-full.log")"
expect "C full H3 PASS rows" 38 "$(count_pass "$OUT/h3-full.log")"

note "== X5c: stage C again (pool exists)"
B0=$(blk)
run_stage x5c-rerun-c C "APPROVE-C-11155111"
expect "X5c exit (10 = STOP)" 10 "$RC"
expect_grep "X5c R2-L3 pointer" 'RUNBOOK R2-L3' "$OUT/x5c-rerun-c.log"
expect "X5c blocks mined" 0 "$(( $(blk) - B0 ))"

# ---------------------------------------------------------------------------------------------- CHK, v2
note "== CHK: CheckSepoliaDeployment (read-only) on the finished deployment"
export LS_MOCK_WETH LS_MOCK_USDC LS_ADAPTER LS_HOOK LS_TOKEN_ID LS_SENDER
rj() { python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print(eval(sys.argv[2]))" "$D/manifest-C.json" "$1"; }
LS_MOCK_WETH=$(rj "d['contracts']['mockWeth']"); LS_MOCK_USDC=$(rj "d['contracts']['mockUsdc']")
LS_ADAPTER=$(rj "d['contracts']['adapter']"); LS_HOOK=$(rj "d['contracts']['hook']")
LS_TOKEN_ID=$(rj "d['pool']['tokenId']"); LS_SENDER="$SENDER"
set +e
forge script "$CHECK" --rpc-url "$RPC" --sender "$SENDER" >"$OUT/check.log" 2>&1
RC=$?
set -e
expect "CHK exit" 0 "$RC"
grep -E 'CHECK RESULT' "$OUT/check.log" | tee -a "$OUT/status.txt" || true

note "== V2: LS_SALT_VERSION=v2 (the R2-L3 remedy knob): a fresh stage A, B, C on the same fork"
D1="$D"; D="$OUT/deploy-v2"; rm -rf "$D"; mkdir -p "$D"
export LS_SALT_VERSION=v2
for st in A B C; do
  run_stage "v2-stage-$st" "$st" "APPROVE-$st-11155111"
  expect "V2 stage $st exit" 0 "$RC"
done
unset LS_SALT_VERSION
h3 h3-v2-full --manifest "$D/manifest-C.json"
expect "V2 full H3 exit" 0 "$RC"
DIFF=$(python3 -I -c "
import json,sys
a=json.load(open(sys.argv[1]));b=json.load(open(sys.argv[2]))
print(a['pool']['poolId']!=b['pool']['poolId'] and a['contracts']['hook']!=b['contracts']['hook'] and a['contracts']['adapter']!=b['contracts']['adapter'])" "$D1/manifest-C.json" "$D/manifest-C.json")
expect "V2 new addresses and a new poolId" True "$DIFF"

# ---------------------------------------------------------------------------------------------- hygiene
note "== hygiene of the saved evidence"
if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT"/*.log "$D1"/*.log "$D"/*.log 2>/dev/null | grep -v -E "://${HOST}:" | grep -v '<url-filtered>' | grep -v -E 'https?://(book\.getfoundry\.sh|getfoundry\.sh|github\.com)'; then
  note "  FAIL a non-local URL appears in the saved logs"; FAILS=$((FAILS + 1))
else
  note "  OK   no non-local URL in the saved logs"
fi
if grep -R -n -F -e "$LIQSENTRY_SEPOLIA_RPC_URL" "$OUT" "$D1" "$D" >/dev/null 2>&1; then
  note "  FAIL the RPC URL itself appears in the saved evidence"; FAILS=$((FAILS + 1))
else
  note "  OK   the RPC URL does not appear in the saved evidence"
fi
note "SUMMARY failures=$FAILS"
[ "$FAILS" = 0 ]
