#!/usr/bin/env bash
# P7-3b part C: ONE deploy stage (A, B or C) of script/sepolia/DeploySepolia.s.sol, with a typed gate.
#
#   A = MockWETH + MockUSDC + ChainlinkOracleAdapter   B = LiqSentryHook   C = Permit2 + init + mint (atomic)
#
# What it does, in this order (every step before the signer is read-only):
#   1. read the PREVIOUS stage's manifest from --out (outside the repository) and hand it to the script
#      in LS_PREV_* env vars; the script re-verifies it ON-CHAIN (code, getters, price answers) and
#      against the deterministic plan, and STOPs on a missing or mismatching value;
#   2. SIMULATE the stage (forge script without --broadcast, no signer, no password);
#   3. print the PENDING TRANSACTIONS table (target, function, arguments, gas limit, total, cost);
#   4. ask for ONE exact confirmation string, APPROVE-<stage>-<chainId>; anything else sends nothing;
#   5. only then call the signer (forge --broadcast) and save this stage's manifest to --out.
# There is NO flag that skips step 4. Ctrl+C at any time before step 5 sends nothing.
#
# Two modes (never mixed):
#   real  : --account <keystore name> --sender <public address>
#           RPC from LIQSENTRY_SEPOLIA_RPC_URL (never printed); needs an interactive terminal (the keystore
#           password is typed by hand into forge); the script never reads a key, a password or a file of keys.
#   local : --local-fork PORT [--sender <addr>]
#           ONLY http://127.0.0.1:PORT, Anvil node-unlocked dev account (no key); for rehearsals on a fork.
#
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

# ---- step 3: pending transactions table (from forge's own dry-run record)
GAS_PRICE=$(cast gas-price --rpc-url "$RPC" 2>/dev/null || echo 0)
set +e
python3 -I -B - "broadcast/DeploySepolia.s.sol/${CHAIN}/dry-run/run-latest.json" "$START_MS" "$GAS_PRICE" "$SIM_LOG" "$STAGE" <<'PY'
import json, os, re, sys
path, start_ms, gas_price, simlog, stage = sys.argv[1], int(sys.argv[2]), int(sys.argv[3] or 0), sys.argv[4], sys.argv[5]
log = open(simlog, encoding="utf-8", errors="replace").read()
done = ("stage %s already complete" % stage) in log
txs, stale = [], False
if os.path.exists(path):
    d = json.load(open(path, encoding="utf-8"))
    if int(d.get("timestamp", 0)) >= start_ms:
        txs = d.get("transactions", [])
    else:
        stale = True
def short(v, n=44):
    v = str(v)
    return v if len(v) <= n else v[: n - 12] + "…(" + str(len(v)) + " chars)"
print()
print("PENDING TRANSACTIONS, stage %s" % stage)
total = 0
for i, t in enumerate(txs, 1):
    tx = t["transaction"]
    kind = t.get("transactionType") or "?"
    target = t.get("contractAddress") if kind.startswith("CREATE") else tx.get("to")
    name = t.get("contractName") or ""
    func = t.get("function") or ("constructor" if kind.startswith("CREATE") else (tx.get("input") or "0x")[:10])
    gas = int(tx.get("gas", "0x0"), 16)
    total += gas
    print("%2d) %-7s %s %s" % (i, kind, target, ("(" + name + ")") if name else ""))
    print("    function: %s | gas limit: %s | value: %s wei" % (func, "{:,}".format(gas), int(tx.get("value", "0x0"), 16)))
    for a in (t.get("arguments") or []):
        print("      arg: %s" % short(a))
if not txs:
    print("     (none)")
print()
sim = re.search(r"gas\(simulation\).* total=(\d+)", log)
print("total gas LIMIT (forge estimate with its headroom): {:,}".format(total))
if sim and int(sim.group(1)) > 0:
    print("gas the script measured in simulation (expected use): {:,}".format(int(sim.group(1))))
if gas_price:
    print("gas price now: %.3f gwei | max cost at the limit: %.6f ETH" % (gas_price / 1e9, total * gas_price / 1e18))
if not txs and not done:
    print("STOPTABLE: no transaction list from forge" + (" (stale dry-run record)" if stale else ""))
    sys.exit(3)
if not txs:
    print("stage %s is already complete on-chain: nothing to sign" % stage)
    sys.exit(4)
PY
TABLE_RC=$?
set -e
note "stage $STAGE pending table rc=$TABLE_RC"
[ "$TABLE_RC" != 3 ] || die "could not build the table of pending transactions: refusing to sign blind (nothing was sent)" 11
[ "$TABLE_RC" = 0 ] || [ "$TABLE_RC" = 4 ] || die "the table step failed (rc=$TABLE_RC); nothing was sent" 11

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
  set +e
  forge script "$DEPLOY" --rpc-url "$RPC" --broadcast --slow "${SIGN[@]}" 2>&1 | nourl | tee "$RUN_LOG" | grep --line-buffered -v 'LS_MANIFEST_JSON' | short64
  RUN_RC=${PIPESTATUS[0]}
  set -e
  note "stage $STAGE broadcast exit=$RUN_RC"
  if [ "$RUN_RC" != 0 ] || ! grep -q 'ONCHAIN EXECUTION COMPLETE & SUCCESSFUL' "$RUN_LOG"; then
    die "the broadcast of stage $STAGE did not finish cleanly. Check what reached the chain (the log is $RUN_LOG), then re-run this stage: A and B skip what already exists" 13
  fi
  write_manifest "$RUN_LOG"
  note "stage $STAGE manifest saved: $OUT_REAL/manifest-$STAGE.json"
  python3 -I -B - "broadcast/DeploySepolia.s.sol/${CHAIN}/run-latest.json" "$START_MS" <<'PY' | tee "$OUT_REAL/stage-$STAGE-receipts.txt" || true
import json, os, sys
path, start_ms = sys.argv[1], int(sys.argv[2])
if os.path.exists(path):
    d = json.load(open(path, encoding="utf-8"))
    if int(d.get("timestamp", 0)) >= start_ms:
        total = 0
        for i, (t, r) in enumerate(zip(d["transactions"], d["receipts"]), 1):
            g = int(r["gasUsed"], 16)
            total += g
            print("tx %2d %-26s gasUsed=%-9d status=%s" % (i, str(t.get("function") or t.get("contractName") or t.get("transactionType"))[:26], g, "ok" if r["status"] in ("0x1", 1) else r["status"]))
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
