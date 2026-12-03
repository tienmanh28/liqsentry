#!/usr/bin/env bash
# P7-3b: SOURCE this file (". script/sepolia/addresses_env.sh") to export the LS_* address inputs.
# The ONLY source of the Chainlink / Uniswap v4 Sepolia addresses is docs/deploy/sepolia-sources.md
# (each row there carries its source and its on-chain check). They are never typed from memory, and
# DeploySepolia.s.sol re-verifies every one on-chain (code, decimals, description, getters) before
# any transaction. Each label must match exactly one row, otherwise this returns non-zero.
# Prints only labels, never an address or a URL.
_ls_doc="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/docs/deploy/sepolia-sources.md"
_ls_extract() {
  python3 -I -B - "$_ls_doc" "$1" <<'PY'
import re, sys
doc, label = sys.argv[1], sys.argv[2]
pat = re.compile(r"^\|\s*" + re.escape(label) + r"\s*\|\s*`(0x[0-9a-fA-F]{40})`", re.M)
hits = pat.findall(open(doc, encoding="utf-8").read())
if len(hits) != 1:
    sys.exit("addresses_env: label %r matched %d rows (need exactly 1)" % (label, len(hits)))
print(hits[0])
PY
}
_ls_set() { # NAME LABEL
  local v
  v="$(_ls_extract "$2")" || return 1
  export "$1=$v"
  echo "addresses_env: $1 <- sepolia-sources.md row '$2'"
}
_ls_set LS_CHAINLINK_ETH_USD "Proxy" &&
  _ls_set LS_POOL_MANAGER "PoolManager" &&
  _ls_set LS_POSITION_MANAGER "PositionManager" &&
  _ls_set LS_UNIVERSAL_ROUTER "Universal Router 2.1.2" &&
  _ls_set LS_PERMIT2 "Permit2"
