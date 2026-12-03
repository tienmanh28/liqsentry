#!/usr/bin/env bash
# P7-3b part D (D1): fork test of the READ-ONLY mode `real-readonly` of scripts/evidence_blocked_swap.ts
# Self-review by the model family that wrote it, NOT an independent review.
#
# On a LOCAL Anvil fork of Sepolia (own node, first free loopback port from 8845, chain id 11155111), two full
# three-stage deploys of the C1 procedure: v1 (WETH is currency1) and v2 (WETH is currency0). Per version, each case on
# its own EVM snapshot. EVERY run of the mode goes through scripts/evidence_rpc_recorder.ts, a proxy that logs the method
# name of every JSON-RPC request, so "the mode never signs or sends" is proved from the wire, not from the code.
#   1. usage negatives: --execute / --unlocked / --push / --expect / unknown flag / bad numbers (exit 2); RPC variable
#      unset and no --rpc-url (exit 3).
#   2. case (b) INSUFFICIENT BALANCE: the caller holds no mock tokens. Exit 3 (NOT RUN, not a pass); both directions print
#      KHÔNG ĐỦ SỐ DƯ with the amount to mint. Then exactly that amount is minted (test setup, local node) and the
#      mode must find the block: the stated amount is sufficient.
#   3. case (a) ENOUGH BALANCE: the smallest push after which the hook rejects the probe is found in BOTH directions;
#      the hook error is WorseningSwapBlocked (selector from the signature), the WrappedError target is the pool hook, the
#      deviation computed from the hook's own numbers is above the limit, and the same amount as ONE swap is not blocked.
#      The run mines nothing (nonce and block unchanged) and the recorded RPC methods are inside the five-method allowlist.
#   3b. CONFIRMATION AGAINST REALITY: the found push is MINED as one ordinary swap; afterwards the existing eth_call
#      check (Part C) must report that direction BLOCKED with the SAME hook numbers the composite eth_call predicted.
#   4. case (c) POOL ALREADY BEYOND THE LIMIT: the price is moved OUTSIDE the mode under test (Part C scenario mode, mined
#      ordinary swaps). The mode must say "bị chặn tự nhiên" for the pushed direction, a control PASS for the other
#      direction, and must not search (few eth_calls).
#   5. the recorder detects a send: a mined swap through the same proxy shows eth_sendTransaction in the log.
# The RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL, handed only to `anvil --fork-url`, never printed or stored.
# Evidence goes OUTSIDE the repo (LS_OUT_DIR, default ~/liqsentry-clean-checks/p7/p7-3b/d1/guard-fork).
# Exit: 0 all assertions hold | 1 an assertion failed | 2 setup | 3 NOT RUN (no RPC variable) | 6 URL in logs.
set -uo pipefail
cd "$(dirname "$0")/../.."
REPO_ROOT="$PWD"
. script/sepolia/evidence_fork_common.sh

OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/d1/guard-fork}"
case "$(realpath -m "$OUT")/" in "$REPO_ROOT"/*) echo "usage: LS_OUT_DIR must be outside the repository" >&2; exit 2 ;; esac
SWAP="node scripts/evidence_swap.ts"
BLK="node scripts/evidence_blocked_swap.ts"
REC="node scripts/evidence_rpc_recorder.ts"
ALLOWED_METHODS='eth_chainId|eth_blockNumber|eth_getBlockByNumber|eth_call|eth_getCode'

ef_init "$OUT"
ef_start_node

jget() { # FILE PYEXPR over d (the parsed JSON)
  python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); print(eval(sys.argv[2]))' "$1" "$2"
}
nonce() { cast nonce "$SENDER" --rpc-url "$RPC"; }
rev() { ef_revert "$1" || { note "  FAIL evm_revert $1"; BAD=$((BAD + 1)); }; }
mint() { # TOKEN AMOUNT (test setup on the LOCAL node: a public mock mint from the dev account)
  cast send "$1" "mint(address,uint256)" "$SENDER" "$2" --unlocked --from "$SENDER" --rpc-url "$RPC" >/dev/null
}
HOOK_ERR_SELECTOR=$(cast sig "WorseningSwapBlocked(uint256,uint256)")
note "guard error selector (from the signature in src/tradeguard/LiqSentryHook.sol): $HOOK_ERR_SELECTOR"

REC_PID=""
rec_start() { # LOGFILE -> sets PROXY
  rm -f "$OUT/rec.port"
  $REC --upstream "$RPC" --log "$1" --port-file "$OUT/rec.port" &
  REC_PID=$!
  PIDS+=($REC_PID)
  for _ in $(seq 1 100); do [ -s "$OUT/rec.port" ] && break; sleep 0.1; done
  [ -s "$OUT/rec.port" ] || { echo "STOP: recorder did not start" >&2; exit 2; }
  PROXY="http://${HOST}:$(cat "$OUT/rec.port")"
}
rec_stop() { [ -n "$REC_PID" ] && { kill "$REC_PID" 2>/dev/null; wait "$REC_PID" 2>/dev/null; }; REC_PID=""; }

ro() { # NAME WANT_EXIT [extra args]: the mode through the recorder; table to NAME.txt, wire log to NAME.rpc
  local name="$1" want="$2"; shift 2
  rec_start "$OUT/$name.rpc"
  $BLK real-readonly --manifest "$MAN" --rpc-url "$PROXY" "$@" >"$OUT/$name.txt" 2>"$OUT/$name.err"
  local code=$?
  rec_stop
  expect "$name exit" "$code" "$want"
  expect "$name wire: at least one request recorded" "$([ "$(wc -l <"$OUT/$name.rpc")" -gt 0 ] && echo yes || echo no)" "yes"
  expect "$name wire: only allowlisted methods ($(sort -u "$OUT/$name.rpc" | tr '\n' ' '))" "$(grep -v -x -E "$ALLOWED_METHODS" "$OUT/$name.rpc" | grep -c . )" "0"
  expect "$name wire: no transaction, no anvil_/evm_/debug_ method" "$(grep -c -E 'send|anvil_|evm_|debug_|personal|sign|override' "$OUT/$name.rpc")" "0"
}
row() { awk -v r="$2" '$1==r{print $2}' "$OUT/$1.txt"; } # FILE-NAME ROW-ID -> PASS/FAIL/INFO/NOT

ef_deploy v1 "$OUT/deploy-v1"
ef_deploy v2 "$OUT/deploy-v2"
[ "$BAD" = 0 ] || { note "STOP: a deploy failed"; exit 2; }
BASE=$(ef_snapshot)

for VER in v1 v2; do
  MAN="$OUT/deploy-$VER/manifest-C.json"
  WETH=$(jget "$MAN" "d['contracts']['mockWeth']")
  USDC=$(jget "$MAN" "d['contracts']['mockUsdc']")
  WIC0=$(jget "$MAN" "d['pool']['wethIsCurrency0']")
  C="--manifest $MAN --rpc-url $RPC"
  EXEC="--execute --unlocked"
  note "== $VER: wethIsCurrency0=$WIC0"

  # ---- 1. usage negatives (nothing is sent: the nonce does not move)
  N0=$(nonce)
  for NEG in "--execute" "--unlocked" "--push weth-in" "--expect weth-in=blocked" "--control-swap" "--bogus" "--ceiling-usd abc" "--ceiling-usd 0" "--probe-usd 0" "--ceiling-usd 5 --probe-usd 10"; do
    NAME="$VER-neg-$(echo "$NEG" | tr -c 'a-z0-9\n' '-')"
    # shellcheck disable=SC2086
    $BLK real-readonly $C $NEG >"$OUT/$NAME.txt" 2>"$OUT/$NAME.err"
    expect "$NAME exit (usage)" "$?" "2"
  done
  env -u LIQSENTRY_SEPOLIA_RPC_URL $BLK real-readonly --manifest "$MAN" >"$OUT/$VER-neg-no-rpc.txt" 2>"$OUT/$VER-neg-no-rpc.err"
  expect "$VER-neg-no-rpc exit (NOT RUN)" "$?" "3"
  expect "$VER-neg nothing sent (nonce)" "$(nonce)" "$N0"

  # ---- 2. case (b): no balance -> KHÔNG ĐỦ SỐ DƯ, exit 3, then exactly the stated amount is enough
  S1=$(ef_snapshot)
  ro "$VER-b-nobalance" 3
  expect "$VER-b rows R12/R22 are NOT RUN" "$(row "$VER-b-nobalance" R12) $(row "$VER-b-nobalance" R22)" "NOT NOT"
  expect "$VER-b prints KHÔNG ĐỦ SỐ DƯ for both directions" "$(grep -c 'KHÔNG ĐỦ SỐ DƯ' "$OUT/$VER-b-nobalance.txt")" "2"
  expect "$VER-b no FAIL row" "$(grep -c ' FAIL ' "$OUT/$VER-b-nobalance.txt")" "0"
  MINT_WETH=$(grep '^R1[0-9] ' "$OUT/$VER-b-nobalance.txt" | sed -n 's/.*(\([0-9]*\) units).*/\1/p')
  MINT_USDC=$(grep '^R2[0-9] ' "$OUT/$VER-b-nobalance.txt" | sed -n 's/.*(\([0-9]*\) units).*/\1/p')
  note "  stated mint amounts: mockWETH $MINT_WETH units, mockUSDC $MINT_USDC units"
  expect "$VER-b the mint amounts are numbers" "$([[ "$MINT_WETH" =~ ^[0-9]+$ && "$MINT_USDC" =~ ^[0-9]+$ ]] && echo yes || echo no)" "yes"
  expect "$VER-b the amount-to-mint line names the real mint function selector" "$(grep -c "selector $(cast sig 'mint(address,uint256)')" "$OUT/$VER-b-nobalance.txt")" "2"
  mint "$WETH" "$MINT_WETH"; mint "$USDC" "$MINT_USDC"
  ro "$VER-b-after-stated-mint" 0
  expect "$VER-b after minting exactly the stated amount: weth-in blocked found" "$(row "$VER-b-after-stated-mint" R12)" "PASS"
  expect "$VER-b after minting exactly the stated amount: usdc-in blocked found" "$(row "$VER-b-after-stated-mint" R22)" "PASS"
  rev "$S1"

  # ---- 3. case (a): enough balance
  S2=$(ef_snapshot)
  mint "$WETH" 2000000000000000000000      # 2000 mockWETH
  mint "$USDC" 2000000000000               # 2 000 000 mockUSDC
  N2=$(nonce); B2=$(cast block-number --rpc-url "$RPC")
  ro "$VER-a-funded" 0
  ro "$VER-a-funded-json" 0 --json
  cp "$OUT/$VER-a-funded-json.txt" "$OUT/$VER-a-funded.json"
  expect "$VER-a mined nothing (nonce)" "$(nonce)" "$N2"
  expect "$VER-a mined nothing (block)" "$(cast block-number --rpc-url "$RPC")" "$B2"
  J="$OUT/$VER-a-funded.json"
  expect "$VER-a schema" "$(jget "$J" "d['schema']")" "liqsentry-p7-evidence/1"
  expect "$VER-a no FAIL row" "$(jget "$J" "d['summary']['fail']")" "0"
  for W in weth-in usdc-in; do
    O="[o for o in d['data']['realReadonly']['outcomes'] if o['which']=='$W'][0]"
    expect "$VER-a $W outcome" "$(jget "$J" "$O['kind']")" "found"
    expect "$VER-a $W recorded hook error selector" "$(jget "$J" "$O['selector']")" "$HOOK_ERR_SELECTOR"
    expect "$VER-a $W deviation from the hook's own numbers is above the limit (200)" "$(jget "$J" "int($O['devBps']) > 200")" "True"
    expect "$VER-a $W push found is positive" "$(jget "$J" "int($O['push']) > 0")" "True"
  done
  for R in R12 R13 R22 R23; do expect "$VER-a row $R" "$(row "$VER-a-funded" $R)" "PASS"; done
  expect "$VER-a one swap of the same size is NOT blocked (hook decides on the pre-swap price)" "$(grep -c 'FAILED_AFTER_HOOK (not blocked' "$OUT/$VER-a-funded.txt")" "2"

  # ---- 3b. confirmation against reality: mine the found push as ONE ordinary swap, then the Part C check must see a block
  for W in weth-in usdc-in; do
    S3=$(ef_snapshot)
    O="[o for o in d['data']['realReadonly']['outcomes'] if o['which']=='$W'][0]"
    PUSH=$(jget "$J" "$O['push']")
    PRED_P=$(jget "$J" "$O['hookP']")
    if [ "$W" = weth-in ]; then TIN=weth; TOK="$WETH"; OPP=usdc-in; else TIN=usdc; TOK="$USDC"; OPP=weth-in; fi
    DEC=$(cast call "$TOK" "decimals()(uint8)" --rpc-url "$RPC")
    HUMAN=$(cast format-units "$PUSH" "$DEC")
    printf 'APPROVE-swap-11155111\n' | $SWAP $C --token-in "$TIN" --amount-in "$HUMAN" --with-mint $EXEC >"$OUT/$VER-real-push-$W.txt" 2>"$OUT/$VER-real-push-$W.err"
    expect "$VER-real-push-$W: the push is MINED as one ordinary swap (the hook allowed it)" "$?" "0"
    $BLK check $C --expect "$W=blocked,$OPP=allowed" --json >"$OUT/$VER-real-check-$W.json" 2>"$OUT/$VER-real-check-$W.err"
    expect "$VER-real-check-$W: after the real push the guard BLOCKS $W and allows $OPP" "$?" "0"
    REAL_P=$(jget "$OUT/$VER-real-check-$W.json" "[p['router']['args'][0] for p in d['data']['Bprobes'] if p['which']=='$W'][0]")
    expect "$VER-real-check-$W: the hook's pool price equals what the composite eth_call predicted" "$REAL_P" "$PRED_P"
    rev "$S3"
  done
  rev "$S2"

  # ---- 4. case (c): the pool is ALREADY beyond the limit (moved outside the mode under test), per pushed direction
  for PUSH in weth-in usdc-in; do
    OPP=$([ "$PUSH" = weth-in ] && echo usdc-in || echo weth-in)
    S4=$(ef_snapshot)
    printf 'APPROVE-scenario-11155111\n' | $BLK scenario $C --push "$PUSH" $EXEC >"$OUT/$VER-c-setup-$PUSH.txt" 2>"$OUT/$VER-c-setup-$PUSH.err"
    expect "$VER-c setup $PUSH (price moved by the Part C scenario, not by the mode)" "$?" "0"
    N4=$(nonce); B4=$(cast block-number --rpc-url "$RPC")
    ro "$VER-c-natural-$PUSH" 0
    expect "$VER-c-$PUSH mined nothing (nonce)" "$(nonce)" "$N4"
    expect "$VER-c-$PUSH mined nothing (block)" "$(cast block-number --rpc-url "$RPC")" "$B4"
    expect "$VER-c-$PUSH says bị chặn tự nhiên once" "$(grep -c 'bị chặn tự nhiên' "$OUT/$VER-c-natural-$PUSH.txt")" "1"
    PROW=$([ "$PUSH" = weth-in ] && echo R11 || echo R21)
    OROW=$([ "$PUSH" = weth-in ] && echo R21 || echo R11)
    expect "$VER-c-$PUSH pushed direction row $PROW" "$(row "$VER-c-natural-$PUSH" $PROW)" "PASS"
    expect "$VER-c-$PUSH control (improving direction $OPP) row $OROW" "$(row "$VER-c-natural-$PUSH" $OROW)" "PASS"
    # 13 calls = state reads + one small swap per direction; a bisection alone costs dozens (the funded run uses 47)
    NAT_CALLS=$(grep -c -x eth_call "$OUT/$VER-c-natural-$PUSH.rpc")
    expect "$VER-c-$PUSH no search: $NAT_CALLS eth_calls (<= 20; the funded run, which bisects, uses more)" "$([ "$NAT_CALLS" -le 20 ] && echo yes || echo no)" "yes"
    rev "$S4"
  done

  # ---- 5. the recorder DOES see a send: a mined swap through the same proxy
  S5=$(ef_snapshot)
  rec_start "$OUT/$VER-recorder-control.rpc"
  printf 'APPROVE-swap-11155111\n' | $SWAP --manifest "$MAN" --rpc-url "$PROXY" --token-in weth --with-mint $EXEC >"$OUT/$VER-recorder-control.txt" 2>"$OUT/$VER-recorder-control.err"
  expect "$VER-recorder-control: a mined swap" "$?" "0"
  rec_stop
  expect "$VER-recorder-control: eth_sendTransaction IS visible in the wire log (the detector works)" "$([ "$(grep -c -x -E 'eth_sendTransaction|eth_sendRawTransaction' "$OUT/$VER-recorder-control.rpc")" -gt 0 ] && echo yes || echo no)" "yes"
  rev "$S5"

  rev "$BASE"
  BASE=$(ef_snapshot)
done

# ---- hygiene of the saved evidence: no non-local URL, no real RPC URL, no full 32-byte hash in the tool output
ef_scan_logs "$OUT"
if grep -R -n -E '(^|[^0-9a-fA-F])(0x)?[0-9a-fA-F]{64}($|[^0-9a-fA-F])' "$OUT"/*.txt "$OUT"/*.err "$OUT"/*.rpc "$OUT"/*.log 2>/dev/null | grep -v 'manifest' ; then
  note "FAIL: a full 32-byte value appears in the saved tool output"
  BAD=$((BAD + 1))
else
  note "evidence scan: no full 32-byte hash in the saved tool output"
fi
note "SUMMARY guard (real-readonly) fork runner: $OK assertions OK, $BAD FAIL"
[ "$BAD" = 0 ]
