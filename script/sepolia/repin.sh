#!/usr/bin/env bash
# P7-3b part B (H1b): pull the LiqSentry pool price to the REAL oracle price (RUNBOOK R2-L3 tool).
# TESTNET DEMO UTILITY, not production code. Self-review, NOT an independent review.
#
#   script/sepolia/repin.sh --manifest FILE [--dry-run]                         read-only (the default)
#   script/sepolia/repin.sh --manifest FILE --sender ADDR --max-in RAW          + simulation of the swap
#   script/sepolia/repin.sh --manifest FILE --execute --chain-id N --max-in RAW \
#                           (--account KEYSTORE_NAME --sender ADDR | --unlocked --sender ADDR --rpc-url LOCAL)
#
# * There is NO target-price option: the target is derived from the oracle by RepinSepolia (RepinCore).
# * No private key is read from the environment or a file, and none can be passed: the signer is a
#   forge keystore (`--account NAME`, the Owner types the password at forge's own prompt) or, on a
#   LOCAL Anvil node only, `--unlocked --sender`. Any other option (key, password, seed, target price)
#   is refused as unknown.
# * Transactions need `--execute` AND `--chain-id N`; N must equal the node's chain id and the
#   manifest's chainId. A non-loopback RPC additionally asks you to type the chain id to confirm.
# * The RPC URL of a real network is read from LIQSENTRY_SEPOLIA_RPC_URL; it is never printed or stored
#   (all output goes through a URL filter). `--rpc-url` is accepted for http://127.0.0.1:PORT only.
# * Stale or reverting oracle => STOP (fail-closed). Pool already within --threshold-bps (default 20)
#   of the oracle => prints "no-op" and sends nothing.
# * The manifest is the deploy manifest saved OUTSIDE the repository (schema liqsentry-p7-deploy-manifest/1).
# Exit: 0 ok (pulled, no-op or dry-run ok), 1 failed, 2 usage, 3 NOT RUN (no RPC), 4 manifest or
# cross-check problem, 6 a URL appeared in saved output.
set -uo pipefail
cd "$(dirname "$0")/../.."
REPO=$PWD

MANIFEST="" MODE=dry CHAIN_ID="" MAX_IN="" THRESHOLD=20 ACCOUNT="" SENDER="" UNLOCKED=0 LOCAL_RPC="" SWAP_TEST=""
usage() { sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --manifest) MANIFEST="${2:-}"; shift 2 ;;
    --dry-run) MODE=dry; shift ;;
    --execute) MODE=execute; shift ;;
    --chain-id) CHAIN_ID="${2:-}"; shift 2 ;;
    --max-in) MAX_IN="${2:-}"; shift 2 ;;
    --threshold-bps) THRESHOLD="${2:-}"; shift 2 ;;
    --account) ACCOUNT="${2:-}"; shift 2 ;;
    --sender) SENDER="${2:-}"; shift 2 ;;
    --unlocked) UNLOCKED=1; shift ;;
    --rpc-url) LOCAL_RPC="${2:-}"; shift 2 ;;
    --swap-test) SWAP_TEST="${2:-}"; shift 2 ;;
    -h|--help) usage ;;
    *) echo "STOP: unknown or forbidden option '$1' (no key/password/target-price options exist)" >&2; exit 2 ;;
  esac
done

[ -n "$MANIFEST" ] || { echo "STOP: --manifest FILE is required" >&2; exit 2; }
case "$(readlink -f "$MANIFEST")" in "$REPO"/*) echo "STOP: the manifest must live OUTSIDE the repository" >&2; exit 2 ;; esac
[ -f "$MANIFEST" ] || { echo "STOP: manifest not found" >&2; exit 4; }
[[ "$THRESHOLD" =~ ^[0-9]+$ ]] && [ "$THRESHOLD" -ge 1 ] && [ "$THRESHOLD" -le 9999 ] || { echo "STOP: --threshold-bps must be 1..9999" >&2; exit 2; }
[ -z "$MAX_IN" ] || [[ "$MAX_IN" =~ ^[1-9][0-9]*$ ]] || { echo "STOP: --max-in must be a positive integer (raw token units)" >&2; exit 2; }
[ -z "$SENDER" ] || [[ "$SENDER" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "STOP: --sender must be an address" >&2; exit 2; }
[ -z "$SWAP_TEST" ] || [[ "$SWAP_TEST" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "STOP: --swap-test must be an address" >&2; exit 2; }

# ---- which node: loopback by flag, otherwise the Sepolia variable (never printed)
RPC=""
LOOPBACK=0
if [ -n "$LOCAL_RPC" ]; then
  [[ "$LOCAL_RPC" =~ ^http://(127\.0\.0\.1|localhost):[0-9]{2,5}/?$ ]] || { echo "STOP: --rpc-url accepts only http://127.0.0.1:PORT (real networks use LIQSENTRY_SEPOLIA_RPC_URL)" >&2; exit 2; }
  RPC="$LOCAL_RPC"; LOOPBACK=1
else
  if [ -z "${LIQSENTRY_SEPOLIA_RPC_URL:-}" ]; then
    echo "NOT RUN: no node (pass --rpc-url http://127.0.0.1:PORT or set LIQSENTRY_SEPOLIA_RPC_URL; this is not a pass)"
    exit 3
  fi
  RPC="$LIQSENTRY_SEPOLIA_RPC_URL"
fi
if [ "$UNLOCKED" = 1 ] && [ "$LOOPBACK" != 1 ]; then echo "STOP: --unlocked is only allowed with a local --rpc-url" >&2; exit 2; fi
if [ "$MODE" = execute ]; then
  [ -n "$CHAIN_ID" ] || { echo "STOP: --execute needs an explicit --chain-id" >&2; exit 2; }
  [ -n "$MAX_IN" ] || { echo "STOP: --execute needs --max-in (the hard spend cap, raw units of the input token)" >&2; exit 2; }
  [ -n "$SENDER" ] || { echo "STOP: --execute needs --sender" >&2; exit 2; }
  if [ "$UNLOCKED" = 1 ] && [ -n "$ACCOUNT" ]; then echo "STOP: choose --account OR --unlocked" >&2; exit 2; fi
  [ "$UNLOCKED" = 1 ] || [ -n "$ACCOUNT" ] || { echo "STOP: --execute needs a signer: --account NAME or --unlocked (local node)" >&2; exit 2; }
else
  [ -z "$ACCOUNT" ] || { echo "STOP: --account is only used with --execute (a dry-run never needs a signer or a password)" >&2; exit 2; }
fi
[ -z "$ACCOUNT" ] || [[ "$ACCOUNT" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "STOP: --account is a keystore NAME" >&2; exit 2; }

OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/repin}"
mkdir -p "$OUT"
filter() { sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g'; }
TARGET=script/sepolia/RepinSepolia.s.sol:RepinSepolia
STAMP=$(date +%Y%m%d-%H%M%S)

# ---- node and manifest agree on the chain
NODE_CHAIN=$(cast chain-id --rpc-url "$RPC" 2>/dev/null) || { echo "STOP: node unreachable" >&2; exit 1; }
rd() { python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print(eval(sys.argv[2]))" "$MANIFEST" "$1"; }
MCHAIN=$(rd "d['chainId']") || { echo "STOP: manifest unreadable" >&2; exit 4; }
[ "$NODE_CHAIN" = "$MCHAIN" ] || { echo "STOP: node chain id $NODE_CHAIN != manifest chainId $MCHAIN" >&2; exit 4; }
if [ "$MODE" = execute ]; then
  [ "$CHAIN_ID" = "$NODE_CHAIN" ] || { echo "STOP: --chain-id $CHAIN_ID != node chain id $NODE_CHAIN" >&2; exit 4; }
  case "$CHAIN_ID" in 11155111|31337) ;; *) echo "STOP: only chain ids 11155111 (Sepolia) and 31337 (Anvil) are allowed" >&2; exit 4 ;; esac
fi
export LS_HOOK LS_ADAPTER LS_THRESHOLD_BPS LS_EXPECT_CHAIN_ID LS_MAX_IN LS_SWAP_TEST
LS_HOOK=$(rd "d['contracts']['hook']") && LS_ADAPTER=$(rd "d['contracts']['adapter']") || { echo "STOP: manifest lacks hook/adapter" >&2; exit 4; }
LS_THRESHOLD_BPS="$THRESHOLD"
LS_EXPECT_CHAIN_ID="$NODE_CHAIN"
[ -z "$MAX_IN" ] || LS_MAX_IN="$MAX_IN"
[ -z "$SWAP_TEST" ] || LS_SWAP_TEST="$SWAP_TEST"
echo "chainId=$NODE_CHAIN mode=$MODE thresholdBps=$THRESHOLD (target price comes from the oracle only)"

run_forge() { # LOGFILE ARGS...
  local log="$1"; shift
  forge script "$TARGET" "$@" 2>&1 | filter >"$log"
  return "${PIPESTATUS[0]}"
}
crosscheck() { # LOGFILE
  node scripts/repin-crosscheck.ts "$1"
}
show() { grep -E 'REPIN_PLAN|RESULT' "$1" | sed -E 's/^ *//' | cut -c1-400; }
stop_reason() { grep -m2 -E 'OracleUnavailable|StaleOraclePrice|PoolNotInitialized|WiringMismatch|TargetOutOfRange|TargetNotReached|WrongChain|GasPriceAboveCap|MaxInRequired|BadSwapTest|Error|revert' "$1" | cut -c1-240; }

# ---- 1) read-only plan (no signer, no transaction)
PLOG="$OUT/repin-$STAMP-plan.log"
if ! run_forge "$PLOG" --sig "plan()" --rpc-url "$RPC"; then
  echo "STOP: plan() failed (fail-closed: stale/invalid oracle, bad wiring or uninitialised pool). Nothing was sent."
  stop_reason "$PLOG"; exit 1
fi
show "$PLOG"
CC=$(crosscheck "$PLOG"); CRC=$?
echo "$CC"
[ "$CRC" = 0 ] || { echo "STOP: Solidity plan and independent TypeScript plan disagree" >&2; exit 4; }
ACTION=$(grep -o 'action=[a-z]*' "$PLOG" | head -1 | cut -d= -f2)
if [ "$ACTION" = noop ]; then echo "no-op: the pool is already within ${THRESHOLD} bps of the oracle (or at the target); nothing to do"; fi

# ---- 2) dry-run: simulate the whole transaction sequence on the node's state (no --broadcast)
if [ "$MODE" = dry ]; then
  if [ -n "$SENDER" ] && [ -n "$MAX_IN" ] && [ "$ACTION" = pull ]; then
    SLOG="$OUT/repin-$STAMP-simulation.log"
    if run_forge "$SLOG" --sig "run()" --rpc-url "$RPC" --sender "$SENDER"; then
      show "$SLOG" | grep RESULT
      echo "DRY-RUN OK (simulation only: nothing was sent; add --execute --chain-id $NODE_CHAIN to send)"
    else
      echo "DRY-RUN FAILED"; stop_reason "$SLOG"; exit 1
    fi
  else
    [ "$ACTION" != pull ] || echo "(read-only. Add --sender ADDR --max-in RAW to also simulate the swap and see its cost)"
    echo "DRY-RUN OK (read-only: nothing was sent)"
  fi
  if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT"/repin-"$STAMP"-*.log | grep -v '<url-filtered>'; then echo "STOP: URL in saved logs" >&2; exit 6; fi
  exit 0
fi

# ---- 3) execute
[ "$ACTION" = pull ] || { echo "EXECUTE: nothing to send"; exit 0; }
if [ "$LOOPBACK" != 1 ]; then
  echo "Owner duyet truoc khi ky: this will send up to 5 transactions on chain $NODE_CHAIN (spend cap $MAX_IN raw units)."
  printf 'Type the chain id (%s) to confirm: ' "$NODE_CHAIN"
  read -r ANSWER || ANSWER=""
  [ "$ANSWER" = "$NODE_CHAIN" ] || { echo "STOP: not confirmed; nothing was sent"; exit 1; }
fi
ELOG="$OUT/repin-$STAMP-execute.log"
SIGNER=(--sender "$SENDER")
if [ "$UNLOCKED" = 1 ]; then SIGNER+=(--unlocked); else SIGNER+=(--account "$ACCOUNT"); fi
if ! run_forge "$ELOG" --sig "run()" --rpc-url "$RPC" --broadcast --slow "${SIGNER[@]}"; then
  echo "EXECUTE FAILED"; stop_reason "$ELOG"; exit 1
fi
show "$ELOG" | grep RESULT
# ---- 4) post-fix check (read-only)
ALOG="$OUT/repin-$STAMP-after.log"
run_forge "$ALOG" --sig "plan()" --rpc-url "$RPC" || { echo "STOP: post-check plan() failed"; stop_reason "$ALOG"; exit 1; }
show "$ALOG"
crosscheck "$ALOG" || { echo "STOP: post-check cross-check mismatch" >&2; exit 4; }
if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT"/repin-"$STAMP"-*.log | grep -v '<url-filtered>'; then echo "STOP: URL in saved logs" >&2; exit 6; fi
grep -q 'action=noop' "$ALOG" && echo "EXECUTE OK: the pool is within ${THRESHOLD} bps of the oracle" || { echo "EXECUTE DONE but the pool is not within the threshold (cap too low?)"; exit 1; }
exit 0
