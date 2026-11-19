#!/usr/bin/env bash
# P2-04: reproducible bootstrap for a FRESH checkout (identical commands locally and in CI).
# - Initializes exactly the pinned dependency closure (gitlinks are the pins; fails on drift).
# - Verifies the Foundry toolchain version/commit.
# - Downloads both Solidity compilers from a pinned solc-bin commit into .tools/ (gitignored)
#   and verifies SHA-256 before use. Nothing global is modified.
set -euo pipefail
cd "$(dirname "$0")/../.."

SOLC_BIN_COMMIT=d0728e01505f60b6d0c1bf66c6db5bfeb1cad7fd
FOUNDRY_VERSION=1.7.1
FOUNDRY_COMMIT=4072e48705af9d93e3c0f6e29e93b5e9a40caed8

if [ "$(uname -sm)" != "Linux x86_64" ]; then
  echo "STOP: pinned compiler checksums exist for linux-amd64 only (got $(uname -sm))" >&2
  exit 2
fi

echo "== pinned git dependency closure"
git submodule update --init lib/v4-periphery lib/universal-router lib/v2-core lib/v3-core
git -C lib/v4-periphery submodule update --init lib/v4-core lib/permit2
git -C lib/v4-periphery/lib/v4-core submodule update --init lib/solmate lib/openzeppelin-contracts
git -C lib/universal-router submodule update --init lib/solmate lib/v3-periphery
status=$(git submodule status --recursive)
echo "$status"
if echo "$status" | grep -qE '^[+U]'; then
  echo "STOP: a checked-out dependency differs from its recorded gitlink" >&2
  exit 2
fi
for repo in lib/v4-periphery lib/v4-periphery/lib/v4-core lib/v4-periphery/lib/permit2 \
  lib/v4-periphery/lib/v4-core/lib/solmate lib/v4-periphery/lib/v4-core/lib/openzeppelin-contracts \
  lib/universal-router lib/universal-router/lib/solmate lib/universal-router/lib/v3-periphery \
  lib/v2-core lib/v3-core; do
  echo "$status" | grep -qE "^ [0-9a-f]{40} ${repo}( |$)" || {
    echo "STOP: ${repo} is not initialized at its gitlink" >&2
    exit 2
  }
done

echo "== Foundry toolchain"
for tool in forge cast anvil; do
  version=$("$tool" --version | head -2 | tr '\n' ' ')
  echo "$version"
  case "$version" in
    *"Version: ${FOUNDRY_VERSION}"*"${FOUNDRY_COMMIT}"*) ;;
    *)
      if [ "${P204_ALLOW_FOUNDRY_DRIFT:-0}" != 1 ]; then
        echo "STOP: ${tool} is not Foundry ${FOUNDRY_VERSION} (${FOUNDRY_COMMIT})" >&2
        exit 3
      fi
      ;;
  esac
done

echo "== checksum-verified Solidity compilers in .tools/"
mkdir -p .tools
fetch_solc() { # <version> <commit> <sha256>
  local out=".tools/solc-$1"
  if [ -f "$out" ] && printf '%s  %s\n' "$3" "$out" | sha256sum --check --status; then
    echo "${out}: present, checksum OK"
  else
    curl --fail --location --retry 3 --max-time 180 \
      "https://raw.githubusercontent.com/ethereum/solc-bin/${SOLC_BIN_COMMIT}/linux-amd64/solc-linux-amd64-v$1+commit.$2" \
      --output "${out}.download"
    printf '%s  %s\n' "$3" "${out}.download" | sha256sum --check
    mv "${out}.download" "$out"
  fi
  chmod +x "$out"
  "$out" --version | tail -1
}
fetch_solc 0.8.26 8a97fa7a d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef
fetch_solc 0.8.17 8df45f5f 99f2070b776e9714f1f76c43c229cf99b8978a92938ee8d2364c6de11c1a03d4
echo "== WP-1 SDK dependencies (Node >= 22.18 for native TypeScript; exact lockfile, no install scripts)"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a < 22 || (a === 22 && b < 18)) { console.error("STOP: Node " + process.versions.node + " < 22.18"); process.exit(2); }'
node --version
npm --version
(cd packages/sdk && npm ci --ignore-scripts --no-audit --no-fund)
echo "== WP-3 web app dependencies (exact lockfile, no install scripts) + Playwright Chromium"
(cd apps/web && npm ci --ignore-scripts --no-audit --no-fund)
if [ "${CI:-}" = "true" ]; then
  # Hosted runner: browser + its system libraries (apt via passwordless sudo on GitHub runners).
  (cd apps/web && npx playwright install --with-deps chromium)
else
  # Local: browser only (no-op when the pinned revision is cached); never touches system packages.
  (cd apps/web && npx playwright install chromium)
fi
echo "BOOTSTRAP: PASS"
