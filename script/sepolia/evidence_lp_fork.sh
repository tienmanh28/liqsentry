#!/usr/bin/env bash
# P7-3b part C (C2c): fork test of scripts/evidence_lp.ts (LP lifecycle on the position minted in stage C).
# Self-review by the model family that wrote it, NOT an independent review.
#
# On a LOCAL Anvil fork of Sepolia (own node, first free loopback port from 8845, chain id 11155111), two full
# three-stage deploys: v1 (WETH is currency1) and v2 (WETH is currency0, negative ticks), so BOTH token orders are covered.
# Per version, on its own EVM snapshot, one calldata-building command per step:
#   1. refusals that must mine nothing (nonce unchanged): bad flags (2), a wrong typed confirmation (5), a caller that is
#      not owner/approved (the SDK refuses: FAIL row, exit 1), removing more liquidity than the position holds (1),
#      increase without funds and without --with-mint (1), collect after the burn (1, last).
#   2. ordinary swaps in both directions so that the position has fees to collect (the pool's dynamic fee comes from
#      the hook's override), then `read` must show fees > 0.
#   3. increase -> swaps -> decrease 50 % -> swaps -> collect -> burn, each executed with its typed confirmation;
#      every step must exit 0 and its post-checks (liquidity exact, fees settled, balances as the step promises) must be PASS rows.
#   4. after the burn the NFT is gone: read fails (1).
# The RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL, handed only to `anvil --fork-url`, never printed or stored.
# Evidence goes OUTSIDE the repo (LS_OUT_DIR, default ~/liqsentry-clean-checks/p7/p7-3b/c2/lp-fork).
# Exit: 0 all assertions hold | 1 an assertion failed | 2 setup | 3 NOT RUN (no RPC variable) | 6 URL in logs.
set -uo pipefail
cd "$(dirname "$0")/../.."
REPO_ROOT="$PWD"
. script/sepolia/evidence_fork_common.sh

OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/c2/lp-fork}"
case "$(realpath -m "$OUT")/" in "$REPO_ROOT"/*) echo "usage: LS_OUT_DIR must be outside the repository" >&2; exit 2 ;; esac
SWAP="node scripts/evidence_swap.ts"
LP="node scripts/evidence_lp.ts"

ef_init "$OUT"
ef_start_node

jget() { python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); print(eval(sys.argv[2]))' "$1" "$2"; }
run() { # NAME EXPECTED_EXIT cmd...
  local name="$1" want="$2"; shift 2
  "$@" >"$OUT/$name.txt" 2>"$OUT/$name.err"
  expect "$name exit" "$?" "$want"
}
rev() { ef_revert "$1" || { note "  FAIL evm_revert $1"; BAD=$((BAD + 1)); }; }
nonce() { cast nonce "$SENDER" --rpc-url "$RPC"; }
row() { awk -v r="$2" '$1==r{print $2}' "$1"; } # FILE ROWID -> status
pm_liq() { cast call "$PM" "getPositionLiquidity(uint256)(uint128)" "$TID" --rpc-url "$RPC" | awk '{print $1}'; } # independent of the tool

ef_deploy v1 "$OUT/deploy-v1"
ef_deploy v2 "$OUT/deploy-v2"
[ "$BAD" = 0 ] || { note "STOP: a deploy failed"; exit 2; }
BASE=$(ef_snapshot)
OTHER=$(cast rpc eth_accounts --rpc-url "$RPC" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[1])")

step() { # VER MODE [extra args...]   executes one lifecycle step with its typed confirmation
  local ver="$1" mode="$2"; shift 2
  printf 'APPROVE-lp-%s-11155111\n' "$mode" | $LP "$mode" --manifest "$MAN" --rpc-url "$RPC" "$@" --execute --unlocked >"$OUT/$ver-lc-$mode.txt" 2>"$OUT/$ver-lc-$mode.err"
  expect "$ver-lc-$mode exit" "$?" "0"
  expect "$ver-lc-$mode liquidity row L10" "$(row "$OUT/$ver-lc-$mode.txt" L10)" "PASS"
  expect "$ver-lc-$mode balances row L12" "$(row "$OUT/$ver-lc-$mode.txt" L12)" "PASS"
}
accrue() { # VER TAG   one swap each way (fees for the position)
  for TIN in weth usdc; do
    local amt=$([ "$TIN" = weth ] && echo 20 || echo 30000)
    printf 'APPROVE-swap-11155111\n' | $SWAP --manifest "$MAN" --rpc-url "$RPC" --token-in "$TIN" --amount-in "$amt" --with-mint --execute --unlocked >"$OUT/$1-accrue-$2-$TIN.txt" 2>"$OUT/$1-accrue-$2-$TIN.err"
    expect "$1-accrue-$2-$TIN exit" "$?" "0"
  done
}

for VER in v1 v2; do
  MAN="$OUT/deploy-$VER/manifest-C.json"
  C="--manifest $MAN --rpc-url $RPC"
  PM=$(jget "$MAN" "d['uniswap']['positionManager']"); TID=$(jget "$MAN" "d['pool']['tokenId']")
  note "== $VER: wethIsCurrency0=$(jget "$MAN" "d['pool']['wethIsCurrency0']")"

  # ---- 1. refusals
  run "$VER-neg-bad-mode" 2 $LP frobnicate $C
  run "$VER-neg-unknown-flag" 2 $LP read $C --bogus
  run "$VER-neg-private-key-flag" 2 $LP read $C --private-key 0x01
  run "$VER-neg-read-execute" 2 $LP read $C --execute --unlocked
  run "$VER-neg-percent-on-increase" 2 $LP increase $C --percent 10
  run "$VER-neg-liquidity-on-collect" 2 $LP collect $C --liquidity 5
  run "$VER-neg-liquidity-not-a-number" 2 $LP increase $C --liquidity abc
  run "$VER-neg-with-mint-on-burn" 2 $LP burn $C --with-mint
  run "$VER-neg-account-without-execute" 2 $LP increase $C --account somebody
  N0=$(nonce)
  printf 'wrong\n' | $LP decrease $C --percent 10 --execute --unlocked >"$OUT/$VER-neg-confirm.txt" 2>"$OUT/$VER-neg-confirm.err"
  expect "$VER-neg-confirm exit" "$?" "5"
  run "$VER-neg-not-owner" 1 $LP decrease $C --percent 10 --caller "$OTHER"
  expect "$VER-neg-not-owner refused by the SDK" "$(grep -c 'UNAUTHORIZED_POSITION' "$OUT/$VER-neg-not-owner.txt")" "1"
  run "$VER-neg-too-much" 1 $LP decrease $C --liquidity 99999999999999999999999
  expect "$VER-neg-too-much refused by the SDK" "$(grep -c 'INVALID_INPUT' "$OUT/$VER-neg-too-much.txt")" "1"
  run "$VER-neg-no-funds" 1 $LP increase $C
  expect "$VER-neg-no-funds row" "$(grep -c 'caller holds enough' "$OUT/$VER-neg-no-funds.txt")" "1"
  expect "$VER-neg-* mined nothing (nonce)" "$(nonce)" "$N0"

  # ---- 2. fees
  accrue "$VER" 1
  run "$VER-read-fees" 0 $LP read $C --json
  cp "$OUT/$VER-read-fees.txt" "$OUT/$VER-read-fees.json"
  expect "$VER-read-fees uncollected fees > 0 (token0 or token1)" "$(jget "$OUT/$VER-read-fees.json" "int(d['data']['Lposition']['uncollected0'])+int(d['data']['Lposition']['uncollected1']) > 0")" "True"
  L0=$(jget "$OUT/$VER-read-fees.json" "d['data']['Lposition']['liquidity']")
  NB=$(nonce); BB=$(cast block-number --rpc-url "$RPC")
  run "$VER-ro-increase" 0 $LP increase $C --with-mint
  run "$VER-ro-decrease" 0 $LP decrease $C --percent 50
  run "$VER-ro-collect" 0 $LP collect $C
  run "$VER-ro-burn" 0 $LP burn $C
  expect "$VER-ro-* (read-only default) nonce unchanged" "$(nonce)" "$NB"
  expect "$VER-ro-* (read-only default) block unchanged" "$(cast block-number --rpc-url "$RPC")" "$BB"

  # ---- 3. lifecycle
  expect "$VER-cast liquidity before = manifest liquidity" "$(pm_liq)" "$L0"
  step "$VER" increase --with-mint
  L1=$(pm_liq)
  expect "$VER-cast liquidity after increase = L0 + L0/100" "$L1" "$(python3 -I -c "print($L0 + $L0 // 100)")"
  accrue "$VER" 2
  step "$VER" decrease --percent 50
  L2=$(pm_liq)
  expect "$VER-cast liquidity after decrease 50% = L1 - L1/2" "$L2" "$(python3 -I -c "print($L1 - $L1 // 2)")"
  accrue "$VER" 3
  run "$VER-read-fees-before-collect" 0 $LP read $C --json
  cp "$OUT/$VER-read-fees-before-collect.txt" "$OUT/$VER-read-fees-before-collect.json"
  expect "$VER-fees > 0 before collect (the collect check is not vacuous)" "$(jget "$OUT/$VER-read-fees-before-collect.json" "int(d['data']['Lposition']['uncollected0'])+int(d['data']['Lposition']['uncollected1']) > 0")" "True"
  step "$VER" collect
  expect "$VER-cast liquidity unchanged by collect" "$(pm_liq)" "$L2"
  step "$VER" burn
  expect "$VER-cast: ownerOf reverts after the burn" "$(cast call "$PM" "ownerOf(uint256)(address)" "$TID" --rpc-url "$RPC" >/dev/null 2>&1; echo $?)" "1"

  # ---- 4. after the burn
  NA=$(nonce); BA=$(cast block-number --rpc-url "$RPC")
  run "$VER-after-burn-read" 1 $LP read $C
  run "$VER-after-burn-collect" 1 $LP collect $C
  for M in read collect; do
    expect "$VER-after-burn-$M the only failed row is L01" "$(sed -n 's/^FAILED_IDS=//p' "$OUT/$VER-after-burn-$M.txt")" "L01"
    expect "$VER-after-burn-$M reason is POSITION_NOT_FOUND" "$(grep -c '^L01 .*FAIL.*POSITION_NOT_FOUND' "$OUT/$VER-after-burn-$M.txt")" "1"
  done
  expect "$VER-after-burn mined nothing (nonce)" "$(nonce)" "$NA"
  expect "$VER-after-burn mined nothing (block)" "$(cast block-number --rpc-url "$RPC")" "$BA"
  rev "$BASE"
  BASE=$(ef_snapshot)
done

# ---- hygiene of the saved evidence
ef_scan_logs "$OUT"
if grep -R -n -E '(^|[^0-9a-fA-F])(0x)?[0-9a-fA-F]{64}($|[^0-9a-fA-F])' "$OUT"/*.txt "$OUT"/*.err "$OUT"/*.log 2>/dev/null | grep -v 'manifest' ; then
  note "FAIL: a full 32-byte value appears in the saved tool output"
  BAD=$((BAD + 1))
else
  note "evidence scan: no full 32-byte hash in the saved tool output"
fi
note "SUMMARY LP evidence fork runner: $OK assertions OK, $BAD FAIL"
[ "$BAD" = 0 ]
