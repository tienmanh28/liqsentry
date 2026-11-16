#!/usr/bin/env bash
# P2-04: full verification matrix, fail-fast (identical locally and in CI). Run after
# script/ci/bootstrap.sh. Uses only the checksum-verified compilers in .tools/ (no svm download,
# FOUNDRY_OFFLINE) and a fresh, self-managed loopback Anvil node for the end-to-end flow.
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
export FOUNDRY_OFFLINE=true
export FOUNDRY_SOLC="${ROOT}/.tools/solc-0.8.26"
LOG=out-ci
mkdir -p "$LOG"
step() { printf '\n== %s\n' "$*"; }

step "tracked-file hygiene (no generated outputs, binaries or secrets in Git)"
tracked=$(git ls-files | grep -E '^(out|out-permit2|out-p203|out-p302|out-p4|out-ci|cache|cache-permit2|broadcast|\.tools)/|(^|/)\.env($|\.)' \
  | grep -vE '(^|/)\.env\.example$' || true)
if [ -n "$tracked" ]; then
  echo "STOP: generated/secret paths are tracked:" >&2
  echo "$tracked" >&2
  exit 2
fi
if git grep -nIE -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' \
  -e '(PRIVATE_KEY|MNEMONIC|SEED_PHRASE|API_KEY)[[:space:]]*[:=][[:space:]]*["'"'"']?[0-9A-Za-z]' \
  -- ':!lib' ':!script/ci/verify.sh'; then
  echo "STOP: credential-like assignment in a tracked file" >&2
  exit 2
fi
if git grep -nIE '0x[0-9a-fA-F]{64}' -- src script .github ':!script/ci/verify.sh'; then
  echo "STOP: 32-byte hex literal (possible private key) in src/script/.github" >&2
  exit 2
fi
# WP-3 web app: no key material and no local signer in the frontend source or its test harness.
if git grep -nIE '0x[0-9a-fA-F]{64}' -- apps/web ':!apps/web/package-lock.json'; then
  echo "STOP: 32-byte hex literal in apps/web" >&2
  exit 2
fi
if git grep -nIE 'privateKeyToAccount|mnemonicToAccount|hdKeyToAccount|generatePrivateKey' -- apps/web; then
  echo "STOP: local signer/key API referenced in apps/web" >&2
  exit 2
fi
echo "hygiene: PASS"

step "toolchain and effective configuration"
forge --version | head -2
"$FOUNDRY_SOLC" --version | tail -1
"${ROOT}/.tools/solc-0.8.17" --version | tail -1
forge config >"$LOG/forge-config.txt"

step "formatting"
forge fmt --check

step "memory-bounded staged build: Permit2 (0.8.17) + each viaIR entry file + full build (0.8.26)"
script/ci/staged_build.sh 2>&1 | tee "$LOG/staged-build.log"
grep -q "STAGED_BUILD: PASS" "$LOG/staged-build.log"

summary() { # <log>
  local line
  line=$(grep -E '^Ran [0-9]+ test suites' "$1" | tail -1)
  echo "$line"
  echo "$line" | grep -qE ': [0-9]+ tests passed, 0 failed, 0 skipped' || {
    echo "STOP: failed or skipped tests" >&2
    exit 4
  }
}

step "P4-01 independent exact-rational vectors are current (Python fractions reference)"
python3 -I test/tradeguard/reference/tradeguard_reference.py --check

step "unit + fuzz(256) + stateful invariants + v4/Router/Permit2/seeder + P4 TradeGuard"
forge test -vv 2>&1 | tee "$LOG/test-default.log"
summary "$LOG/test-default.log"

step "same suite with --fuzz-runs 1024"
forge test -vv --fuzz-runs 1024 2>&1 | tee "$LOG/test-fuzz1024.log"
summary "$LOG/test-fuzz1024.log"

step "P2-03 local Anvil end-to-end transactions and receipts (fresh own node)"
script/local/p203_run.sh 2>&1 | tee "$LOG/anvil-e2e.log"
grep -q "P203_VERIFY: PASS" "$LOG/anvil-e2e.log"

step "P3-02 official LP NFT lifecycle on a fresh local Anvil (mined receipts + negatives)"
script/local/p302_run.sh 2>&1 | tee "$LOG/anvil-p302.log"
grep -q "P302_VERIFY: PASS" "$LOG/anvil-p302.log"

step "P4-04 TradeGuard on a fresh local Anvil (CREATE2 hook, guarded swaps, mined reverts, stale-oracle LP exit)"
script/local/p4_run.sh 2>&1 | tee "$LOG/anvil-p4.log"
grep -q "P4_VERIFY: PASS" "$LOG/anvil-p4.log"

step "TypeScript SDK (WP-1 + WP-2): strict typecheck, unit tests, Anvil integration (fresh own nodes)"
(cd packages/sdk && npm run typecheck && npm test && npm run test:anvil) 2>&1 | tee "$LOG/sdk.log"
grep -q '"WP1_ANVIL":"PASS"' "$LOG/sdk.log"
grep -q '"WP2_ANVIL":"PASS"' "$LOG/sdk.log"

step "WP-3 web app: strict typecheck, unit tests, production build + Playwright browser E2E on a fresh Anvil devstack"
(cd apps/web && npm run typecheck && npm test && npm run e2e) 2>&1 | tee "$LOG/web.log"
grep -qE '^ℹ fail 0$' "$LOG/web.log"
grep -qE '^ +[0-9]+ passed' "$LOG/web.log"
if grep -qE '^ +[0-9]+ (failed|flaky|skipped)' "$LOG/web.log"; then
  echo "STOP: browser E2E failed, flaky or skipped" >&2
  exit 4
fi

echo
echo "VERIFY: PASS"
