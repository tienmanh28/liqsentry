#!/usr/bin/env bash
# P7-3b part C: ONE deploy stage (A, B or C) of script/sepolia/DeploySepolia.s.sol, with a typed gate.
#
#   A = MockWETH + MockUSDC + ChainlinkOracleAdapter   B = LiqSentryHook   C = Permit2 + init + mint (atomic)
#
# What it does, in this order (every step before the signer is read-only):
#   1. read the PREVIOUS stage's manifest from --out (outside the repository) and hand it to the script
#      in LS_PREV_* env vars; the script re-verifies it ON-CHAIN (code, getters, price answers) and
#      against the deterministic plan, and STOPs on a missing or mismatching value;
#   2. SIMULATE the stage (forge script without --broadcast, no signer, no password): this gives the list of
#      transactions and their calldata, NOT their gas;
#   3. ask the NODE (read-only eth_simulateV1, scripts/node_gas.py) how much gas each transaction really needs, then print
#      the PENDING TRANSACTIONS table (target, function, arguments, gas limit WITH ITS SOURCE, total, worst-case cost).
#      STOP, nothing sent, if the node cannot be asked (14), a transaction reverts on the node (15), a limit is above the
#      per-transaction cap 16,777,216 (16), or the worst-case cost is above the budget LS_GAS_BUDGET_ETH, default 0.03 (17);
#   4. ask for ONE exact confirmation string, APPROVE-<stage>-<chainId>; anything else sends nothing;
#   5. only then call the signer (forge --broadcast --skip-simulation: forge asks the node for each estimate right before
#      it sends, x1.30) and save this stage's manifest to --out.
# Why: the local simulation of forge (revm/Anvil) does NOT apply the gas rules of the real chain. On Sepolia the same
# transactions needed 3 to 7 times more gas than locally and the first signed one reverted (P7-4 incident). No gas limit
# is taken from a local simulation any more.
# There is NO flag that skips step 4. Ctrl+C at any time before step 5 sends nothing.
#
# Two modes (never mixed):
#   real  : --account <keystore name> --sender <public address>
#           RPC from LIQSENTRY_SEPOLIA_RPC_URL (never printed); needs an interactive terminal (the keystore
#           password is typed by hand into forge); the script never reads a key, a password or a file of keys.
#   local : --local-fork PORT [--sender <addr>]
#           ONLY http://127.0.0.1:PORT, Anvil node-unlocked dev account (no key); for rehearsals on a fork.
#
# Knobs (environment): GAS_PRICE_CAP_GWEI (default 5; checked by the script at simulation time);
#   LS_GAS_BUDGET_ETH (default 0.03; worst-case cost of ONE stage at 2 x the current gas price; above it: exit 17).
# Exit codes: 2 usage, 3 no node, 4 wrong chain, 5 wrong confirmation, 6 previous manifest, 10 simulation failed,
#   11 table failed, 12 manifest invalid, 13 broadcast not clean, 14 node could not give the gas, 15 an estimate reverts,
#   16 a transaction above the per-transaction cap, 17 cost above the budget (or gas price unknown). 14-17: nothing sent.
# Output is passed through a URL filter and full 64-hex values are shortened on the terminal; the saved
# logs and manifests live in --out (default ~/liqsentry-clean-checks/p7/deploy-sepolia), never in the repo.
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO=$PWD

DEPLOY=script/sepolia/DeploySepolia.s.sol:DeploySepolia
SEPOLIA=11155111
HOST=127.0.0.1

usage() {
  cat >&2 <<'EOF'
usage: script/sepolia/deploy_stage.sh --stage A|B|C [--out DIR] ( --account NAME --sender 0xADDR | --local-fork PORT [--sender 0xADDR] )
  real  mode: --account + --sender (public address of that keystore); RPC from LIQSENTRY_SEPOLIA_RPC_URL
  local mode: --local-fork PORT = http://127.0.0.1:PORT (Anvil fork of Sepolia, node-unlocked account)
EOF
  exit 2
}
die() { echo "STOP: $*" >&2; exit "${2:-1}"; }

STAGE="" ACCOUNT="" SENDER="" LOCAL_PORT="" OUT_DIR="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/deploy-sepolia}"
while [ $# -gt 0 ]; do
  case "$1" in
    --stage) [ $# -ge 2 ] || usage; STAGE=$2; shift 2 ;;
    --account) [ $# -ge 2 ] || usage; ACCOUNT=$2; shift 2 ;;
    --sender) [ $# -ge 2 ] || usage; SENDER=$2; shift 2 ;;
    --local-fork) [ $# -ge 2 ] || usage; LOCAL_PORT=$2; shift 2 ;;
    --out) [ $# -ge 2 ] || usage; OUT_DIR=$2; shift 2 ;;
    *) usage ;;
  esac
done
case "$STAGE" in A|B|C) ;; *) usage ;; esac
if [ -n "$LOCAL_PORT" ]; then
  [ -z "$ACCOUNT" ] || die "--local-fork and --account are different modes; do not mix them" 2
  [[ "$LOCAL_PORT" =~ ^[0-9]{4,5}$ ]] || die "--local-fork needs a port number" 2
  MODE=local
else
  [ -n "$ACCOUNT" ] && [ -n "$SENDER" ] || usage
  [[ "$ACCOUNT" =~ ^[A-Za-z0-9._-]+$ ]] || die "--account is not a plain keystore name" 2
  MODE=real
fi
if [ -n "$SENDER" ]; then
  [[ "$SENDER" =~ ^0x[0-9a-fA-F]{40}$ ]] || die "--sender must be a 40-hex address" 2
fi

# ---- evidence/manifest directory: outside the repository, private (decided BEFORE anything is created)
OUT_REAL=$(realpath -m -- "$OUT_DIR")
case "$OUT_REAL/" in "$REPO"/*) die "--out is inside the repository; manifests and logs must stay outside (nothing was created)" 2 ;; esac
umask 077
mkdir -p "$OUT_REAL"
STATUS="$OUT_REAL/stage-status.txt"
note() { echo "$*" | tee -a "$STATUS"; }

# ---- RPC (the URL is never printed)
if [ "$MODE" = local ]; then
  RPC="http://${HOST}:${LOCAL_PORT}"
else
  : "${LIQSENTRY_SEPOLIA_RPC_URL:?STOP: LIQSENTRY_SEPOLIA_RPC_URL is not set}"
  RPC="$LIQSENTRY_SEPOLIA_RPC_URL"
  [ -t 0 ] && [ -t 1 ] || die "real mode needs an interactive terminal (typed confirmation and keystore password)" 2
fi
nourl() { sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g'; }
short64() { sed -u -E 's/(0x[0-9a-fA-F]{10})[0-9a-fA-F]{54}/\1…/g'; }
command -v forge >/dev/null && command -v cast >/dev/null || die "forge/cast not found" 2

CHAIN=$(cast chain-id --rpc-url "$RPC" 2>/dev/null) || die "the node does not answer (nothing was sent)" 3
[ "$CHAIN" = "$SEPOLIA" ] || die "chain id is $CHAIN, expected $SEPOLIA (nothing was sent)" 4
if [ "$MODE" = local ]; then
  if [ -z "$SENDER" ]; then
    SENDER=$(cast rpc eth_accounts --rpc-url "$RPC" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[0])")
  fi
fi

# ---- the Sepolia infrastructure addresses (labels only are printed) -> LS_* env vars
# shellcheck disable=SC1091
. script/sepolia/addresses_env.sh >/dev/null

# ---- previous stage's manifest -> LS_PREV_*
PREV_STAGE=""
[ "$STAGE" = B ] && PREV_STAGE=A
[ "$STAGE" = C ] && PREV_STAGE=B
export LS_STAGE="$STAGE"
if [ -n "$PREV_STAGE" ]; then
  PREV_FILE="$OUT_REAL/manifest-$PREV_STAGE.json"
  [ -f "$PREV_FILE" ] || die "stage $STAGE needs the manifest of stage $PREV_STAGE ($PREV_FILE) and it does not exist: run stage $PREV_STAGE first (nothing was sent)" 6
  PREV_ENV=$(python3 -I -B - "$PREV_FILE" "$PREV_STAGE" "$SEPOLIA" "$STAGE" <<'PY'
import json, re, sys
path, stage, chain, want = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
def bad(msg):
    print("BAD " + msg); sys.exit(0)
try:
    m = json.load(open(path, encoding="utf-8"))
except Exception as exc:
    bad("not valid JSON (%s)" % type(exc).__name__)
if m.get("schema") != "liqsentry-p7-deploy-manifest/1": bad("wrong schema")
if m.get("stage") != stage: bad("manifest is for stage %r, expected %r" % (m.get("stage"), stage))
if m.get("chainId") != chain: bad("wrong chainId")
a40 = re.compile(r"^0x[0-9a-fA-F]{40}$")
c = m.get("contracts", {})
names = [("LS_PREV_WETH", c.get("mockWeth")), ("LS_PREV_USDC", c.get("mockUsdc")), ("LS_PREV_ADAPTER", c.get("adapter")), ("LS_PREV_SENDER", m.get("sender"))]
if want == "C": names.append(("LS_PREV_HOOK", c.get("hook")))
out = []
for k, v in names:
    if not isinstance(v, str) or not a40.match(v): bad(k + " missing or not an address")
    out.append("%s=%s" % (k, v))
v = m.get("saltVersion")
if not isinstance(v, str) or not re.match(r"^[A-Za-z0-9._-]{1,32}$", v): bad("saltVersion missing or odd")
out.append("LS_PREV_SALT_VERSION=" + v)
print("OK " + " ".join(out))
PY
)
  case "$PREV_ENV" in
    "OK "*) for kv in ${PREV_ENV#OK }; do export "${kv?}"; done ;;
    *) die "manifest of stage $PREV_STAGE refused: ${PREV_ENV#BAD } (nothing was sent)" 6 ;;
  esac
fi

EXPECT="APPROVE-${STAGE}-${CHAIN}"
START_MS=$(( $(date +%s) * 1000 ))
SIM_LOG="$OUT_REAL/stage-$STAGE-simulation.log"
RUN_LOG="$OUT_REAL/stage-$STAGE-broadcast.log"

echo "================================================================================"
if [ "$MODE" = local ]; then
  echo " LiqSentry deploy, STAGE $STAGE | LOCAL FORK (127.0.0.1, node-unlocked account, no key) | chain $CHAIN"
else
  echo " LiqSentry deploy, STAGE $STAGE | REAL SEPOLIA | chain $CHAIN | keystore account given, password typed by hand"
fi
echo " signer (public address): $SENDER"
echo "================================================================================"

# ---- step 2: simulation (no signer, no password, nothing is sent)
# forge leaves its previous dry-run record in place when a run sends nothing: remove it first (generated,
# git-ignored file) so that a table can never be built from an older run; the timestamp check below is a second guard.
rm -f -- "broadcast/DeploySepolia.s.sol/${CHAIN}/dry-run/run-latest.json"
set +e
forge script "$DEPLOY" --rpc-url "$RPC" --sender "$SENDER" 2>&1 | nourl >"$SIM_LOG"
SIM_RC=${PIPESTATUS[0]}
set -e
note "stage $STAGE simulation exit=$SIM_RC"
if [ "$SIM_RC" != 0 ]; then
  echo "---- last lines of the simulation (URL-filtered):" >&2
  tail -n 25 "$SIM_LOG" | short64 >&2
  die "the simulation of stage $STAGE failed: NOTHING was sent. Read the lines above; for an already-initialised pool see docs/deploy/RUNBOOK-R2-L3.md" 10
fi
grep -E '^ *(stage=|sender=|mockWETH=|adapter=|hookSalt=|poolId=|previous stage|oracle price18|sqrtPriceX96=|max0=|gasprice|gas\(simulation\)|estimated cost|stage [AB] already)' "$SIM_LOG" | short64 || true

# ---- step 3: gas from the NODE, then the pending transactions table
# The list of transactions (from, to, calldata) comes from forge's own dry-run record; the gas of each one comes from the
# node, in one read-only eth_simulateV1 that keeps the state from one transaction to the next (stage C needs that).
# The URL goes to the helper through the environment only, never through argv, and is never printed.
GAS_PRICE=$(cast gas-price --rpc-url "$RPC" 2>/dev/null || echo 0)
[[ "$GAS_PRICE" =~ ^[0-9]+$ ]] || GAS_PRICE=0
# The helper rewrites this file on every run that has transactions to sign (exit 0 or a STOP 15/16/17); a re-run of a
# FINISHED stage (exit 4, nothing to sign) leaves the file of the original run untouched: it is the evidence of that run.
NODE_GAS_JSON="$OUT_REAL/stage-$STAGE-node-gas.json"
set +e
LS_NODE_GAS_RPC="$RPC" python3 -I -B scripts/node_gas.py \
  --record "broadcast/DeploySepolia.s.sol/${CHAIN}/dry-run/run-latest.json" --start-ms "$START_MS" --stage "$STAGE" \
  --sim-log "$SIM_LOG" --gas-price "$GAS_PRICE" --price-cap-gwei "${GAS_PRICE_CAP_GWEI:-5}" \
  --budget-eth "${LS_GAS_BUDGET_ETH:-0.03}" --out "$NODE_GAS_JSON" | short64
TABLE_RC=${PIPESTATUS[0]}
set -e
note "stage $STAGE pending table rc=$TABLE_RC"
case "$TABLE_RC" in
  0|4) ;;
  3)  die "could not build the table of pending transactions: refusing to sign blind (nothing was sent)" 11 ;;
  14) die "the node could not be asked for the gas of this stage: refusing to sign with a local-simulation number (nothing was sent)" 14 ;;
  15) die "a transaction of this stage REVERTS on the node (see the table): nothing was sent" 15 ;;
  16) die "a transaction of this stage needs more gas than the per-transaction cap 16,777,216: nothing was sent" 16 ;;
  17) die "the worst-case cost is above the budget (LS_GAS_BUDGET_ETH, default 0.03 ETH) or the gas price is unknown: nothing was sent" 17 ;;
  *)  die "the table step failed (rc=$TABLE_RC); nothing was sent" 11 ;;
esac

# manifest of this stage from the simulation (state as of now); the broadcast manifest replaces it when something is sent
extract_manifest() { sed -n 's/^ *LS_MANIFEST_JSON //p' "$1" | tail -n 1; }
write_manifest() { # LOGFILE
  local raw tmp="$OUT_REAL/.manifest-$STAGE.tmp"
  raw=$(extract_manifest "$1")
  [ -n "$raw" ] || die "no LS_MANIFEST_JSON line in $1" 12
  printf '%s\n' "$raw" >"$tmp"
  python3 -I -B -c "
import json,sys
m=json.load(open(sys.argv[1])); assert m['schema']=='liqsentry-p7-deploy-manifest/1' and m['stage']==sys.argv[2] and m['chainId']==int(sys.argv[3])
" "$tmp" "$STAGE" "$CHAIN" || die "the manifest of this stage is not valid" 12
  mv "$tmp" "$OUT_REAL/manifest-$STAGE.json"
}

if [ "$TABLE_RC" = 4 ]; then
  # finished stage: nothing to sign, no confirmation needed; the script already re-verified it on-chain
  if [ -f "$OUT_REAL/manifest-$STAGE.json" ]; then
    note "stage $STAGE already complete; the saved manifest is kept"
  else
    write_manifest "$SIM_LOG"
    note "stage $STAGE already complete; manifest rebuilt from the chain"
  fi
  echo "manifest: $OUT_REAL/manifest-$STAGE.json"
else
  # ---- step 4: the typed gate (no flag skips it)
  echo
  echo "Nothing has been sent yet. To sign and send exactly the transactions above, type:"
  echo "    $EXPECT"
  TYPED=""
  if [ "$MODE" = real ]; then read -r TYPED </dev/tty || TYPED=""; else read -r TYPED || TYPED=""; fi
  if [ "$TYPED" != "$EXPECT" ]; then
    note "stage $STAGE confirmation text did not match: NOTHING was sent"
    die "the confirmation text did not match: NOTHING was sent" 5
  fi
  note "stage $STAGE confirmed by the typed string"

  # ---- step 5: the signer
  if [ "$MODE" = local ]; then
    SIGN=(--unlocked --sender "$SENDER")
  else
    SIGN=(--account "$ACCOUNT" --sender "$SENDER")
  fi
  # --skip-simulation: forge does NOT use its local-simulation gas; it asks the node (eth_estimateGas) for each transaction
  # right before sending it, after the previous one is confirmed (--slow), and applies x1.30, as the table above says.
  set +e
  forge script "$DEPLOY" --rpc-url "$RPC" --broadcast --slow --skip-simulation --gas-estimate-multiplier 130 "${SIGN[@]}" 2>&1 | nourl | tee "$RUN_LOG" | grep --line-buffered -v 'LS_MANIFEST_JSON' | short64
  RUN_RC=${PIPESTATUS[0]}
  set -e
  note "stage $STAGE broadcast exit=$RUN_RC"
  if [ "$RUN_RC" != 0 ] || ! grep -q 'ONCHAIN EXECUTION COMPLETE & SUCCESSFUL' "$RUN_LOG"; then
    die "the broadcast of stage $STAGE did not finish cleanly. Check what reached the chain (the log is $RUN_LOG), then re-run this stage: A and B skip what already exists" 13
  fi
  write_manifest "$RUN_LOG"
  note "stage $STAGE manifest saved: $OUT_REAL/manifest-$STAGE.json"
  python3 -I -B - "broadcast/DeploySepolia.s.sol/${CHAIN}/run-latest.json" "$START_MS" "$NODE_GAS_JSON" <<'PY' | tee "$OUT_REAL/stage-$STAGE-receipts.txt" || true
import json, os, sys
path, start_ms, njson = sys.argv[1], int(sys.argv[2]), sys.argv[3]
try:
    pred = [t.get("node_gas_used") for t in json.load(open(njson, encoding="utf-8"))["txs"]]
except Exception:
    pred = []
if os.path.exists(path):
    d = json.load(open(path, encoding="utf-8"))
    if int(d.get("timestamp", 0)) >= start_ms:
        total = 0
        for i, (t, r) in enumerate(zip(d["transactions"], d["receipts"]), 1):
            g = int(r["gasUsed"], 16)
            total += g
            nd = pred[i - 1] if i - 1 < len(pred) and pred[i - 1] else None
            print("tx %2d %-26s gasUsed=%-9d status=%s%s" % (i, str(t.get("function") or t.get("contractName") or t.get("transactionType"))[:26], g, "ok" if r["status"] in ("0x1", 1) else r["status"],
                  ("  (node predicted %d)" % nd) if nd else ""))
        print("total gasUsed=%d in %d transactions" % (total, len(d["receipts"])))
PY
fi

echo
echo "NEXT: check this stage before the next one (read-only):"
if [ "$MODE" = local ]; then
  echo "  python3 -I scripts/post_deploy_check.py --manifest $OUT_REAL/manifest-$STAGE.json --stage $STAGE --rpc-url $RPC"
else
  echo "  python3 -I scripts/post_deploy_check.py --manifest $OUT_REAL/manifest-$STAGE.json --stage $STAGE"
fi
case "$STAGE" in
  A) echo "then stage B: script/sepolia/deploy_stage.sh --stage B ..." ;;
  B) echo "then stage C: script/sepolia/deploy_stage.sh --stage C ..." ;;
  C) echo "then the full check (38 rows) with the same command without --stage, and docs/deploy/CHECKLIST-P7-4.md section 4" ;;
esac
