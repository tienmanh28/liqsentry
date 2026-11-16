#!/usr/bin/env bash
# WP-3: memory-bounded COLD build (same compilers/env as verify.sh), fail-fast.
#
# Why: one monolithic cold `forge build` of the viaIR graph (v4-periphery + UniversalRouter + the
# v4 tests/scripts) ran a single solc 0.8.26 job above 3.8 GB RSS and exhausted a 7.4 GB WSL host
# (WP-2 clean checkout, attempt 1). Building each in-repo viaIR entry file on its own, sequentially
# with --threads 1, keeps every solc job to that file's dependency closure (WP-2 attempt 2 peak:
# 1386 MB) and produces the same artifacts (10/10 bytecode-identical to the monolithic dev build).
#
# Guarantees:
# - Entry files are DERIVED from the in-repo `compilation_restrictions` paths of foundry.toml; a
#   restriction outside the three known roots stops the build instead of being skipped silently.
# - Every stage must exit 0 (set -e); the final full `forge build` then compiles everything not yet
#   built (legacy Lab sources, unit tests) and re-checks the whole graph against the cache.
# - No artifact or cache is ever restored from outside: a fresh checkout starts with no out/ or
#   cache/, and Foundry's content-hash cache recompiles any changed source, so an edited file that
#   no longer compiles fails its stage (proved by the WP-3 negative check, Master Spec 11.28).
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
export FOUNDRY_OFFLINE=true
THREADS="${STAGED_BUILD_THREADS:-1}"

roots=$(grep -oE 'paths = "[^"]+"' foundry.toml | sed -E 's/^paths = "(.*)"$/\1/' | grep -v '^lib/' | sed -E 's#/\*\*$##' | sort -u)
expected=$'script/local\nsrc/tradeguard\ntest/integration/v4\ntest/invariant/v4\ntest/tradeguard'
if [ "$roots" != "$expected" ]; then
  echo "STOP: foundry.toml in-repo viaIR restrictions changed; update staged_build.sh" >&2
  echo "$roots" >&2
  exit 2
fi
mapfile -t entries < <(find $roots -type f -name '*.sol' | LC_ALL=C sort)
[ "${#entries[@]}" -gt 0 ] || { echo "STOP: no viaIR entry files found" >&2; exit 2; }

echo "== official Permit2 (exact solc 0.8.17, upstream profile, --threads ${THREADS})"
FOUNDRY_SOLC="${ROOT}/.tools/solc-0.8.17" FOUNDRY_PROFILE=permit2 forge build --threads "$THREADS"

export FOUNDRY_SOLC="${ROOT}/.tools/solc-0.8.26"
i=0
for f in "${entries[@]}"; do
  i=$((i + 1))
  echo "== stage ${i}/${#entries[@]}: ${f}"
  forge build --threads "$THREADS" "$f"
done
echo "== final full build (remaining sources; whole graph checked against the cache)"
forge build --threads "$THREADS"
echo "STAGED_BUILD: PASS (${#entries[@]} viaIR entry stages + full build)"
