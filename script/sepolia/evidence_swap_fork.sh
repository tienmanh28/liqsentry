#!/usr/bin/env bash
# P7-3b part C (C2a + C2b): fork test of the swap evidence tools
#   scripts/evidence_swap.ts           successful exact-in swap through the UniversalRouter (SDK-built)
#   scripts/evidence_blocked_swap.ts   swap blocked by the TradeGuard hook (eth_call) + the scenario that creates the state
# Self-review by the model family that wrote it, NOT an independent review.
#
# On a LOCAL Anvil fork of Sepolia (own node, first free loopback port from 8845, chain id 11155111), two full
# three-stage deploys of the C1 procedure: v1 (WETH is currency1) and v2 (WETH is currency0), so BOTH token orders are
# covered. Per version, each part on its own EVM snapshot:
#   1. usage/guard negatives: unknown flag (2), --private-key refused (2), RPC variable unset (3), read-only check
#      refuses --execute (2), a wrong typed confirmation mines nothing (5, nonce unchanged).
#   2. successful swap in BOTH directions (token-in weth, token-in usdc): mined, price moved the right way, balances exact.
#   3. RED before green, pool at the oracle price: the check says NEITHER direction is blocked, so
#      `--expect weth-in=blocked` and `--expect usdc-in=blocked` must FAIL (exit 1), `allowed,allowed` must pass.
#   4. scenario push weth-in, then push usdc-in (each from its own snapshot): the pool is pushed past the limit by
#      ordinary swaps (each one allowed, no code change). Then the check must report the pushing direction
#      BLOCKED (hook revert WorseningSwapBlocked, selector recorded, hook is the WrappedError target) and the
#      opposite direction not blocked; the FLIPPED expectation must FAIL (exit 1). The check mines nothing
#      (block number and nonce unchanged: eth_call evidence, P0-D06). A small opposite-direction swap is MINED.
#   5. `--token-in auto` picks the improving direction and is mined while the other direction is blocked.
# The RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL, handed only to `anvil --fork-url`, never printed or stored.
# Evidence goes OUTSIDE the repo (LS_OUT_DIR, default ~/liqsentry-clean-checks/p7/p7-3b/c2/swap-fork).
# Exit: 0 all assertions hold | 1 an assertion failed | 2 setup | 3 NOT RUN (no RPC variable) | 6 URL in logs.
set -uo pipefail
cd "$(dirname "$0")/../.."
REPO_ROOT="$PWD"
. script/sepolia/evidence_fork_common.sh

OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/c2/swap-fork}"
case "$(realpath -m "$OUT")/" in "$REPO_ROOT"/*) echo "usage: LS_OUT_DIR must be outside the repository" >&2; exit 2 ;; esac
SWAP="node scripts/evidence_swap.ts"
BLK="node scripts/evidence_blocked_swap.ts"

ef_init "$OUT"
ef_start_node

jget() { # FILE PYEXPR over d (the parsed JSON)
  python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); print(eval(sys.argv[2]))' "$1" "$2"
}
run() { # NAME EXPECTED_EXIT cmd... (stdout -> $OUT/NAME.txt, stderr -> $OUT/NAME.err)
  local name="$1" want="$2"; shift 2
  "$@" >"$OUT/$name.txt" 2>"$OUT/$name.err"
  expect "$name exit" "$?" "$want"
}
nonce() { cast nonce "$SENDER" --rpc-url "$RPC"; }
rev() { ef_revert "$1" || { note "  FAIL evm_revert $1"; BAD=$((BAD + 1)); }; }
HOOK_ERR_SELECTOR=$(cast sig "WorseningSwapBlocked(uint256,uint256)")
note "guard error selector (from the signature in src/tradeguard/LiqSentryHook.sol): $HOOK_ERR_SELECTOR"

ef_deploy v1 "$OUT/deploy-v1"
ef_deploy v2 "$OUT/deploy-v2"
[ "$BAD" = 0 ] || { note "STOP: a deploy failed"; exit 2; }
BASE=$(ef_snapshot)

for VER in v1 v2; do
  MAN="$OUT/deploy-$VER/manifest-C.json"
  WIC0=$(jget "$MAN" "d['pool']['wethIsCurrency0']")
  note "== $VER: wethIsCurrency0=$WIC0"
  C="--manifest $MAN --rpc-url $RPC"
  EXEC="--execute --unlocked"

  # ---- 1. negatives
  run "$VER-neg-unknown-flag" 2 $SWAP $C --bogus
  run "$VER-neg-private-key-flag" 2 $SWAP $C --private-key 0x01
  run "$VER-neg-check-execute" 2 $BLK check $C --execute
  run "$VER-neg-account-without-execute" 2 $SWAP $C --account somebody
  env -u LIQSENTRY_SEPOLIA_RPC_URL $SWAP --manifest "$MAN" >"$OUT/$VER-neg-no-rpc.txt" 2>"$OUT/$VER-neg-no-rpc.err"
  expect "$VER-neg-no-rpc exit (NOT RUN)" "$?" "3"
  N0=$(nonce)
  printf 'wrong\n' | $SWAP $C --with-mint $EXEC >"$OUT/$VER-neg-confirm.txt" 2>"$OUT/$VER-neg-confirm.err"
  expect "$VER-neg-confirm exit" "$?" "5"
  expect "$VER-neg-confirm sent nothing (nonce)" "$(nonce)" "$N0"

  # ---- 2. successful swaps, both directions
  S1=$(ef_snapshot)
  for TIN in weth usdc; do
    printf 'APPROVE-swap-11155111\n' | $SWAP $C --token-in "$TIN" --with-mint $EXEC >"$OUT/$VER-swap-$TIN.txt" 2>"$OUT/$VER-swap-$TIN.err"
    expect "$VER-swap-$TIN exit" "$?" "0"
    for ROW in S08 S09 S10; do
      expect "$VER-swap-$TIN row $ROW" "$(awk -v r="$ROW" '$1==r{print $2}' "$OUT/$VER-swap-$TIN.txt")" "PASS"
    done
  done
  # read-only default of the swap tool: nothing is mined, calldata is only described
  N1=$(nonce); B1=$(cast block-number --rpc-url "$RPC")
  run "$VER-swap-readonly" 0 $SWAP $C --token-in weth --with-mint --json
  expect "$VER-swap-readonly nonce unchanged" "$(nonce)" "$N1"
  expect "$VER-swap-readonly block unchanged" "$(cast block-number --rpc-url "$RPC")" "$B1"
  rev "$S1"

  # ---- 3. RED before green at the oracle price
  run "$VER-red-pre-weth-blocked" 1 $BLK check $C --expect weth-in=blocked
  run "$VER-red-pre-usdc-blocked" 1 $BLK check $C --expect usdc-in=blocked
  run "$VER-green-pre-allowed" 0 $BLK check $C --expect weth-in=allowed,usdc-in=allowed

  # ---- 4. scenario per pushing direction
  for PUSH in weth-in usdc-in; do
    OPP=$([ "$PUSH" = weth-in ] && echo usdc-in || echo weth-in)
    S2=$(ef_snapshot)
    printf 'APPROVE-scenario-11155111\n' | $BLK scenario $C --push "$PUSH" --control-swap $EXEC >"$OUT/$VER-scn-$PUSH.txt" 2>"$OUT/$VER-scn-$PUSH.err"
    expect "$VER-scn-$PUSH exit" "$?" "0"
    expect "$VER-scn-$PUSH deviation row C90" "$(awk '$1=="C90"{print $2}' "$OUT/$VER-scn-$PUSH.txt")" "PASS"
    expect "$VER-scn-$PUSH control swap row E01" "$(awk '$1=="E01"{print $2}' "$OUT/$VER-scn-$PUSH.txt")" "PASS"
    N2=$(nonce); B2=$(cast block-number --rpc-url "$RPC")
    run "$VER-blocked-$PUSH-green" 0 $BLK check $C --expect "$PUSH=blocked,$OPP=allowed" --json
    cp "$OUT/$VER-blocked-$PUSH-green.txt" "$OUT/$VER-blocked-$PUSH-green.json"
    expect "$VER-blocked-$PUSH check mined nothing (nonce)" "$(nonce)" "$N2"
    expect "$VER-blocked-$PUSH check mined nothing (block)" "$(cast block-number --rpc-url "$RPC")" "$B2"
    J="$OUT/$VER-blocked-$PUSH-green.json"
    expect "$VER-blocked-$PUSH router verdict" "$(jget "$J" "[p['router']['verdict'] for p in d['data']['Bprobes'] if p['which']=='$PUSH'][0]")" "BLOCKED_WORSENING"
    expect "$VER-blocked-$PUSH quoter verdict" "$(jget "$J" "[p['quoter']['verdict'] for p in d['data']['Bprobes'] if p['which']=='$PUSH'][0]")" "BLOCKED_WORSENING"
    expect "$VER-blocked-$PUSH recorded selector" "$(jget "$J" "[p['router']['selector'] for p in d['data']['Bprobes'] if p['which']=='$PUSH'][0]")" "$HOOK_ERR_SELECTOR"
    expect "$VER-blocked-$PUSH opposite not blocked" "$(jget "$J" "[p['router']['verdict'] for p in d['data']['Bprobes'] if p['which']=='$OPP'][0]")" "FAILED_AFTER_HOOK"
    expect "$VER-blocked-$PUSH schema" "$(jget "$J" "d['schema']")" "liqsentry-p7-evidence/1"
    # RED: the flipped expectations must fail, the tool must not agree with a wrong direction
    run "$VER-red-flip-$PUSH" 1 $BLK check $C --expect "$OPP=blocked"
    run "$VER-red-flip2-$PUSH" 1 $BLK check $C --expect "$PUSH=allowed"
    # 5. the improving direction is chosen by `auto` and mined while the other is blocked
    printf 'APPROVE-swap-11155111\n' | $SWAP $C --token-in auto --with-mint $EXEC >"$OUT/$VER-auto-$PUSH.txt" 2>"$OUT/$VER-auto-$PUSH.err"
    expect "$VER-auto-$PUSH exit" "$?" "0"
    EXPECT_TOKEN=$([ "$PUSH" = weth-in ] && echo mockUSDC || echo mockWETH)
    expect "$VER-auto-$PUSH picked the improving token" "$(sed -n 's/^N06 .*| \(mock[A-Za-z]*\).*/\1/p' "$OUT/$VER-auto-$PUSH.txt")" "$EXPECT_TOKEN"
    run "$VER-blocked-$PUSH-still" 0 $BLK check $C --expect "$PUSH=blocked"
    rev "$S2"
  done
  rev "$BASE"
  BASE=$(ef_snapshot)
done

# ---- hygiene of the saved evidence: no non-local URL, no real RPC URL, no full 32-byte hash outside calldata JSON
ef_scan_logs "$OUT"
if grep -R -n -E '(^|[^0-9a-fA-F])(0x)?[0-9a-fA-F]{64}($|[^0-9a-fA-F])' "$OUT"/*.txt "$OUT"/*.err "$OUT"/*.log 2>/dev/null | grep -v 'manifest' ; then
  note "FAIL: a full 32-byte value appears in the saved tool output"
  BAD=$((BAD + 1))
else
  note "evidence scan: no full 32-byte hash in the saved tool output"
fi
note "SUMMARY swap evidence fork runner: $OK assertions OK, $BAD FAIL"
[ "$BAD" = 0 ]
