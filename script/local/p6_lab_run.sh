#!/usr/bin/env bash
# P6 G6 Security Lab runner (LOCAL Anvil only; a fresh node every run).
# - The Lab starts its OWN Anvil on 127.0.0.1 (chain 31337) on the first free port from P6_LAB_PORT (default 8945) upward;
#   it never reuses or kills another node, and stops only the node it started (also on error / Ctrl+C).
# - Signs nothing itself: Anvil dev accounts are node-unlocked. No private key / mnemonic / .env is read, printed or stored.
# - Evidence JSON goes to out-p6-lab/ (gitignored). Exit: 0 all scenarios PASS | 1 a scenario FAILED | 2 the Lab could not run.
# Usage: script/local/p6_lab_run.sh [--only L02,L03] [--out DIR]
set -euo pipefail
cd "$(dirname "$0")/../.."

command -v anvil >/dev/null || { echo "STOP: anvil not found in PATH (install Foundry)" >&2; exit 2; }
command -v forge >/dev/null || { echo "STOP: forge not found in PATH (install Foundry)" >&2; exit 2; }
echo "== toolchain"
forge --version | head -1
anvil --version | head -1
echo "== Security Lab (own Anvil, chain 31337)"
exec node services/indexer/lab/cli.ts --from-port "${P6_LAB_PORT:-8945}" "$@"
