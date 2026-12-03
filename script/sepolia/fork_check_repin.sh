#!/usr/bin/env bash
# P7-3b part B fork check of the pool RE-PIN (RepinCore) on the REAL Sepolia Chainlink feed + official v4.
# Same design as fork_check.sh; the feed answer is moved with vm.mockCall (+5% / -5%) and keeps its real
# updatedAt, so the oracle stays fresh. Self-review, NOT an independent review.
# Read-only: never broadcasts, signs nothing, holds no key. Runs one forge-script process per check
# (5 checks, each from a fresh fork). The RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL by forge
# itself; it is never printed or stored, and every line of output is passed through a URL filter.
# Not part of script/ci/verify.sh (needs network); the default `forge test` suite is unaffected.
# Exit: 0 all checks PASS, 1 a check FAILED, 3 NOT RUN (variable unset), 4 address extraction failed.
set -uo pipefail
cd "$(dirname "$0")/../.."

OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/forkcheck-repin}"
TARGET=script/sepolia/ForkCheckRepin.s.sol:ForkCheckRepin
NAMES=(
  "1 oracle +5%: a worsening swap is blocked by the hook (WorseningSwapBlocked)"
  "2 re-pin pulls the pool within 20 bps of the oracle (limit = oracle target)"
  "3 after the re-pin a normal swap passes in both directions"
  "4 opposite direction (oracle -5%): blocked, pulled, normal swaps pass"
  "5 empty / very thin / pinned pool (R2-L3) can still be pulled; liquidity added after works"
)

if [ -z "${LIQSENTRY_SEPOLIA_RPC_URL:-}" ]; then
  echo "NOT RUN: LIQSENTRY_SEPOLIA_RPC_URL is not set (this is not a pass)"
  exit 3
fi
mkdir -p "$OUT"
# shellcheck disable=SC1091
. script/sepolia/addresses_env.sh >/dev/null || { echo "STOP: address extraction failed" >&2; exit 4; }

filter() { sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g'; }

FAILED=0
: >"$OUT/summary.txt"
for entry in "${NAMES[@]}"; do
  n="${entry%% *}"
  log="$OUT/check$n.log"
  forge script "$TARGET" --sig "run(uint256)" "$n" 2>&1 | filter >"$log"
  rc=${PIPESTATUS[0]}
  if [ "$rc" = 0 ] && grep -q "FORK CHECK REPIN $n PASS" "$log"; then
    echo "PASS  check $n: ${entry#* }" | tee -a "$OUT/summary.txt"
  else
    FAILED=1
    echo "FAIL  check $n (exit $rc): ${entry#* }" | tee -a "$OUT/summary.txt"
    grep -m3 -E 'Revert|revert|Error' "$log" | cut -c1-200 | tee -a "$OUT/summary.txt" || true
  fi
done

if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$OUT" | grep -v -E '<url-filtered>|book\.getfoundry\.sh|getfoundry\.sh|github\.com' ; then
  echo "STOP: a URL appears in the saved logs" >&2; exit 6
fi
echo "evidence: $OUT (no URL in saved logs)"
[ "$FAILED" = 0 ] && echo "FORK CHECK REPIN RESULT: ALL 5 PASS (read-only; nothing was broadcast)" || echo "FORK CHECK REPIN RESULT: FAILED"
exit "$FAILED"
