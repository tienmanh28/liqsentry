#!/usr/bin/env bash
# P7-3b fork check (maxAge 7200, hook + adapter + router on the REAL Sepolia Chainlink feed).
# Read-only: never broadcasts, signs nothing, holds no key. Runs one forge-script process per check
# (4 checks, each from a fresh fork). The RPC URL is read from LIQSENTRY_SEPOLIA_RPC_URL by forge
# itself; it is never printed or stored, and every line of output is passed through a URL filter.
# Not part of script/ci/verify.sh (needs network); the default `forge test` suite is unaffected.
# Exit: 0 all checks PASS, 1 a check FAILED, 3 NOT RUN (variable unset), 4 address extraction failed.
set -uo pipefail
cd "$(dirname "$0")/../.."

OUT="${LS_OUT_DIR:-$HOME/liqsentry-clean-checks/p7/p7-3b/forkcheck}"
TARGET=script/sepolia/ForkCheckMaxAge.s.sol:ForkCheckMaxAge
NAMES=(
  "1 latestPrice18 == answer*1e10 from latestRoundData, 18 decimals"
  "2 swap passes at age 7200, blocked (StaleOraclePrice) at age 7201"
  "3 hook maxAge != adapter maxAge: effective limit is min()"
  "4 feed decimals() changed: swap blocked (OracleDecimalsMismatch)"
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
  if [ "$rc" = 0 ] && grep -q "FORK CHECK $n PASS" "$log"; then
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
[ "$FAILED" = 0 ] && echo "FORK CHECK RESULT: ALL 4 PASS (read-only; nothing was broadcast)" || echo "FORK CHECK RESULT: FAILED"
exit "$FAILED"
