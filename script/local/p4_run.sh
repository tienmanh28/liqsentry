#!/usr/bin/env bash
# P4-04 LOCAL Anvil TradeGuard runner (official v4 stack + LiqSentryHook; fresh node every run).
# - Starts its OWN Anvil on 127.0.0.1 (chain 31337); never reuses or kills another node.
#   P4_PORT unset: first FREE loopback port from 8745 upward. P4_PORT set: exactly that port.
# - Signs nothing itself: Anvil dev accounts are node-unlocked; forge uses --unlocked and the
#   verifier uses eth_sendTransaction. No private key / mnemonic is read, printed or stored.
# - Stops only the node it started. Evidence goes to out-p4/ (gitignored).
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=127.0.0.1
OUT=out-p4
SCRIPT=script/local/P4TradeGuardLocal.s.sol:P4TradeGuardLocal
mkdir -p "$OUT"

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
if [ -n "${P4_PORT:-}" ]; then
  PORT="$P4_PORT"
else
  PORT=""
  for candidate in $(seq 8745 1 8800); do
    if ! busy "$candidate"; then
      PORT=$candidate
      break
    fi
  done
  [ -n "$PORT" ] || { echo "STOP: no free loopback port in 8745-8800" >&2; exit 2; }
fi
if busy "$PORT"; then
  echo "STOP: ${HOST}:${PORT} is already in use; refusing to reuse or terminate a foreign node" >&2
  exit 2
fi
RPC="http://${HOST}:${PORT}"

PIDS=()
cleanup() { for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT

wait_rpc() {
  for _ in $(seq 1 100); do
    cast chain-id --rpc-url "$1" >/dev/null 2>&1 && return 0
    sleep 0.1
  done
  echo "STOP: node at $1 did not start" >&2
  exit 3
}
account() { cast rpc eth_accounts --rpc-url "$RPC" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[$1])"; }

echo "== toolchain"
forge --version | head -1
anvil --version | head -1

echo "== fresh Anvil ${RPC} (chain 31337)"
anvil --host "$HOST" --port "$PORT" --chain-id 31337 --silent --max-persisted-states 0 &
PIDS+=($!)
wait_rpc "$RPC"
python3 -I -B script/local/p4_verify.py --rpc "$RPC" --guard-only
test "$(cast block-number --rpc-url "$RPC")" = 0
export P4_DEPLOYER P4_ALICE P4_TRADER
P4_DEPLOYER=$(account 0)
P4_ALICE=$(account 1)
P4_TRADER=$(account 2)

echo "== broadcast official stack + oracle + CREATE2-mined LiqSentryHook + hooked pool + funding"
forge script "$SCRIPT" --rpc-url "$RPC" --broadcast --unlocked --sender "$P4_DEPLOYER" --slow \
  >"$OUT/broadcast.log" 2>&1 || { tail -40 "$OUT/broadcast.log" >&2; exit 5; }
grep -q "ONCHAIN EXECUTION COMPLETE & SUCCESSFUL" "$OUT/broadcast.log"

echo "== TradeGuard lifecycle: atomic init+mint check, guarded swaps, mined reverts, stale-oracle LP exit"
python3 -I -B script/local/p4_verify.py --rpc "$RPC" \
  --broadcast broadcast/P4TradeGuardLocal.s.sol/31337/run-latest.json --out "$OUT/report.json"
